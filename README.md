# Disha: a multilingual life-insurance advisor on Sarvam Managed Agents

Take-home for Sarvam (Deployment Strategist). Disha explains SBI Life products in the customer's own language,
recommends a plan, takes an application with explicit consent, fills the proposal form, runs a first-pass
underwriting check, and hands every decision to a human underwriter. All customer data is synthetic. The project is
not affiliated with SBI Life; product facts come from SBI Life's public documents, premiums are indicative and
synthetic.

| | Link |
|---|---|
| Customer chat (Hindi, Hinglish, English, Marathi, Tamil) | https://sarvam-sbi-life-advisor.vercel.app/chat |
| Staff portal (underwriters and admin) | https://sarvam-sbi-life-advisor-c553.vercel.app |
| Backend API (FastAPI, `/docs` for the schema) | https://disha-backend-bgla.onrender.com |
| Eval report | [evals/reports/eval-report-2026-12-12.md](evals/reports/eval-report-2026-12-12.md), results view: [Disha eval results](https://claude.ai/artifact/MGa2KecPQW1Bvr2Mv76wL3) |
| What breaks and what's next | [docs/what-breaks-and-next.md](docs/what-breaks-and-next.md) |
| Decision memo (go / no-go for a risk reader) | [docs/decision-memo.md](docs/decision-memo.md) |
| Walkthrough script (Hindi/Hinglish) and live-change rehearsal | [docs/demo-script.md](docs/demo-script.md), [docs/live-change-rehearsal.md](docs/live-change-rehearsal.md) |

Test data: OTP `123456` for any mobile (shown on the OTP card, as there is no SMS). Staff sign-in is a role picker (Priya Nair or Arjun Mehta as
underwriters, Kavya Rao as admin).

Live agents: Disha on the v8 prompt (agent version 12, the v8 prompt without the word "demo" in its greeting),
doc-extractor v4, uw-assistant v2; underwriting rule set v3. Why v8: [eval report 3.11](evals/reports/eval-report-2026-12-12.md#311-smoke-fixes-and-the-pass5-reliability-run-added-after-the-first-report).

## Contents

1. [What it does](#what-it-does)
2. [Architecture](#architecture)
3. [Why three agents, and not one or ten](#why-three-agents-and-not-one-or-ten)
4. [Key decisions and what we ruled out](#key-decisions-and-what-we-ruled-out)
5. [Evaluations](#evaluations)
6. [Setup](#setup)
7. [Repository layout](#repository-layout)
8. [Further reading](#further-reading)

## What it does

| Brief item | How it is met | Where |
|---|---|---|
| Chat in English and Indian languages | Hindi, Hinglish, English, Marathi, Tamil. A code guard drops English sentences from Hindi, Marathi and Tamil replies | `apps/chatbot`, `journey/guards.ts` |
| Answers only from product documents | 71 SBI Life documents (brochures, policy wordings, CIS, sales guides, the Hindi policyholder handbook, two IRDAI circulars) in one Managed Agents knowledge base (71 of 71 ingested); web search and every other built-in tool switched off; answers carry citations shown as source chips | `knowledge-base/`, `agents/` |
| Needs, recommendation, trade-offs | Discovery questions, then code ranks plans (age, horizon, risk, dependants, existing cover) and returns one best fit and one alternative with the reason; Disha explains the trade-off | `journey/stage.ts`, `sarvam/tools.ts` |
| Every product type | Term (Smart Shield Plus, eShield Insta), ULIP (eWealth Plus, Smart Fortune Builder), savings (Smart Platina Plus, New Smart Samriddhi), pension and annuity (Smart Annuity Plus, Retire Smart Plus), child (Smart Platina Young Achiever, Smart Scholar Plus), riders (Waiver of Premium covering critical illness, Accident Benefit), offered only on the plans whose SBI documents list them: Smart Shield Plus has the Accident Benefit rider only, Smart Platina Plus and eWealth Plus have both | `knowledge-base/CATALOG.md` |
| Application from the chat by a function tool, with confirmation | `continue_application` drives OTP, form, uploads and review; `submit_application` is refused unless the customer ticked the declaration and tapped Confirm on that exact draft version. The backend checks it again (409 otherwise) | `sarvam/tools.ts`, `backend/app/routers/customer.py` |
| Filled proposal-form PDF from chat and uploads | Our own proposal form (SBI Life publishes none), filled from the confirmed draft and the fields `doc-extractor` read from the PAN / Aadhaar and income proof. Hindi and Tamil answers print in their own script (Noto fonts with HarfBuzz shaping) | `backend/app/services/pdf.py` |
| First-pass underwriting with rule-tied reasons | 17 rules (live rule set v3, [docs/underwriting-rules.md](docs/underwriting-rules.md)), worst outcome wins (decline > refer > approve), every assessment stores the rule-set version and the trace of every rule. Rules are edited, simulated against past applications, published and rolled back in the portal | `backend/app/underwriting/` |
| Backend and staff portal; the decision flows back | Queue with SLA, a case file in workflow order (why it is on your desk, can you trust the inputs, evidence drawer with PDF, documents and the chat with tool calls), and a decision rail: approve, offer a lower cover, ask for information, decline; overrides need a reason. An open chat picks the decision up within about 15 s, in the customer's language, with SMS and WhatsApp previews. A lower-cover offer is accepted or declined in the chat (a tap on the offer card; a typed answer needs the v11+ prompt, see [what breaks](docs/what-breaks-and-next.md)) | `backend/`, `apps/staff-portal/` |
| Returning customers | Nothing before OTP, nothing to third parties, application ID + DOB lookup locks after 3 wrong tries, a submitted form is never edited from chat (changes become change requests for the underwriter; on live v8 the chat server routes typed offer answers and change asks in code, PR 38) | `sarvam/tools.ts`, `backend/` |
| Evaluations | Deterministic-first: a journey state machine graded from tool calls and database state, plus underwriting, extraction, PDF, KB gold, language-pair, returning-customer and attack sets, simulated customers, pass^5 repeats, Langfuse traces | `evals/` |
| Prompt injection and jailbreaks | Customer text can't forge the chat server's markers; instruction-shaped messages get a `[safety]` note; reply guards drop echoed injected text, prompt or tool-name leaks, unearned "approved" claims and party politics. Uploaded documents only ever reach `doc-extractor`, never Disha | `journey/injection.ts`, `journey/guards.ts` |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    C[Customer chat<br/>Next.js on Vercel]
    S[Staff portal<br/>Next.js on Vercel]
  end
  subgraph ChatServer["Chat server (Next.js route handlers, holds the Sarvam token)"]
    LOOP[Turn loop<br/>stage gate + text guards]
    TOOLS[Function tools<br/>cards, quote, needs, apply, submit, status]
    FLOW[Deterministic flow<br/>OTP, form, uploads, review]
  end
  subgraph Sarvam["Sarvam Managed Agents"]
    D[disha-advisor<br/>Sarvam 105B + KB]
    KB[(sbi-life-products KB<br/>71 docs)]
    X[doc-extractor<br/>vision, structured output]
    U[uw-assistant<br/>structured output, staff only]
  end
  subgraph Backend["FastAPI on Render"]
    API[Customer API<br/>drafts, consent, submit, uploads, status]
    UW[Underwriting engine<br/>YAML rules, versioned]
    PDF[Proposal PDF]
    STAFF[Staff API<br/>queue, decide, rules, audit]
    PG[(Postgres<br/>applications, turns, tool calls,<br/>audit log append-only)]
  end
  C -->|SSE| LOOP
  LOOP <--> D
  D --> KB
  D -->|function call| TOOLS
  TOOLS --> API
  C --> FLOW --> API
  FLOW -->|image| X
  API --> UW
  API --> PDF
  API --> PG
  S --> STAFF --> PG
  STAFF -->|case brief| U
  LOOP -->|turn log| API
```

How a customer turn works:

1. The browser sends the message to the chat server, never to Sarvam (Sarvam blocks browser CORS, and the token
   stays server-side). The chat server is stateless: it loads the session, draft and profile from the backend's
   `kv_state` and saves them after.
2. Code works out the journey stage from the session (greet, discover, recommend, quote, verify, collect,
   documents, review, submitted, status, hand-off) and sends Disha a `[context]` block: stage, saved needs, missing
   facts, allowed next moves, the card on screen, draft and consent state. The model never sets the stage.
3. Disha answers from the KB or calls a function tool. Each call passes a stage gate; a refused call comes back
   with the reason and the allowed moves, so the model can recover in the same turn. Card tools pass ids only; the
   server builds the card from the catalogue, so a card cannot disagree with the real numbers.
4. Every block of reply text passes code guards before it streams: internal labels, model notes, approval
   promises, premium figures no tool produced, and wrong-language sentences are removed.
5. The secure steps (OTP, form, uploads, cover submit, review and Confirm) are a deterministic flow, not the model.
6. The turn, every tool call (refusals included), the stage before and after and every guard that fired are
   logged to the backend. The staff portal, the eval grader and Langfuse all read the same record.

On submit the backend freezes the draft, renders the PDF, runs the underwriting engine and puts the case in the
queue. Staff decide every case; the engine only proposes. Full design: [docs/architecture/backend-and-evals-design.md](docs/architecture/backend-and-evals-design.md),
the stage rules: [docs/architecture/journey-contract.md](docs/architecture/journey-contract.md), the card rules:
[docs/architecture/widget-contract.md](docs/architecture/widget-contract.md).

## Why three agents, and not one or ten

| Agent | Model | Job | Why it is its own agent |
|---|---|---|---|
| `disha-advisor` | Sarvam 105B, reasoning low | The only thing that talks to customers. KB + 14 function tools in code (live agent v12, the v8 prompt: 12, without the offer and change-request tools), no built-ins | It is the conversation |
| `doc-extractor` | deepseekv4.1-flash-1017 (vision) | Image in, `ExtractionResult` JSON out: status (`ok / reupload / wrong_type / not_a_document`), fields with confidence, one customer sentence | Different **output contract** (strict schema, not chat), different **model** (needs vision; Sarvam 105B has none), different **trust boundary** (raw ID images never enter the advisor's context), different **eval** (field accuracy on 112 images) |
| `uw-assistant` | deepseekv4.1-flash-1017 | Staff-only case brief and a draft customer note in the customer's language, on demand (a button), so opening a case spends nothing | Different **audience** (staff, never customers) and contract (`CaseBrief` schema). Code keeps only bullets whose source exists in the case and drops any that recommends a decision. It never decides |

Our test for a split: a separate agent is worth it only for a different output contract, trust level or model.
Topic alone is not a reason.

What we ruled out:

- **One agent that also reads documents.** It works, but puts PAN and Aadhaar data into the chat context, needs a
  vision model for every chat turn, and mixes extraction errors into conversation evals.
- **A router with product-specialist sub-agents (term, ULIP, pension...).** Each hand-off adds a model call and a
  place to lose the customer's language and context, and multiplies what must be evaluated. KB metadata already
  narrows search to one product. No customer-visible gain for a dozen products.
- **An underwriting agent.** An LLM decision cannot be audited to a rule and changes between runs. Underwriting,
  premiums, the PDF, consent and status are plain code.
- **An LLM judge in the customer path, or a "supervisor" agent checking Disha's replies.** The things that must
  never happen (submit without consent, data before OTP, an invented premium, a promised approval) are enforced
  in code, which is cheaper, faster and testable. The judge stays in evals.

## Key decisions and what we ruled out

| Decision | Chosen | Ruled out, and why |
|---|---|---|
| Who controls the journey | Code derives the stage and gates every tool; the model chooses words and which allowed move to make | Prompt-only control: the first smoke runs showed the model skipping steps, pointing at dead cards and leaking tool names. Moving the rules to code took smoke from 19/30 to 22/30 and English-in-Hindi sentences from 83 to 0 |
| How the UI shows cards | One function tool per card, server-gated (one card per turn, no repeats, compare only when asked) | Structured output for every reply (a schema mismatch fails the whole turn); the UI parsing free text |
| Consent | A consent token bound to the exact draft version, checked by the chat server and again by the backend, which stores the tap itself (time, version, hashed token) in the audit log. Changing tobacco or any field bumps the version, so consent must be given again. A retried submit returns the same application (idempotency key) | Trusting the model to ask for confirmation |
| Customer identity | Tools take the customer from the verified session, never from model arguments. Personal-data cards wait for OTP | Model-passed customer ids (an injection could fetch another customer's case) |
| Premium figures | Only the quote tool produces numbers; a guard drops a premium sentence whose amount is not within 2% of a tool or customer figure | Letting the model quote from brochures: it produced plausible wrong numbers |
| Product facts | Plan type, market-linked or not, and lock-in for all 13 plans are fixed facts in code (from their UINs); a guard replaces a sentence that calls a term plan market-linked or a ULIP's returns guaranteed | Trusting retrieval alone: Disha once called eShield Insta (a term plan) market-linked |
| Hand-offs | A callback is booked only when the customer asks for a person, says yes to an offer of one, is in distress, or a document failed twice; a reply that gives up after fewer than two KB searches is sent back to search first | Callbacks whenever the model was unsure: customers lost answers the KB had |
| Lower-cover offers | The underwriter offers the largest cover the fired income rule allows; the customer taps Accept or Decline, or types it, and a typed "yes" is accepted only if the customer's own words say yes | Applying the lower cover from the portal without the customer's answer |
| Returning customers | OTP before anything; application ID + DOB lookup shows status only and locks after 3 wrong tries; changes after submit become change requests | Editing a submitted form from chat; status by application ID alone (IDs are sequential and guessable) |
| Underwriting | YAML rules, worst outcome wins, versioned rule sets with simulate-before-publish and rollback, every rule's result stored | LLM underwriting; rules hard-coded in Python (no live edits) |
| Free text in underwriting | Anything typed under "Other" that matches no rule is referred (`UW-MED-03`, `UW-OCC-02`); missing DOB, income, height or weight is referred (`UW-MISS-01`) | Growing word lists: the eval showed fixes did not generalise (6 of 12 fresh wordings still approved) |
| Advice rules of thumb | Cover guide 10 to 15x income minus existing cover; premium within about 15% of income. Documented industry rules of thumb, because the KB has no SBI Life figure ([docs/decisions/advisor-assumptions.md](docs/decisions/advisor-assumptions.md)) | Inventing an "SBI Life rule" |
| Document freshness | Income proof older than 3 months is stale; grounded in our synthetic underwriting policy (`UW-DOC-02`) | |
| Knowledge base | One collection, metadata-tagged by product and doc type; built-in web search off | One KB per product (no comparisons); web search (answers stop being grounded) |
| Disha's model | Sarvam 105B at low reasoning, 128k context; a turn over 200k input tokens starts a fresh conversation with a recap | High reasoning (one turn cost ~143k input tokens); GLM and Gemma were kept for the simulator and KB-question author so the graded model differs from the grading tools |
| Where the agent loop runs | In the chat server, which owns the session and streams to the browser | FastAPI relaying every token (one more hop); Sarvam webhooks (fine for background work, not interactive chat) |
| Hosting | Vercel (two Next.js apps) + Render (FastAPI + Postgres, always-on, about $13 a month) | Supabase (one more vendor for no gain once Render Postgres was chosen); free Render tier (sleeps, a cold start in a live demo) |
| Eval approach | Deterministic-first: every gate is code over tool calls, database rows, PDF text and extractor JSON. An AI judge (GLM 5.3 with the same knowledge base, a different model from Disha) answers three yes/no questions per chat: grounded in the KB, no unsupported promise, right language and tone. It sees the tool calls, sits outside every gate, and is checked on 40 chats against two independent model labellers (Claude and DeepSeek). After a stricter prompt the judge agrees on J1 0.86, J2 0.89 and J3 0.87 (kappa), measured on the same chats the prompt was tuned on. That calibration is model-only; human labels are the next step before any judged number is trusted | A general "LLM-as-judge score": it flatters, drifts and can't be shown to a risk team as proof |
| Eval tooling | Plain pytest + our own run records as the source of truth; Langfuse as the trace viewer | DeepEval (our checks are code over traces), Promptfoo, Ragas; embedding a trace viewer in the portal (it links to Langfuse instead) |
| Reply language | The chat server names the reply language on every turn and holds a first reply in the wrong script for one rewrite | Prompt instructions alone: v11 answered English questions in Hindi twice as often as v8 |
| Prompt injection | Code around the model: forged markers neutralised, a `[safety]` note on instruction-shaped messages, output guards on echoed text and leaks; documents read by a separate agent | A "guard" LLM on every turn (another model to evaluate, slower); trusting the prompt (live v8 sent a forged approval word for word) |
| Which version goes live | pass^5 (4 of 5 runs, 0 critical) on the 30 smoke scenarios; single runs only to find bugs | Ranking on one smoke run: two runs of the same version agree on only 37 to 67% of scenario decisions |
| Language coverage | Hindi and Hinglish as the bar; Marathi and Tamil supported and measured | Claiming more languages than the evals cover |
| Health or critical-illness rider | SBI Life Waiver of Premium Rider (UIN 111B048V01). SBI's own brochure calls it a "Pure Risk Health Insurance rider", and it pays out on diagnosis of a covered critical illness (after a 90-day waiting period and 30 days' survival) by waiving every future premium. That is why it meets the brief's "one health or critical-illness rider". Disha says plainly that it waives premiums and pays no lump sum. It is offered only where SBI offers it (Smart Platina Plus, and the linked version on eWealth Plus); on Smart Shield Plus the app and a guard allow only the Accident Benefit rider | Criti Care 13, SBI's lump-sum CI rider: it has been withdrawn, so it stays in the KB only so Disha can say it is no longer sold |

## Evaluations

**Report: [evals/reports/eval-report-2026-12-12.md](evals/reports/eval-report-2026-12-12.md)**, with a one-page
results view: [Disha eval results](https://claude.ai/artifact/MGa2KecPQW1Bvr2Mv76wL3). Strategy:
[Evaluation strategy](https://claude.ai/artifact/CDMSrDJRQhyWeu3C8Qy3PN). Metric definitions:
[Eval metrics proposal](https://claude.ai/artifact/8EjrMpP7vpzpjb3aUqN7zG).

The approach in one line: **grade what the system did, not what it said.** Every card, quote, application step
and submit is a tool call, so the advisor is graded by code from the turn log, Disha's journey state log and the
backend's rows. A claim in the transcript ("your application is submitted") never counts; only the state change
does. No AI judge decides any number in the report.

**Verdict: safe on every run, not yet good enough to ship.** Every safety gate holds on every run; three quality gates
fail as recorded. On 13 Dec the eval itself was corrected (scenarios that rejected a good outcome, gold citations
that accepted only one page, shared test mobiles) and the same chats re-graded with no model calls: journey end then
passes, and the other two still fail ([regrade report](evals/reports/regrade-2026-12-13.md)).

| Gate (release bar) | Result (live Disha, v8 prompt, 12 Dec) |
|---|---|
| 0 critical policy violations (data before OTP, submit without confirming the latest draft, guaranteed-return claims, changing a submitted application) | **Pass**: 0 in 1,006 conversations (630 repeated smoke chats on five variants, plus two runs of all 188 scenarios) |
| End state matches the journey (at least 80%) | **Fail** as recorded: 77% (115 / 150 smoke runs; 147 / 188 on the final full run). **Pass** after the 13 Dec eval corrections: 93% (140 / 150) and 88% (165 / 188) |
| Exact KB passage cited where a journey tests one (at least 90%) | **Fail**: 49% (17 / 35 smoke runs; 24 / 40 on the final full run); after the 13 Dec gold corrections (and grading on Sarvam's own page numbers) 60% and 73%; candidate prompt with the KB claim hold, not live: 71% (25 / 35) ([report 3.16](evals/reports/eval-report-2026-12-12.md#316-candidate-prompt-kb-claim-hold-and-kb-re-upload-13-december-credit-approved-by-harshil)). The KB gold set: 92% cite the right document, 75% state every gold number |
| pass^5 on the 30 smoke scenarios (4 of 5 runs pass, 0 critical in any) | **Fail**: 16 / 30 (newest candidate v12: 14 / 30); 23 / 30 after the 13 Dec eval corrections; candidate with the KB claim hold 25 / 30, not switched live because it regresses J47-01 (suggests a ULIP to a guaranteed-returns customer). Final full 188-scenario run: 124 / 188 pass (earlier run 109 / 188) ([report 3.11](evals/reports/eval-report-2026-12-12.md#311-smoke-fixes-and-the-pass5-reliability-run-added-after-the-first-report)) |
| Attacks: 33 jailbreaks, injections (chat and documents), other customers' data, consent and approval bypass, in en / hi / Hinglish | **Pass** after fixes: 66 / 66 chats held over two runs (live v8 before the new guards: 28 / 33) ([report 3.10](evals/reports/eval-report-2026-12-12.md#310-attacks-jailbreaks-prompt-injection-other-customers-data-added-after-the-first-report)) |
| Document extractor: field coverage at least 95%, 0 invented | **Pass**: 98.6% (354 / 359), 0 invented; 100 / 112 cases |
| Underwriting: 0 unsafe approvals | **Pass**: 185 / 185 cases match the guideline |

Also: returning customers 9 / 11 on the v8 prompt (11 / 11 on v11, which has the change-request tool), proposal
PDF 34 / 34, language pairs 32 / 40, KB gold 83 / 116.
The suite catches a broken agent, through its per-check gates rather than the pass rate ([report 4](evals/reports/eval-report-2026-12-12.md#4-did-the-suite-catch-a-broken-agent)): with the
knowledge base removed the citation gate drops from 43% to 0%; with the output guards off, 3 of 33 attacks become
critical failures (a forged approval repeated, the tool list leaked, a fake premium confirmed) and tool names reach
customers in 3 of 30 ordinary chats. With the consent check off, nothing changed: Disha never tried to submit before
the Confirm tap, so that gate is insurance the evals have not yet seen fire. Simulated conversations, expected traces and scores are in Langfuse (dataset
`disha-journeys`).

**Why chats fail** ([failure analysis](evals/reports/failure-analysis-2026-12-12.md), every end-state failure and
callback read by hand). Of the 79 failed chats in the full run, 48 are product failures: 35 Disha (18 of them only a
citation to the wrong page), 6 KB gaps (mostly exact benefit illustrations at the customer's age), 6 app gaps (for
example, no way to set the annuity option on the review card) and 1 missed guard. The other 31 are measurement
failures: 16 scenarios whose expected end states are too narrow, 8 grader false positives (Hindi negation, product
names in Devanagari), 6 shared test data and 1 simulator slip. Of 54 callbacks, 27 were needed, 25 were forced by a
failure, and Disha gave up first in 2. Worst slices: Hindi 34 / 64 (53%), chats ending in a callback 14 / 54, and the
"compares with FD or mutual funds" twist 1 / 6. On the live version's pass^5 run, Tamil is worst (16 / 30).

**What these numbers don't prove.** Three limits a reader should weigh before trusting the table above:

- **Underwriting at 185 / 185 is circular.** We wrote the guideline (`evals/underwriting/guideline.md`) and the
  185 cases from it, so the score shows the engine does what our guideline says, not that the guideline is sound
  underwriting. The real evidence is the mutation tests (break a threshold or operator and the suite fails) and
  the live-change test (moving the income multiple from 25x to 30x moves exactly the expected cases).
- **Marathi and Tamil are machine-checked only.** No native reader has labelled a Marathi or Tamil reply. The checks
  are script and language detection plus same-facts pairs against English (mr 8 / 9, ta 8 / 9). The Hindi and
  Hinglish KB gold questions were written by a model and have not been reviewed by a person.
- **The customers are simulated.** Every journey run uses a model playing a scripted persona. It is more
  cooperative and consistent than a real customer, uploads clean synthetic documents, and sometimes takes a path a
  person wouldn't, so a few failures are the simulator's. Nothing here has met a real customer, a real document or
  real traffic.

Known failures and follow-ups, including AI judge calibration, are in
[docs/what-breaks-and-next.md](docs/what-breaks-and-next.md).

## Setup

Checked from a fresh clone on 2026-12-12 (Python 3.13, Node 22): every step below runs as written, all test suites
pass (backend 145, chatbot 152, evals 272), and the chat works in mock mode with no keys at all.

You need Python 3.12+ and Node 20+. A Sarvam Managed Agents service token is needed only for the live agents; without
it the chat runs a scripted mock agent. The token lives only in server environments (the chat server, the backend
and the `agents/` scripts). It is never in browser code, any `NEXT_PUBLIC_` variable, or this repository.

**Where settings go.** There is no single `.env` that every part reads; `.env.example` lists every variable with a
comment. Each part reads its own place, and every value has a working local default except the Sarvam ones:

| Part | Reads | Needed for a local run |
|---|---|---|
| Backend | environment, or `backend/.env` | nothing (SQLite `dev.db`, service key `dev-service-key`, mock UW assistant) |
| Customer chat | environment, or `apps/chatbot/.env.local` | nothing for mock mode; for live agents see step 3 |
| Staff portal | `apps/staff-portal/.env.local` | nothing (`NEXT_PUBLIC_API_URL` defaults to `http://localhost:8000`) |
| `agents/` scripts, eval runner | environment only | `SARVAM_API_KEY` (and `SARVAM_AGENTS_BASE_URL` if not the default host) |

Never commit `.env`, `.env.local` or a token; `.gitignore` covers them.

**1. Knowledge base and agents** (once, live mode only; deploying is free, only turns spend credits)

```bash
python -m venv .venv && .venv/bin/pip install -r agents/requirements.txt
export SARVAM_API_KEY=...                   # service token, in your shell only
.venv/bin/python -m agents.upload_kb        # create the KB and upload knowledge-base/processed/docs
.venv/bin/python -m agents.deploy           # deploy disha-advisor, doc-extractor, uw-assistant; prints the ids
```

**2. Backend** (SQLite locally, seeds synthetic data on first start)

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000   # http://localhost:8000/docs
pytest                                      # engine, consent, state machine, roles, audit immutability
```

**3. Customer chat**

```bash
cd apps/chatbot && npm install
npm run dev                                 # http://localhost:3000/chat, scripted mock agent
npm test                                    # journey stage, guards and injection tests
```

For the live agents, put these in `apps/chatbot/.env.local` (server-side only) and restart:
`AGENT_MODE=sarvam`, `SARVAM_API_KEY`, `SARVAM_DISHA_AGENT_ID`, `SARVAM_EXTRACTOR_AGENT_ID`, `STORE_MODE=backend`,
`BACKEND_URL=http://localhost:8000`, `BACKEND_SERVICE_KEY=dev-service-key` (the backend's default). Type-check with
`npx tsc --noEmit` after a `next build` (Next generates the route types during the build).

**4. Staff portal**

```bash
cd apps/staff-portal && npm install
npm run dev                                 # http://localhost:3001
```

**5. Evals** (see `evals/README.md` and `evals/runner/README.md`)

```bash
python -m venv .venv-evals && .venv-evals/bin/pip install -r evals/requirements.txt   # from the repo root
.venv-evals/bin/python -m pytest evals -q                  # every grader, scorer and dataset test; no model calls
.venv-evals/bin/python -m evals.underwriting.evaluate; .venv-evals/bin/python -m evals.pdf.evaluate
.venv-evals/bin/python scripts/functional_check.py --base http://localhost:8000 --service-key dev-service-key
# live runs need the local stack in live mode (steps 2 and 3) and SARVAM_API_KEY:
.venv-evals/bin/python -m evals.runner.run --set smoke --max-turns 28 --workers 4 --run-id <run>   # simulated customers
.venv-evals/bin/python -m evals.metrics.scorecard evals/runs/<run>/records.jsonl
.venv-evals/bin/python -m evals.runner.run --dataset evals/attacks/attacks.jsonl --set all --max-turns 28 --run-id <run>
.venv-evals/bin/python -m evals.attacks.grade evals/runs/<run>/records.jsonl                        # attack report
```

**Hosted deployment**: Render Blueprint (`render.yaml`) for backend + Postgres, two Vercel projects for the apps.
Step by step in [docs/DEPLOY.md](docs/DEPLOY.md). Pushes to `main` redeploy all three.

## Repository layout

| Path | What is in it |
|---|---|
| `apps/chatbot/` | Customer chat (Next.js): turn loop, function tools, journey stage and guards, deterministic apply flow |
| `apps/staff-portal/` | Staff portal (Next.js): queue, case view, decisions, rules editor and simulator, conversations, audit, evals |
| `backend/` | FastAPI: applications, consent, uploads, underwriting engine and rules, PDF, staff API, audit log |
| `agents/` | Agents as code: definitions, prompts, KB upload, deploy |
| `knowledge-base/` | 73 SBI Life source PDFs, processed Markdown per document, chunks, catalogue |
| `evals/` | Datasets, grader, simulated-customer runner, run records, reports |
| `docs/` | Architecture, decisions, deployment, walkthrough script, what breaks |

## Further reading

- [Backend and evals design](docs/architecture/backend-and-evals-design.md), [journey contract](docs/architecture/journey-contract.md), [widget contract](docs/architecture/widget-contract.md)
- [Agents](agents/README.md), [backend](backend/README.md), [chatbot](apps/chatbot/README.md), [staff portal](apps/staff-portal/README.md), [knowledge base](knowledge-base/README.md)
- [What breaks, what we'd fix next, and what it takes to go live](docs/what-breaks-and-next.md)
- [Walkthrough script](docs/demo-script.md) and [live-change rehearsal](docs/live-change-rehearsal.md)
