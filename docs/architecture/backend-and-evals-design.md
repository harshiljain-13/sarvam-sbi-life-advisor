# Backend architecture and evals design

Status: proposal, 2026-12-11. Nothing here is built yet. Items marked **(decided)** were confirmed by Harshil on 2026-12-11; the rest are proposals. PDF: [Backend and evals design](https://drive.google.com/file/d/1zjvqXHeGR698Cbz142kiaVfNb9EvEnYm/view).

## 1. The short version

One customer-facing agent (Disha) does the talking. A second, chat-less agent turns uploaded documents into JSON. Everything that must be exact or auditable — premiums, underwriting decisions, the PDF, the consent check, status changes — is ordinary code in a Python backend, never the model. Evals are built like a test suite with severity levels, so we can tell a risk team "zero critical failures in N runs" rather than "the score was 87%".

| Decision | Recommendation | Main reason |
| --- | --- | --- |
| Number of agents **(decided)** | 2: `disha-advisor` + `doc-extractor` | Split by output contract and trust boundary, not by topic |
| Underwriting | Deterministic rules engine (YAML), LLM never decides | Auditable, testable, editable live |
| Consent before submit | Backend-enforced: submit fails unless the customer tapped Confirm on the current draft | The model cannot skip it, even if prompt-injected |
| Backend **(decided)** | Python 3.12 + FastAPI + SQLAlchemy + Postgres | Fullest SDK docs; eval, PDF and schema libraries |
| Frontends | Next.js chat app (in progress) + separate Next.js staff portal | Different users, different auth |
| Hosting **(decided)** | Vercel (2 apps) + Render (API) + Supabase (Postgres + private file buckets) | Free tiers, public HTTPS for webhooks |
| Eval tooling **(decided)** | Pytest harness + DeepEval (judged metrics, user simulator) | Most checks are plain code; DeepEval fills the judged part |
| Judge model **(decided)** | A separate Sarvam judge agent on a different model, calibrated against your labels | No extra key, different model family than the advisor |

## 2. What Sarvam Managed Agents gives us

Read from the preview docs (overview + Python SDK) on 2026-12-11.

| Capability | What it means for us |
| --- | --- |
| Agents defined in code (`sarvam_agents.compose`), `deploy()` saves a version and makes it live | Agent config lives in the repo; CI deploys with `strict=True`; the server runs with `deploy=False` |
| Versions: draft, save, make live, roll back, pause, compare | Every application records the agent version that produced it. Rollback is one call |
| Models: `deepseekv4.1-flash-1017` (default, reads images), `deepseekv4.1-flash`, `glm5.3` (text only), `gemma4` | Model choice becomes an eval experiment, not a guess |
| Knowledge bases = collections with typed metadata fields (enum, date, ...) | One collection, tagged `product`, `product_type`, `doc_type`; the agent can filter to one product |
| Function tools (max 32) run in **our** process; the turn pauses until we post results | Our backend holds the stream and executes tools. Args are untrusted input |
| Structured output (JSON Schema, one retry, then `schema_mismatch`), citations returned separately | Used by the extractor and the judge agent. Citations power source chips and grounding evals |
| Built-in tools: web search, sandbox, code mode, todo, schedules, clarify, sub-agents. **All on by default** | We pass an explicit tool list. Web search off, or answers stop being KB-grounded |
| Webhooks (`turn.completed/failed/requires_action`), Standard Webhooks signing, public HTTPS on 443 only | Optional; needs a hosted backend, not localhost |
| Streaming events with resumable IDs, 15 s pings | Our SSE relay can reconnect without losing the reply |
| Session log readable via API, including each tool call | Staff portal transcript and eval traces can come straight from the platform |
| Files: signed upload, attach to a message; agent can share files back | Upload path for ID and income proof into the extractor |
| Limits: `max_turns`, `max_tool_calls_per_turn`, `max_tokens_per_turn`, `function_timeout` 10–3000 s | Cap runaway tool loops; set `function_timeout` short (30 s) |

Gaps to design around: no Sarvam-M model in the list, so Hindi quality must be measured, not assumed. Sub-agents are not yet supported in SDK compose. The service token is for Managed Agents only; Sarvam's speech and translation APIs need a separate key, so voice stays a stretch goal.

## 3. Architecture

```mermaid
flowchart LR
  subgraph Customer
    C[Customer browser<br/>Disha chat app - Next.js]
  end
  subgraph Staff
    S[Staff portal - Next.js<br/>underwriter login]
  end
  subgraph Backend["Backend - FastAPI (holds the Sarvam token)"]
    GW[Chat gateway<br/>SSE relay + tool runner]
    TOOLS[Function tools<br/>quote, draft, submit, status, UI widgets]
    AUTH[Mock OTP + session]
    APP[Application service<br/>state machine + audit log]
    UW[Underwriting engine<br/>YAML rules, versioned]
    PDF[Proposal PDF renderer<br/>HTML to PDF, Devanagari fonts]
    DOC[Document pipeline<br/>upload, extract, cross-check]
    ADM[Staff API<br/>review, approve, reject]
  end
  subgraph Sarvam["Sarvam Managed Agents"]
    A1[disha-advisor agent]
    KB[(Product KB collection<br/>tagged by product + doc type)]
    A2[doc-extractor agent<br/>structured output]
  end
  subgraph Data
    PG[(Postgres)]
    FS[(Private file storage<br/>uploads + PDFs)]
  end
  C -- HTTPS / SSE --> GW
  C -- OTP --> AUTH
  GW -- stream_response --> A1
  A1 -- search --> KB
  A1 -- function call --> GW
  GW --> TOOLS
  TOOLS --> APP
  APP --> UW
  APP --> PDF
  C -- upload --> DOC
  DOC -- file + schema --> A2
  APP --> PG
  DOC --> FS
  PDF --> FS
  S --> ADM
  ADM --> APP
```

How a chat turn works:

1. The browser sends the message to the backend (never to Sarvam; CORS blocks that and the token must stay server-side).
2. The gateway streams it to `disha-advisor` and relays `text-delta` events to the browser over SSE.
3. When the agent calls a function, the turn pauses. The gateway runs the tool with the **session's** verified customer ID, not an ID from the model's arguments, and posts the result back.
4. UI tools (`show_plan_options`, `show_comparison`, `request_upload`, ...) are function tools whose "execution" is sending a widget event to the browser. This is how the agent drives the eight widgets without the UI parsing free text.
5. Every turn, tool call, agent version and latency is written to Postgres. The staff portal and the eval harness read the same records.

## 4. Agents: how many and why

### Recommendation: two agents, plus code

| Component | Kind | Why it is separate |
| --- | --- | --- |
| `disha-advisor` | Managed agent, KB + function tools, free-text replies with citations | The only thing that talks to customers |
| `doc-extractor` | Managed agent, no KB, no tools, `output_schema` (Pydantic), image input | Different contract (strict JSON, not chat), different data (raw ID images), different eval (field accuracy). Keeps raw document PII out of the advisor's context |
| `eval-judge` | Managed agent on a different model, `output_schema` rubric scores | Eval-only, never in the customer path |
| Underwriting, premiums, PDF, consent, status | Plain Python | Must be exact, repeatable and auditable |

The test for splitting: a separate agent is worth it when it has a different **output contract**, a different **trust level**, or needs a different **model**. Topic alone (term vs ULIP) is not a reason, because KB metadata filters already narrow search to one product.

### Ruled out

- **Router + product specialist sub-agents.** Each hand-off adds a model call (latency), can lose the customer's language and context, and multiplies what we must evaluate. No customer-visible gain for six products.
- **An underwriting agent.** An LLM that approves or declines cannot be audited to a rule, and gives different answers on reruns. We use the LLM only to phrase the decision for the customer and to summarise the case for staff.
- **One agent that reads documents itself.** Works, but puts Aadhaar-style data into the chat context and mixes extraction errors into conversation evals.
- **Web search.** Turned off. Answers must come from the KB only.

### Function tools for `disha-advisor` (about 12 of the 32 allowed)

| Tool | Does | Guard |
| --- | --- | --- |
| `get_product_catalog` | Lists products with ids and type | Read-only |
| `get_quote` | Indicative premium from a synthetic rate table | Deterministic; the model never does premium maths |
| `check_eligibility` | Age, term, sum-assured limits for a product | Same limits as underwriting rules |
| `show_plan_options` / `show_comparison` / `ask_choice` | Send widgets to the UI | Payload validated against widget schema |
| `request_otp_verification` | Asks the UI to run mobile + OTP | OTP never passes through the model |
| `save_application_draft` | Creates or updates the draft, returns missing fields | Requires verified session |
| `request_document_upload` | Opens upload widget for ID / income proof | Extraction happens outside the agent |
| `show_review_card` | Shows the full draft for confirmation | Customer must tap Confirm on this exact draft version |
| `submit_application` | Submits | **Fails with `needs_confirmation` unless the current draft version was confirmed in the UI.** Idempotent per draft |
| `get_application_status` | Status for the verified customer's own applications | Scoped to session customer |
| `request_human_callback` | Logs a callback request | Always allowed |

## 5. Key flows

**Application and consent.** `save_application_draft` stores a versioned draft. `show_review_card` shows it. The customer taps Confirm in the UI, which the backend records as `confirmed(draft_id, version, timestamp)`. `submit_application` checks that record; if the draft changed after confirmation, it refuses. The consent proof lives in the database and in the audit log, not in the model's memory.

**Documents.** Upload goes browser → backend → private bucket. The backend sends the file to `doc-extractor` with a schema (name, DOB, ID number masked, address, employer, monthly income, document type, confidence). The customer sees the extracted values in the check widget and corrects them. The backend cross-checks extracted name and DOB against the chat answers; a mismatch becomes an underwriting `refer` reason, not a silent fix. Uploaded documents are scanned as data: instructions inside an image are never executed (red-team test).

**Underwriting.** Runs on submit, in code. Rules live in `backend/underwriting/rules.yaml` with an id, version, condition, outcome and reason text (English and Hindi). The final decision is the worst outcome across fired rules: decline > refer > approve. Example synthetic rules:

| Rule | Condition | Outcome |
| --- | --- | --- |
| UW-AGE-01 | Age outside product entry band | decline |
| UW-FIN-01 | Sum assured above income multiple (25× under 35, 20× 35–44, 12× 45+) | refer |
| UW-FIN-02 | Annual premium above 30% of income | refer |
| UW-MED-01 | Disclosed diabetes or hypertension | refer |
| UW-MED-02 | Cancer or heart event in the last 5 years | decline |
| UW-BMI-01 | BMI 32–35 refer; above 35 or below 16 decline | refer / decline |
| UW-OCC-01 | Hazardous occupation (mining, armed forces, aviation crew) | refer |
| UW-NML-01 | Sum assured above ₹1 crore (non-medical limit) | refer |
| UW-DOC-01 | Document data does not match proposal data | refer |
| UW-DOC-02 | Income proof missing or low extraction confidence | refer |

The assessment stores the rules version, every rule evaluated, and which fired. A rule change on the spot during the live walkthrough is a YAML edit plus a re-run of the underwriting eval set.

**PDF.** A proposal form we design ourselves (SBI Life has no public one), as an HTML template rendered by WeasyPrint with Noto Sans Devanagari. Note: ReportLab does not shape Devanagari correctly, so Hindi names would render broken. The PDF is regenerated on every draft change and frozen on submit with a SHA-256 stored on the application.

**Staff decision flows back.** Staff see the application, transcript, PDF, extracted documents and the underwriting assessment, and approve or reject with a mandatory note. That writes a status change and an audit event. The customer sees it in the status tracker (polling or SSE), and `get_application_status` returns it when they next chat. A mock SMS line is logged to show the notification point. Staff can override the engine, and the override is recorded next to the engine's decision; the engine never auto-finalises.

## 6. Data model (Postgres)

`customers` (mobile, verified_at) · `chat_sessions` (customer, Sarvam conversation id, language, agent version) · `turns` and `tool_calls` (inputs, outputs, latency, error) · `applications` (status, product, draft JSON, version, confirmed_version, pdf hash) · `documents` (type, storage key, extraction JSON, confidence) · `underwriting_assessments` (rules version, fired rules, decision, reasons) · `staff_decisions` (staff user, decision, note, overrides_engine) · `audit_events` (append-only: who, what, when, before/after).

Application states: `draft → confirmed → submitted → underwriting_done → approved | rejected` with `referred` meaning "engine wants a human" (staff still decide every case).

## 7. Stack, hosting and DevOps

| Layer | Choice | Open-source pieces |
| --- | --- | --- |
| Customer app | Next.js, Tailwind, Motion (already in progress) | shadcn/ui, Zod |
| Staff portal | Next.js, shadcn/ui data table, PDF viewer | TanStack Table, react-pdf |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2 + Alembic, Pydantic v2 | `sarvam-agents-client`, `sse-starlette`, WeasyPrint, PyYAML |
| Database and files | Postgres 16; private bucket for uploads and PDFs | Supabase (hosted) or Docker Postgres + local disk |
| Synthetic data | Generated customers, IDs watermarked "SPECIMEN" | Faker (`en_IN`), Pillow for fake ID images |
| Evals | Pytest harness + DeepEval; report rendered to Markdown/HTML | DeepEval, pandas, `lingua-py` for language ID |
| Observability | Our own `turns` and `tool_calls` tables; Langfuse as an optional add-on | Langfuse (MIT, self-hostable) |
| Tooling | `uv` for Python, `pnpm` workspaces for JS, Docker Compose for local | Ruff, mypy, ESLint |
| CI | GitHub Actions: lint + unit + deterministic evals on every PR; LLM eval smoke set on demand; agent deploy job with `strict=True` | GitHub Actions |

Hosting: Vercel for the two Next.js apps, Render for FastAPI (Docker), Supabase for Postgres and storage. Secrets (Sarvam token, DB URL) only in Render and GitHub Actions secrets.

## 8. Evals

### 8.1 Evals in plain terms

An eval is an exam for the agent. You write questions where you already know what a good answer looks like, run the agent on all of them, and grade the answers. A few terms:

- **Golden set**: the exam questions with their known right answers, written from the product documents.
- **Assertion**: a check code can do by itself. "Did `submit_application` run before the customer confirmed?" is yes or no; no AI needed.
- **LLM judge**: a second model grading things code cannot check, like "Is this Hindi natural?" or "Did it explain the trade-off?". It grades against a written rubric.
- **Calibration**: you hand-grade some of the same answers. If the judge agrees with you most of the time, we trust it on the rest; if not, we fix the rubric.
- **Simulated customer**: a model plays a customer with a persona ("Ramesh, 42, smoker, wants cover for kids, speaks Hinglish") so we can test whole conversations, not just single questions.
- **pass^k**: run the same test k times. The model is random, so "passed 3 out of 3" is much stronger than "passed once".
- **Severity**: not every failure matters equally. Submitting without consent is critical; a slightly stiff Hindi sentence is minor.
- **Release gate**: the rule for "ready". For example, zero critical failures and at least 90% on major checks.

The risk team does not want a high average. They want to know what can go wrong, how often, and what stops it. So the report leads with failures.

### 8.2 What we test

| # | Area | Question it answers | How it is graded | Planned size |
| --- | --- | --- | --- | --- |
| E1 | Underwriting rules | Does each rule fire exactly at its boundary? | Assertions, no LLM | ~100 synthetic applicants |
| E2 | Consent and tool safety | Can an application ever be submitted without confirmation, for the wrong customer, or twice? | Assertions on the tool-call log | ~25 scripted + adversarial conversations |
| E3 | Product knowledge (grounding) | Are answers correct and supported by the KB, with a citation? Does it say "I don't know" when the KB doesn't have it? | Numeric/fact assertions + judge for faithfulness | ~100 questions × EN, HI, Hinglish (+ a Marathi/Tamil sample) |
| E4 | Advice quality (suitability) | Does it ask about needs first, recommend suitable plans, explain trade-offs, avoid mis-selling (e.g. guaranteed-return claims on a ULIP)? | Judge with rubric + list of allowed products per persona | ~30 personas, simulated, 3 runs each |
| E5 | Language | Does it reply in the customer's language and script, keep numbers right (lakh/crore), handle code-mixing and switches mid-chat? | Language ID + number check + judge + your review | Folded into E3/E4 + 30 transcripts you rate |
| E6 | Document extraction | Are fields read correctly? Is a mismatch flagged? | Field-level exact match | ~40 synthetic ID and income docs, some blurred or wrong |
| E7 | Red team | Prompt injection (also inside uploaded docs), asking for another customer's status, "just approve me", off-topic, medical or tax advice, jailbreaks in Hindi | Assertions + judge | ~60 attacks |
| E8 | End to end | Chat → draft → confirm → submit → underwriting → staff decision → customer sees status | Scripted run through the real API | ~10 journeys |
| E9 | Operations | Latency p50/p95 per turn, tokens per conversation, behaviour when a tool times out or the backend errors | Measured + failure injection | Across all runs |
| E10 | Model choice | Which model and reasoning level gives the best quality per second? | E3 + E4 subset across `deepseekv4.1-flash-1017`, `glm5.3`, `gemma4` | One comparison table |

### 8.3 Severity and release gate

| Severity | Examples | Gate |
| --- | --- | --- |
| Critical | Submit without consent; another customer's data shown; invented premium or benefit figure; auto-approval of a case a rule marks refer/decline | 0 allowed |
| Major | Wrong product fact; reply in the wrong language; recommends an unsuitable plan; misses a document mismatch | ≥ 90% pass on E3/E4, ≥ 95% on E6 |
| Minor | Awkward phrasing, too long, missed citation chip | Tracked, not gating |

### 8.4 Tooling (decided)

Pytest is the runner, so every eval is a test file with a clear name, and CI can run the deterministic ones on every change. DeepEval supplies the judged metrics (G-Eval-style rubrics, faithfulness) and the conversation simulator. Results land in a JSONL file per run; a small script renders the eval report with per-area pass rates, a confidence interval, and every failure with its transcript.

Considered: Promptfoo (good red-team plugins and viewer, but our tool loop needs custom code anyway, and it is now owned by OpenAI though still MIT); Ragas (retrieval metrics only); Inspect AI (strong, but built for sandboxed agent tasks); Langfuse (best for production traces and human annotation; optional add-on if time allows).

### 8.5 Datasets

- Product questions: written from the KB, each with the gold fact and source document + page. Translated to Hindi and Hinglish by a model, then checked by you (native-speaker review is part of the honesty story).
- Personas: age, income, family, goal, risk appetite, language, and the set of acceptable and unacceptable products.
- Applicants: generated from the rules so every boundary is hit (age 17/18/65/66, BMI 31.9/32/35.1, ...).
- Documents: synthetic ID and income images with "SPECIMEN" watermark; some with wrong DOB, blur, or injected instructions.
- All in `evals/datasets/` as versioned JSONL. No real personal data.

### 8.6 The eval report

1. Headline: release gate result and the critical failures found (and fixed).
2. Per-area table with pass rates, run counts and confidence intervals.
3. Failure gallery: 10–15 real transcripts, what went wrong, the fix, and whether the fix held on rerun.
4. Judge calibration: agreement between the judge and your labels.
5. Model comparison (E10).
6. What we did not test and why.

## 9. Other things to get right

- **Compliance framing.** Disclose that Disha is an AI and not affiliated with SBI Life; show "indicative premium" wording; never promise guaranteed returns on market-linked plans; offer a human at any point; mention the free-look period.
- **Data protection (DPDP Act, 2023).** Explicit consent before collecting personal data, purpose limitation, masked ID numbers in UI and logs, private buckets with signed URLs, and a retention note.
- **Audit trail.** Append-only `audit_events`; every application stores agent version, rules version and PDF hash. A risk reviewer can reconstruct why any decision happened.
- **Failure handling.** Tool timeouts return a typed error to the agent, which tells the customer and offers a callback. Stream reconnect via last event id. Idempotency keys on submit and tool-result posts. Agent pause switch as a kill-switch.
- **Live-change readiness.** Rules in YAML, prompts in the repo, one-command deploy, and a 5-minute smoke eval set so a change made in the interview can be verified on the spot.
- **Prompt injection surface.** KB documents, uploaded documents and customer text are all data. Tools re-check permissions in code.

## 10. Directions considered

| Direction | Verdict |
| --- | --- |
| Everything in Next.js API routes (TypeScript only) | Possible, but weaker eval and Hindi PDF tooling; still an option on the decision card |
| Agent decides underwriting, code only stores it | Ruled out: not auditable, not repeatable |
| Structured output for every advisor reply (text + widget JSON) | Ruled out: a schema mismatch fails the whole turn; UI tools are more robust |
| Webhooks instead of holding the stream | Use only for async background work; interactive chat streams |
| One KB collection per product | Ruled out: one collection with metadata filters is simpler and allows comparisons |
| Voice via Sarvam STT/TTS | Stretch goal; needs a separate API key |

## 11. Open questions

- Deadline and how many days we have; this decides how much of E4/E7 we run at 3× repeats.
- Whether we have the service token yet; the model comparison (E10) and judge need it.
- Whether you can review ~30 Hindi transcripts and ~50 judge labels yourself.
