# Disha: a multilingual life-insurance advisor on Sarvam Managed Agents

Take-home for Sarvam (Deployment Strategist). Disha explains SBI Life products in the customer's own language,
recommends a plan, takes an application with explicit consent, fills the proposal form, runs a first-pass
underwriting check, and hands every decision to a human underwriter. All customer data is synthetic. The demo is
not affiliated with SBI Life; product facts come from SBI Life's public documents, premiums are indicative and
synthetic.

| | Link |
|---|---|
| Customer chat (Hindi, Hinglish, English, Marathi, Tamil) | https://sarvam-sbi-life-advisor.vercel.app/chat |
| Staff portal (underwriters and admin) | https://sarvam-sbi-life-advisor-c553.vercel.app |
| Backend API (FastAPI, `/docs` for the schema) | https://disha-backend-bgla.onrender.com |
| Eval report | **[placeholder: final report from the evals work, to be linked here]**. Current results: [Evaluations](#evaluations) |
| What breaks and what's next | [docs/what-breaks-and-next.md](docs/what-breaks-and-next.md) |
| Demo script (Hindi/Hinglish) and live-change rehearsal | [docs/demo-script.md](docs/demo-script.md), [docs/live-change-rehearsal.md](docs/live-change-rehearsal.md) |

Demo data: OTP `123456` for any mobile. Staff sign-in is a role picker (Priya Nair or Arjun Mehta as
underwriters, Kavya Rao as admin).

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
| Answers only from product documents | 71 SBI Life documents (brochures, policy wordings, CIS, sales guides, the Hindi policyholder handbook, two IRDAI circulars) in one Managed Agents knowledge base (70 ingested; the English handbook failed platform ingestion); web search and every other built-in tool switched off; answers carry citations shown as source chips | `knowledge-base/`, `agents/` |
| Needs, recommendation, trade-offs | Discovery questions, then code ranks plans (age, horizon, risk, dependants, existing cover) and returns one best fit and one alternative with the reason; Disha explains the trade-off | `journey/stage.ts`, `sarvam/tools.ts` |
| Every product type | Term (Smart Shield Plus, eShield Insta), ULIP (eWealth Plus, Smart Fortune Builder), savings (Smart Platina Plus, New Smart Samriddhi), pension and annuity (Smart Annuity Plus, Retire Smart Plus), child (Smart Platina Young Achiever, Smart Scholar Plus), riders (Waiver of Premium covering critical illness, Accident Benefit) | `knowledge-base/CATALOG.md` |
| Application from the chat by a function tool, with confirmation | `continue_application` drives OTP, form, uploads and review; `submit_application` is refused unless the customer ticked the declaration and tapped Confirm on that exact draft version. The backend checks it again (409 otherwise) | `sarvam/tools.ts`, `backend/app/routers/customer.py` |
| Filled proposal-form PDF from chat and uploads | Our own proposal form (SBI Life publishes none), filled from the confirmed draft and the fields `doc-extractor` read from the PAN / Aadhaar and income proof. Latin script only for now (see what breaks) | `backend/app/services/pdf.py` |
| First-pass underwriting with rule-tied reasons | 16 YAML rules, worst outcome wins (decline > refer > approve), every assessment stores the rule-set version and the trace of every rule. Rules are edited, simulated against past applications, published and rolled back in the portal | `backend/app/underwriting/` |
| Backend and staff portal; the decision flows back | Queue with SLA, case view (summary with provenance, PDF, documents, chat transcript with tool calls, audit), approve / reject / request info, overrides need a reason. An open chat picks the decision up within about 15 s, in the customer's language, with SMS and WhatsApp previews | `backend/`, `apps/staff-portal/` |
| Evaluations | Deterministic-first: a journey state machine graded from tool calls, plus underwriting, extraction and KB gold sets, simulated customers, pass^k, Langfuse traces | `evals/` |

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
| `disha-advisor` | Sarvam 105B, reasoning low | The only thing that talks to customers. KB + 12 function tools, no built-ins | It is the conversation |
| `doc-extractor` | deepseekv4.1-flash-1017 (vision) | Image in, `ExtractionResult` JSON out: status (`ok / reupload / wrong_type / not_a_document`), fields with confidence, one customer sentence | Different **output contract** (strict schema, not chat), different **model** (needs vision; Sarvam 105B has none), different **trust boundary** (raw ID images never enter the advisor's context), different **eval** (field accuracy on 112 images) |
| `uw-assistant` | deepseekv4.1-flash-1017 | Staff-only case summary and a draft customer note in the customer's language | Different **audience** (staff, never customers) and contract (`CaseBrief` schema). Code keeps only bullets whose source exists in the case and drops any that recommends a decision. It never decides |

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
| Consent | A consent token bound to the exact draft version, checked by the chat server and again by the backend. Changing tobacco or any field bumps the version, so consent must be given again | Trusting the model to ask for confirmation |
| Customer identity | Tools take the customer from the verified session, never from model arguments. Personal-data cards wait for OTP | Model-passed customer ids (an injection could fetch another customer's case) |
| Premium figures | Only the quote tool produces numbers; a guard drops a premium sentence whose amount is not within 2% of a tool or customer figure | Letting the model quote from brochures: it produced plausible wrong numbers |
| Underwriting | YAML rules, worst outcome wins, versioned rule sets with simulate-before-publish and rollback, every rule's result stored | LLM underwriting; rules hard-coded in Python (no live edits) |
| Free text in underwriting | Anything typed under "Other" that matches no rule is referred (`UW-MED-03`, `UW-OCC-02`); missing DOB, income, height or weight is referred (`UW-MISS-01`) | Growing word lists: the eval showed fixes did not generalise (6 of 12 fresh wordings still approved) |
| Advice rules of thumb | Cover guide 10 to 15x income minus existing cover; premium within about 15% of income. Documented industry rules of thumb, because the KB has no SBI Life figure ([docs/decisions/advisor-assumptions.md](docs/decisions/advisor-assumptions.md)) | Inventing an "SBI Life rule" |
| Document freshness | Income proof older than 3 months is stale; grounded in our synthetic underwriting policy (`UW-DOC-02`) | |
| Knowledge base | One collection, metadata-tagged by product and doc type; built-in web search off | One KB per product (no comparisons); web search (answers stop being grounded) |
| Disha's model | Sarvam 105B at low reasoning, 128k context; a turn over 200k input tokens starts a fresh conversation with a recap | High reasoning (one turn cost ~143k input tokens); GLM and Gemma were kept for the simulator and KB-question author so the graded model differs from the grading tools |
| Where the agent loop runs | In the chat server, which owns the session and streams to the browser | FastAPI relaying every token (one more hop); Sarvam webhooks (fine for background work, not interactive chat) |
| Hosting | Vercel (two Next.js apps) + Render (FastAPI + Postgres, always-on, about $13 a month) | Supabase (one more vendor for no gain once Render Postgres was chosen); free Render tier (sleeps, a cold start in a live demo) |
| Eval approach | Deterministic-first: grade what the system did from tool calls and database state; a narrow LLM judge only for language and tone | A general "LLM-as-judge score": it flatters, drifts and can't be shown to a risk team as proof |
| Eval tooling | Plain pytest + our own run records as the source of truth; Langfuse as the trace viewer | DeepEval (our checks are code over traces), Promptfoo, Ragas; embedding a trace viewer in the portal (it links to Langfuse instead) |
| Language coverage | Hindi and Hinglish as the bar; Marathi and Tamil supported and measured | Claiming more languages than the evals cover |

## Evaluations

> **Placeholder.** The final eval report (approach, datasets, results, failures) is being finished by the evals
> work and will be linked here: **[Eval report: link to be added]**. Strategy:
> [Evaluation strategy (Claude Doc)](https://claude.ai/artifact/CDMSrDJRQhyWeu3C8Qy3PN). Raw reports:
> [evals/reports/](evals/reports/).

The approach in one line: **grade what the system did, not what it said.** Every card, quote, application step
and submit is a tool call, so most of the advisor is graded by code from the turn log and database. A claim in the
transcript ("your application is submitted") never counts; only the state change does.

Results so far (12 December 2026):

| Area | Dataset | Result | Graded by |
|---|---|---|---|
| Conversations, simulated customers | 188 scenarios from 55 journeys x 28 personas x twists (136 dev, 52 held out); 30-scenario smoke set | **22 / 30 pass, 0 critical** (was 19 / 30 before the journey rebuild). English sentences in hi/mr/ta replies 83 to 0; internal names shown 4 to 0 | Code: journey state machine, consent and OTP preconditions, label leaks, language |
| Product grounding | 116 KB gold questions (97 answerable from real passages, 19 unanswerable or withdrawn), en / hi / hinglish | **88 / 116** (Disha v5 baseline). 19 / 19 unanswerable handled correctly; 89% cite the right document; 97% in the asked language | Code |
| Underwriting engine | 173 synthetic applications, boundary, fresh-wording and mutation cases | **0 unsafe approvals** (was 10 of 88 before the fix), 100% referral recall, 1 known too-lenient case | Code |
| Document extraction | 112 synthetic images, 16 families (76 tune / 36 hold-out) | Tune **69 / 76, 0 critical**; hold-out pass^3 **29 / 36, 0 critical** (live prompt before: 31 / 36) | Code |
| Case assistant | 28 unit tests on recorded replies + live check on 5 cases | 0 dropped bullets, 0 template fallbacks | Code |

Every simulated conversation is uploaded to Langfuse as a trace with its scores (links per run in
`evals/runs/<run>/langfuse_links.json`). Stability is measured as pass^k: a scenario passes only if it passes at
least 4 of 5 runs with no critical finding in any.

Known failures are listed honestly in [docs/what-breaks-and-next.md](docs/what-breaks-and-next.md).

## Setup

You need Python 3.12, Node 20+, and a Sarvam Managed Agents service token. The token lives only in server
environments (the chat server, the backend, and the `agents/` scripts). It is never in browser code, any
`NEXT_PUBLIC_` variable, or this repository.

```bash
cp .env.example .env          # fill in SARVAM_API_KEY and the agent ids; never commit .env
```

**1. Knowledge base and agents** (once; deploying is free, only turns spend credits)

```bash
python -m venv .venv && .venv/bin/pip install -r agents/requirements.txt
export SARVAM_API_KEY=...                   # service token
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
# .env.local: AGENT_MODE=sarvam, SARVAM_API_KEY, SARVAM_DISHA_AGENT_ID, SARVAM_EXTRACTOR_AGENT_ID,
#             STORE_MODE=backend, BACKEND_URL=http://localhost:8000, BACKEND_SERVICE_KEY=dev-service-key
npm run dev                                 # http://localhost:3000/chat
npm test                                    # journey stage and guard tests
```

Without a token, leave `AGENT_MODE` unset to run the scripted mock agent.

**4. Staff portal**

```bash
cd apps/staff-portal && npm install
npm run dev                                 # http://localhost:3001 (NEXT_PUBLIC_API_URL defaults to :8000)
```

**5. Evals** (see `evals/README.md` and `evals/runner/README.md`)

```bash
python -m pytest evals -q                                   # grader, scorers, runner; no model calls
python -m evals.underwriting.evaluate                       # underwriting engine report; --rules file.yaml for a draft
python -m evals.runner.run --set smoke --workers 6          # simulated customers vs a local stack (spends credits)
python -m evals.trajectory.grade evals/runs/<run>/records.jsonl --scenarios evals/datasets/customer_journeys.jsonl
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
| `docs/` | Architecture, decisions, deployment, demo script, what breaks |

## Further reading

- [Backend and evals design](docs/architecture/backend-and-evals-design.md), [journey contract](docs/architecture/journey-contract.md), [widget contract](docs/architecture/widget-contract.md)
- [Agents](agents/README.md), [backend](backend/README.md), [chatbot](apps/chatbot/README.md), [staff portal](apps/staff-portal/README.md), [knowledge base](knowledge-base/README.md)
- [What breaks, what we'd fix next, and what it takes to go live](docs/what-breaks-and-next.md)
- [Demo script](docs/demo-script.md) and [live-change rehearsal](docs/live-change-rehearsal.md)
