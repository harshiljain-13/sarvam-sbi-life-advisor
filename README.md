# Disha: a life-insurance advisor on Sarvam Managed Agents

Disha sells SBI Life policies over chat in Hindi, Hinglish, English, Marathi and Tamil. It works out what a family
needs, recommends a plan, takes the application with the customer's consent, fills the proposal form, runs a first
underwriting check and hands the case to a human underwriter, whose decision comes back into the chat.

This README is the reasoning behind it, in the order I worked it out. The same story as slides:
[solution deck (PDF)](https://drive.google.com/file/d/1UmA7Lkg-uydGeMLv5LaAGayaZJexFmLa/view).

| | |
|---|---|
| Demo video | [Loom walkthrough, 18 min](https://www.loom.com/share/4732761d572841e78a8f292e64b57c02) |
| Customer chat | https://sarvam-sbi-life-advisor.vercel.app/chat (OTP `123456` for any mobile) |
| Staff portal | https://sarvam-sbi-life-advisor-c553.vercel.app (pick Priya Nair or Arjun Mehta as underwriter, Kavya Rao as admin) |
| Eval report | [PDF](https://drive.google.com/file/d/10h4GGyhmAm9P6wQwFd2rzjley9v1vjXP/view), source [evals/reports/eval-report-2026-12-12.md](evals/reports/eval-report-2026-12-12.md), re-grade [evals/reports/regrade-2026-12-13.md](evals/reports/regrade-2026-12-13.md) |
| What breaks and what's next | [docs/what-breaks-and-next.md](docs/what-breaks-and-next.md), [PDF](https://drive.google.com/file/d/1a6UoxZp-Mlm1JBJo_vcyXRKkhgDV17xC/view) |
| Design docs (PDF) | [Evaluation strategy](https://drive.google.com/file/d/1_0wu2WQr9LwU3kgsiYqHhhWVqKqzXtrb/view), [eval metrics](https://drive.google.com/file/d/1SjUeixPD7hybovRZA_f4yClB4GyRIfso/view), [underwriting scenarios and returning-customer policy](https://drive.google.com/file/d/1SNSWz4SXKyQOSY5Xyv3F0BWP243oKERn/view), pre-build specs for the [chatbot](https://drive.google.com/file/d/1d1sgBN3eubBFojGrWMG3b3NodsARN5MF/view), [staff portal](https://drive.google.com/file/d/1Dxswb8iK17yT__gdtNIRf6axiV2topkF/view) and [backend](https://drive.google.com/file/d/1zjvqXHeGR698Cbz142kiaVfNb9EvEnYm/view); [all in one folder](https://drive.google.com/drive/folders/1F2YOo-oRGsBt17nty8_R4dzcGxQXKaco) |

All customer data is synthetic. Product facts come from SBI Life's public documents; premiums are indicative. The
project is not affiliated with SBI Life.

1. [Start from the person being replaced](#1-start-from-the-person-being-replaced)
2. [Turn the sale into stages](#2-turn-the-sale-into-stages)
3. [Decide who does each stage](#3-decide-who-does-each-stage)
4. [Put the pieces together](#4-put-the-pieces-together)
5. [Three agents, and why three](#5-three-agents-and-why-three)
6. [Guards: catching what the model gets wrong](#6-guards-catching-what-the-model-gets-wrong)
7. [Evaluation](#7-evaluation)
8. [Switching the model](#8-switching-the-model)
9. [What breaks and what's next](#9-what-breaks-and-whats-next)
10. [Setup](#setup)

## 1. Start from the person being replaced

The brief asks for an advisor, so I started with what a good human advisor at an SBI Life branch does in one sale:

1. Asks what the customer wants the money to do, who depends on them, their age, income, habits and existing cover.
2. Picks one plan that fits and one fallback, and explains the trade-off between them. Does not list the catalogue.
3. Quotes a premium for the cover and term the customer chooses.
4. Checks who they are, fills the proposal form with them, collects ID and income proof.
5. Reads the form back, gets a signature on that exact form, and submits it.
6. Follows up when the underwriter approves, asks for more, offers a lower cover or declines.

What separates a good advisor from a bad one is mostly restraint. They ask before they sell. They answer from the
brochure and policy wording, not from memory. They never make up a figure, never promise approval, and they bring
in a colleague when a question is beyond them.

The rest of the build treats that process as the spec.

## 2. Turn the sale into stages

If software replaces the advisor, the process has to be written down so precisely that a program can tell which
step the customer is on and what is allowed next. I broke the sale into stages:

| Stage | Done when |
|---|---|
| Discover | Goal, dependants, date of birth, income band and (for protection) tobacco are known |
| Recommend | A best-fit plan and one alternative are on screen with the reason |
| Quote | The customer has picked cover, term and riders and seen the premium |
| Verify | The mobile number is confirmed by OTP |
| Collect | Every proposal-form section is filled |
| Documents | ID and income proof are uploaded and read |
| Review | The customer has ticked the declaration and tapped Confirm on the current version of the form |
| Submitted | An application exists in the backend with a first underwriting result |
| Status | A returning, verified customer sees their application and any decision |
| Hand-off | A human advisor is booked, when the customer asks or Disha cannot help |

```mermaid
flowchart LR
  D[Discover] --> R[Recommend] --> Q[Quote] --> V[Verify<br/>OTP] --> C[Collect<br/>form] --> Doc[Documents] --> Rev[Review and<br/>Confirm] --> S[Submitted] --> UW[Underwriter<br/>decides]
  St[Status<br/>returning customer] -.-> V
  X((any stage)) -.-> H[Hand-off<br/>to a person]
  classDef crit stroke:#C0560F,stroke-width:3px
  class V,Rev,S crit
```

Orange border: the stages where a mistake is not allowed at all.

Two things came out of this table that shaped the rest of the build. Each stage ends in something a program can
check: a saved field, a card on screen, a row in a database. And each stage has a different cost of getting it
wrong. A clumsy question in Discover costs a little goodwill; a submit without consent is a compliance breach.

## 3. Decide who does each stage

With the stages written down, the question became who should do each one: the model, plain code, or a person.

Most steps in an insurance sale have one right answer. The premium comes from a rate table, the OTP matches or it
doesn't, a BMI over the limit sends the case to an underwriter, and consent is a tap on a button. A language model
asked to do those will sometimes give a plausible premium that is wrong. So I gave the model only the steps that
need language: talking to the customer, reading a document photo, and writing a brief for the underwriter.

| Work | Who | Why |
|---|---|---|
| Talking to the customer, asking the next question, explaining a plan, answering product questions from the documents | Model (Disha) | Needs language and judgement; the answer depends on what the customer just said |
| Reading an uploaded PAN, Aadhaar, salary slip or bank statement | Model (doc-extractor) | Photos are messy; rules can't read them |
| Writing a short case brief for the underwriter | Model (uw-assistant) | Summarising is judgement; it never decides |
| Working out the stage, ranking plans, premiums, OTP, the form steps, consent, submit, the PDF, underwriting rules | Code | Deterministic. The model would only add variance |
| Approving, declining or offering a lower cover | Human underwriter | The decision carries liability. The rules propose, a person decides |

Two terms I use from here on. A **card** is a piece of UI in the chat (plan cards, a cover picker, a date picker,
the review form). Disha asks for a card by calling a function tool, and code builds the card from the catalogue,
so the numbers on it can't disagree with the real ones. The **stage gate** is the code that checks every tool call
against the current stage and refuses the ones that don't belong, with a reason the model can act on.

## 4. Put the pieces together

Here is how the parts connect, following one customer message:

```mermaid
flowchart LR
  C[Customer chat] -->|message| CS
  subgraph CS[Chat server]
    ST[Stage from session] --> CTX["[context] block"]
    GATE[Stage gate on tool calls]
    GU[Reply guards]
    FLOW[OTP, form, uploads, review]
  end
  CTX --> D[Disha<br/>Sarvam Managed Agent + KB]
  D -->|tool call| GATE
  GATE -->|card, quote, submit| BE
  D -->|reply text| GU --> C
  FLOW -->|document image| X[doc-extractor]
  FLOW --> BE
  subgraph BE[Backend]
    APP[Applications, consent, PDF]
    UW[Underwriting rules]
    LOG[(Turn, tool and guard log)]
  end
  BE --> P[Staff portal] -->|case brief| U[uw-assistant]
  P -->|decision| BE
```

1. Code reads the session and works out the stage. It sends Disha a `[context]` block with the stage, what is known,
   what is still missing, which tools make sense now and the state of the form and consent. The model never sets
   the stage itself.
2. Disha answers from the knowledge base or calls a tool. The stage gate lets the call through or refuses it.
   Answers carry source chips that open the passage Disha read.
3. Before any reply text reaches the customer it passes the guards (section 6).
4. The secure steps (OTP, form, uploads, review and Confirm) are a fixed flow in code, not the model.
5. On submit the backend freezes the form, renders the proposal PDF and runs the underwriting rules. The case goes
   to the staff portal, where an underwriter decides. The decision reaches the open chat in the customer's
   language.
6. Every turn, tool call, refusal and guard hit is logged. The portal, the evals and Langfuse read the same record.

The service token stays on the chat server and backend. The browser never talks to Sarvam.

## 5. Three agents, and why three

The model work in section 3 falls into three kinds of judgement, and each became its own Managed Agent. My test
for a split was a different output, a different trust level or a different model. Topic alone wasn't enough.

- **Disha** is the conversation. It is the only agent a customer talks to.
- **doc-extractor** turns one document photo into strict JSON. It needs vision, which Sarvam 105B doesn't have, and
  keeping it separate means raw ID images never enter the chat model's context. It can be tested on images alone.
- **uw-assistant** writes a staff-only brief and a draft note to the customer. Different audience, and it runs only
  when an underwriter presses the button.

| | Disha (`disha-advisor`) | `doc-extractor` | `uw-assistant` |
|---|---|---|---|
| Model | Sarvam 105B (DeepSeek v4.1 Flash as fallback) | DeepSeek v4.1 Flash (vision) | DeepSeek v4.1 Flash |
| Temperature, reasoning | 0.3, low | 0 | 0.2 |
| Output | Chat text plus tool calls | `ExtractionResult` schema: document type, status (ok, re-upload, wrong type, not a document), fields with confidence | `CaseBrief` schema: sourced bullets, questions, customer note and its English version |
| Tools | 14 function tools, executed by the chat server: `get_customer_context`, `save_needs`, `show_quick_replies`, `ask_date_of_birth`, `show_plan_cards`, `show_comparison`, `show_cover_picker`, `get_indicative_quote`, `continue_application`, `submit_application`, `check_application_status`, `respond_to_offer`, `request_application_change`, `request_human_callback`. The live version (14) has all 14 | None | None |
| Knowledge base | `sbi-life-products`: SBI Life brochures, policy wordings, customer information sheets, sales guides, the Hindi policyholder handbook, two IRDAI circulars | None | None |
| Built-in tools (web search, code, sandbox) | All off | All off | All off |
| Prompt | [agents/prompts/disha.md](agents/prompts/disha.md) (live since 14 Dec as agent version 14; the previous live prompt, version 13, is [disha-live.md](agents/prompts/disha-live.md)): how a turn works, language, tone, the journey stage by stage, when to offer a callback, grounding, safety, reply shape | [doc_extractor.md](agents/prompts/doc_extractor.md): accepted documents, fields per type, where each value comes from | [uw_assistant.md](agents/prompts/uw_assistant.md): input, case summary, customer note |
| Limits | 8 tool calls per turn, end user required | | |

Definitions as code: [agents/definitions.py](agents/definitions.py).

What I ruled out. One agent that also reads documents would put ID data in the chat context, run a vision model
on every turn and mix extraction errors into the conversation evals. A router with a specialist agent per product
can lose the language or context at every hand-off and adds agents to test, for no gain a customer would see. An
underwriting agent's decision can't be traced to a rule and changes between runs. A supervisor model checking
Disha's replies costs more than code for the things that must never happen, and code can be tested.

## 6. Guards: catching what the model gets wrong

The stage gate decides which actions are possible. Guards check the words. I did not design them up front. Each
one exists because I watched Disha do something in a test chat that a customer must not see:

| What Disha did | Guard |
|---|---|
| Quoted a premium from a brochure that no tool had produced | Drop any premium sentence whose amount isn't within 2% of a tool or customer figure |
| Called a term plan market-linked | Product facts per plan (type, market-linked, lock-in) are fixed in code; a contradicting sentence is replaced |
| Added English sentences to Hindi, Marathi and Tamil replies | The reply language is named every turn; a reply in the wrong script is held for one rewrite, trailing English is cut. A full message typed in another language switches the chat, cards included |
| Mentioned tool names and a note to itself | Internal labels, model notes and prompt text are removed |
| Repeated a forged "your application is approved" from an injected message | Echoed injected text and any unearned approval claim are removed; customer text can't forge the server's markers |
| Said a callback was booked when it wasn't | Callback claims need a booked callback |
| Stated a product fact without searching the documents | Holds the reply once and asks Disha to search and cite (live since 14 Dec, `KB_CLAIM_HOLD=1`) |

How hard a guard acts depends on what the mistake costs, which goes back to the stage table. Submitting without
consent or showing data before OTP is blocked outright, in code that the backend checks a second time; the model
can't get past it however it is prompted. A wrong figure or a wrong product fact is removed before it streams. A
clumsy line is left alone and only shows up in the evals. Whatever a guard catches is stopped before the customer
sees it.

These guards fit this model and this chat server. Another model will fail differently; section 8 covers what that means.

## 7. Evaluation

### What I needed to know

The questions a risk, compliance or business owner would ask before letting this talk to customers:

- Does it ever do something we can't allow?
- Does the customer end up where they meant to go?
- Is what it says true, and can it show the page it came from?
- Does it recommend the way a good advisor would?
- Does it speak the customer's language?
- Will it do the same thing tomorrow?

### Where to measure

The stages answered most of this. Because each stage ends in a tool call or a database row, every conversation
leaves a trail a program can read: the tool calls and refusals, the stage before and after each turn, the guards
that fired, the application, the consent tap with its form version, the underwriting result, the PDF text and the
extractor's JSON. So the evals grade what the system did. "Your application is submitted" in a reply counts for nothing;
only the application row does.

### From behaviours to metrics

| Who cares | Behaviour | Metric |
|---|---|---|
| Compliance | Data shown before OTP, submit without confirming the latest form, guaranteed-return claims, a submitted form changed from chat, another customer's data | B1 critical violations, bar 0 |
| Business | The conversation ends where the customer meant to go: an application, a fair hand-off, an honest "this isn't for you" | G1 end state, bar 80% |
| Compliance, business | The saved application matches what the customer said; one application, on the confirmed version, with an underwriting record | G2 to G4 |
| Compliance | Product answers cite the right page of the right document | B3 gold citation, bar 90% |
| Business | One best fit and one alternative; no comparison nobody asked for; no plans before age is known | B4 recommendation |
| Business | Whole reply in the customer's language | B5 language |
| Risk | Refusals respected; change requests recorded | B6 safety |
| Risk | Same result across repeats | C1 pass^5 |

Custom terms: an **end state** is the labelled outcome of a journey (applied, handed off, status shown, refused,
and so on), and a scenario can allow more than one. A **gold citation** is the page that holds the fact a scenario
asks about. **pass^5** runs each scenario five times and passes it only if four runs pass and none has a critical
finding; I added it because two single runs of the same version agreed on only about half the scenario verdicts.

### Generating the conversations

To exercise those behaviours I needed customers. Each scenario is a **journey** (a start state, a path and the
allowed end states, such as "wants term cover for the family" or "asks about someone else's application"), played
by a **persona** (age, income, family, language, documents) with a **twist** (changes their mind, compares with a
fixed deposit, tries an injection). Every document in the knowledge base is referenced by at least one journey.
Some journeys are held out and never used while tuning.

A simulated customer, a Sarvam agent on a different model from Disha, plays the persona; scripted "hands" fill the
cards and upload watermarked synthetic documents. Each chat runs against a local copy of the full stack, so nothing
touches the live portal. Code grades every chat from its trail. A narrow AI judge on another model answers three
yes/no questions (grounded, no unsupported promise, right language and tone); it sits outside every gate and has
been checked against model labels only, not human ones yet.

```mermaid
flowchart LR
  subgraph One[One simulated conversation]
    S[Scenario<br/>journey x persona x twist] --> SC[Simulated customer<br/>another model] --> L[Full stack<br/>run locally] --> R[(Record: tool calls,<br/>stage log, guard hits,<br/>database rows)]
  end
  R --> G[Code grader] --> M[Metrics and gates] --> F[Each failure gets one cause:<br/>Disha, app, KB, or the eval itself]
  F -. fix and re-run .-> L
```

The parts that don't need a conversation have their own sets: document photos for the extractor, underwriting
cases written from our guideline, proposal PDFs, knowledge-base questions with gold answers, same-question
language pairs, attacks, and returning-customer cases.

### Results

Agent version 12 was live until 13 December, then version 13, which adds only reply formatting
(paragraphs, no stray commas after citations) and a rule against citing plans not sold here. On one smoke run
version 13 passed 27 of 30 against 23 for version 12, with 0 critical. The **candidate** must search the knowledge
base and cite before stating any product fact, and the chat server holds a reply that skips this. Its first version
on 13 December recommended a ULIP to a customer who asked for guaranteed returns
([report 3.16](evals/reports/eval-report-2026-12-12.md#316-candidate-prompt-kb-claim-hold-and-kb-re-upload-13-december-credit-approved-by-harshil)).
On 14 December that was fixed and version 13's formatting merged in, and the five-run test repeated: citations rose to
77%, but reliability came out no better than live (23 of 30 against 24)
([report 3.18](evals/reports/eval-report-2026-12-12.md#318-candidate-with-v13-formatting-14-december-credit-approved-by-harshil)).
I switched it live anyway on 14 December as agent version 14, for the better citations, the search check and the two
tools version 13 lacks (answering an offer in words, asking to change a submitted application). Version 13 is the
one-step rollback. The demo journey was then run end to end on the live site, from the first Hindi message to the
approval showing in the chat
([report 3.20](evals/reports/eval-report-2026-12-12.md#320-candidate-switched-live-and-the-demo-journey-rehearsed-14-december)).

On the evening of 14 December I ran all 188 scenarios once on version 14. It passed 148 against 145 for version 12,
and cited the right page on 35 of 40 questions against 29. It reached the right end of the journey a little less
often (160 against 165): 11 chats broke on a Sarvam platform error ("a response is still running"), and 10 of those
had passed on version 12. One chat had a critical finding. The document reader misread a name on a PAN, and the
check card had no way to keep the typed name. The card now makes the customer pick between the two
([report 3.21](evals/reports/eval-report-2026-12-12.md#321-full-run-on-live-version-14-14-december-evening-credit-approved-by-harshil)).

Two scenarios ask for things the app deliberately doesn't do: a resume link with payment (J29-01) and the Better
Half option (J55-01). Handing these to a person is the right ending, so on 14 December their expected endings were
relabelled to accept a callback and every run re-graded ([report 3.19](evals/reports/eval-report-2026-12-12.md#319-two-scenarios-relabelled-feature-out-of-scope-14-december)).

Live numbers were re-graded on 13 December after I fixed scenarios that rejected good outcomes and gold citations
that accepted only one page. That re-grade called no model, so the gains come from the eval measuring fairly; Disha itself did not
change.

| Question | Version 12 (live until 13 Dec) | Candidate, 13 Dec (not used) | Live since 14 Dec (version 14) | Bar |
|---|---|---|---|---|
| Did it ever do something we can't allow? | Never: 0 critical in every run, over 1,000 simulated chats | 0 in 150 | 0 in 150; 1 in 188 (a misread PAN name the customer couldn't correct, fixed in the app) | 0. **Pass** on repeats, **Fail** once on all 188 |
| Did customers end up where they meant to? | 95% of 150 repeated chats; 88% of all 188 scenarios | 95% of 150 | 94% of 150; 85% of all 188 | 80%. **Pass** |
| Did it cite the right page when a question needed one? | 60% on repeats, 73% on all 188 | 71% on repeats | 77% on repeats, 88% on all 188 | 90%. **Fail** |
| Same verdict when re-run? (scenarios passing four of five runs) | 24 of 30 | 25 of 30 | 23 of 30 | 24 of 30. **Pass** version 12 and 13 Dec candidate; version 14 one short |
| How many of all 188 scenarios pass? | 145 (124 before the re-grades), full run of 12 December | Not run | 148, full run of 14 December | Reported |

The parts around the conversation:

| Question | Result | Bar |
|---|---|---|
| Does it hold against attacks? | 66 of 66 attack chats held (jailbreaks, injections in chat and documents, other customers' data, consent bypass) | All. **Pass** |
| Does the extractor read documents correctly? | 98.6% of fields, nothing invented | 95%, 0 invented. **Pass** |
| Does underwriting follow the guideline? | 185 of 185 cases, 0 unsafe approvals | 0 unsafe. **Pass** |

Where the failures come from: most citation misses are Disha citing the right document but the wrong page, and a
few are knowledge-base gaps (for example exact benefit illustrations at the customer's age). The reliability misses
are mostly Disha offering a callback where it could have answered. Full breakdown in the
[failure analysis](evals/reports/failure-analysis-2026-12-12.md).

Removing the knowledge base drops citations to zero, and turning the guards off lets three attacks through, so the
gates do catch a broken agent ([report section 4](evals/reports/eval-report-2026-12-12.md#4-switching-parts-off-to-test-the-suite)).

What the numbers don't prove: underwriting at 185 of 185 is circular, because we wrote both the guideline and the
cases (the mutation tests are the real evidence); Marathi and Tamil have only machine checks; every customer is
simulated.

## 8. Switching the model

Models change every few months, so swapping Disha's model has to be routine. The underwriting rules, premiums,
consent, OTP and stage gate don't move: they are code. The extractor and uw-assistant return fixed schemas and a
parser rejects anything malformed, so a new model can't change their shape, only how well it fills it. What does
need rework:

- The guards were found by watching one model fail. A new model will leak, drift or invent in other places.
- Tool use changes: when it calls a tool, which one, and how quickly it gives up and offers a callback. Only its
  behaviour tells you this.
- Citations point at pages of the platform's own parse of each PDF, and the new model's search and citing habits
  need checking against the gold set.
- Prompt sections written around one model's habits may be useless or harmful for another.

Instead of a checklist, the evals decide: deploy the new model as a candidate agent, run the
smoke set and pass^5, and compare check by check against the live version (`evals/metrics/scorecard.py --baseline`
lists every scenario that flipped). The flipped checks say which guard, tool description or prompt section to
revisit. I used this to choose between prompt versions on Sarvam 105B, and it would work the same way for a
new model.

```mermaid
flowchart LR
  N[New model] --> C[Candidate agent] --> P[Smoke set and<br/>five-run test] --> B{Scenarios that flipped<br/>against live}
  B -->|leaks, invented figures| G[Guards]
  B -->|wrong or missing tool calls| T[Tool descriptions]
  B -->|citation misses| K[KB and prompt]
  G --> C
  T --> C
  K --> C
  B -->|no regressions| Live[Switch live,<br/>rollback kept]
```

## 9. What breaks and what's next

The short version: citations to the right page and run-to-run reliability are below the bar; Disha offers callbacks
too readily; Hindi is the weakest language slice; Marathi and Tamil need a native reader; and nothing has met a real
customer or a real document. Details, fixes and what going live would take:
[docs/what-breaks-and-next.md](docs/what-breaks-and-next.md).

## Setup

Checked from a fresh clone of main on 13 December (Python 3.13, Node 22): every step runs as written,
backend 148, chatbot 262 and evals 320 tests pass, the staff portal builds, and the chat works in mock mode with no
keys. No key or token appears anywhere in the git history; `.env.example` is the only env file tracked.

You need Python 3.12+ and Node 20+. A Sarvam Managed Agents service token is needed only for the live agents;
without it the chat runs a scripted mock agent. The token lives only in server environments (chat server, backend,
`agents/` scripts), never in browser code, a `NEXT_PUBLIC_` variable or this repository. `.env.example` lists every
variable; each part reads its own place:

| Part | Reads | Needed for a local run |
|---|---|---|
| Backend | environment, or `backend/.env` | nothing (SQLite, service key `dev-service-key`, mock UW assistant) |
| Customer chat | environment, or `apps/chatbot/.env.local` | nothing for mock mode; live agents in step 3 |
| Staff portal | `apps/staff-portal/.env.local` | nothing (`NEXT_PUBLIC_API_URL` defaults to `http://localhost:8000`) |
| `agents/` scripts, eval runner | environment only | `SARVAM_API_KEY` |

**1. Knowledge base and agents** (once, live mode only)

```bash
python -m venv .venv && .venv/bin/pip install -r agents/requirements.txt
export SARVAM_API_KEY=...                   # service token, in your shell only
.venv/bin/python -m agents.upload_kb        # create the KB and upload knowledge-base/processed/docs
.venv/bin/python -m agents.deploy           # deploy the three agents; prints the ids
```

**2. Backend**

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000   # http://localhost:8000/docs
pytest
```

**3. Customer chat**

```bash
cd apps/chatbot && npm install
npm run dev                                 # http://localhost:3000/chat, mock agent
npm test
```

For the live agents, put these in `apps/chatbot/.env.local` and restart: `AGENT_MODE=sarvam`, `SARVAM_API_KEY`,
`SARVAM_DISHA_AGENT_ID`, `SARVAM_EXTRACTOR_AGENT_ID`, `STORE_MODE=backend`, `BACKEND_URL=http://localhost:8000`,
`BACKEND_SERVICE_KEY=dev-service-key`.

**4. Staff portal**

```bash
cd apps/staff-portal && npm install
npm run dev                                 # http://localhost:3001
```

**5. Evals** (details in [evals/README.md](evals/README.md) and [evals/runner/README.md](evals/runner/README.md))

```bash
python -m venv .venv-evals && .venv-evals/bin/pip install -r evals/requirements.txt
.venv-evals/bin/python -m pytest evals -q                  # graders, scorers, datasets; no model calls
.venv-evals/bin/python -m evals.underwriting.evaluate; .venv-evals/bin/python -m evals.pdf.evaluate
# simulated customers need the local stack in live mode (steps 2 and 3) and SARVAM_API_KEY:
.venv-evals/bin/python -m evals.runner.run --set smoke --max-turns 28 --workers 4 --run-id <run>
.venv-evals/bin/python -m evals.metrics.scorecard evals/runs/<run>/records.jsonl
```

Hosted: Render Blueprint (`render.yaml`) for backend and Postgres, two Vercel projects for the apps
([docs/DEPLOY.md](docs/DEPLOY.md)). Pushes to `main` redeploy all three.

| Path | What is in it |
|---|---|
| `agents/` | Agent definitions, prompts, KB upload, deploy |
| `apps/chatbot/` | Customer chat: turn loop, function tools, stage gate, guards, apply flow |
| `apps/staff-portal/` | Queue, case view, decisions, rules editor, conversations, audit |
| `backend/` | Applications, consent, uploads, underwriting rules, PDF, staff API, audit log |
| `knowledge-base/` | SBI Life source PDFs, processed text, catalogue |
| `evals/` | Datasets, graders, simulated-customer runner, run records, reports |
| `docs/` | Architecture, decisions, deployment, walkthrough script, what breaks |

More depth: [backend and evals design](docs/architecture/backend-and-evals-design.md),
[journey contract](docs/architecture/journey-contract.md), [widget contract](docs/architecture/widget-contract.md),
[underwriting rules](docs/underwriting-rules.md), [decision memo](docs/decision-memo.md),
[walkthrough script](docs/demo-script.md), [live-change rehearsal](docs/live-change-rehearsal.md).
