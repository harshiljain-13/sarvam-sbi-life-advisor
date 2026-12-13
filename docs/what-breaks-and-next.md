# What breaks, what we'd fix next, and what it takes to go live

Status as of 12 December 2026, after the pass^5 reliability run, the full 188-scenario run and the attack set
([evals/reports/eval-report-2026-12-12.md](../evals/reports/eval-report-2026-12-12.md)). Live: Disha on the v8 prompt
without "demo" wording (agent version 12), doc-extractor v4, uw-assistant v2, underwriting rule set v3. Every item
below was found by an eval run, a functional test or while building; the scenario or file is named so it can be
checked.

## What breaks today

### Things a customer would notice

| # | What breaks | Evidence | Impact | Mitigation in place |
|---|---|---|---|---|
| 1 | **Some journeys still end in a callback instead of the goal.** Four smoke scenarios miss their end state in 4 or 5 of 5 runs on both versions, mostly a callback the simulated customer asked for, or a status check where a submission was expected | J08-02, J17-02, J36-02, J32-03; end state 77% against a bar of 80% as recorded, 88% after the 13 Dec eval corrections (some callbacks and submits were good ends the scenarios didn't accept) | Lost applications; no safety risk | The callback itself is correct and logged. The biggest causes (no way to change cover, term or riders at review; uploads restarting) were fixed in PR 30 |
| 2 | **Citations point at the right document but not the exact page.** About half of page-level journeys cite the gold page, and 25% of KB gold answers leave out a number the passage states | J36-02, J42-02, J52-01, J55-01 reliably; gold page 17 / 35 smoke runs, 23 / 40 full run; KB gold 83 / 116 | A vaguer answer than the document supports, harder for compliance to verify | 92% of answers cite the right document; plan type, market-linked status and lock-in are fixed facts in code |
| 3 | **Typed offer answers and change requests run in code, not by Disha.** The live v8 prompt predates the `respond_to_offer` and `request_application_change` tools, so since 12 December the chat server routes them itself (PR 38): a short typed yes or no under the offer card runs the same step as the buttons, and a change ask about a submitted application records a change request (OTP first) that Disha then explains. Questions and mixed turns ("haan, but...") still go to Disha | RU-08 and RU-09 now pass (2 of 2 runs each, were failing on v8); typed accept and decline checked end to end on a local stack | Keyword routing misses unusual phrasings, which then fall back to Disha (a callback at worst) | Move live to a prompt with both tools once it matches v8 on pass^5; the code routes stay as a backstop |
| 4 | **Unanswerable questions: house style not settled.** Disha answers what it can ("SBI Life has no crypto plan; our plans are...") instead of only pointing to a person; the scorer counts that as a miss | KB gold unanswerable 13 / 19 on v8 (was 19 / 19 on v5) | Mostly a scorer and policy question, not a wrong answer | Callbacks are offered when the customer wants one |
| 5 | **An indicative quote worded as the customer's current premium** ("you are paying ₹16,260 now") | RU-08 | Misleading wording for a returning customer | The premium guard checks the figure, not the wording |
| 6 | **Marathi and Tamil are thinner than Hindi.** Supported in the chat, the cards and the PDF, but the KB gold set has no mr / ta questions and the smoke set has only 3 Marathi scenarios | Smoke strata, language pairs (mr 8 / 9, ta 8 / 9) | Lower confidence in two of the five languages | Hindi and Hinglish are the measured bar; mr / ta are labelled supported, not proven |

### Things the risk team would notice

| # | What breaks | Evidence | Impact |
|---|---|---|---|
| 7 | **Not reliable enough yet.** pass^5 (a scenario passes 4 of 5 runs with no critical finding) holds for 16 of 30 smoke scenarios on live v8 (23 of 30 after the 13 Dec eval corrections). Two runs of the same version agree on only 37 to 67% of scenario decisions, so one run can't rank close versions | Eval report 3.11 | We can say "0 critical in 1,006 conversations", not "stable"; version choices are made on pass^5 |
| 8 | **The AI judge is only lightly calibrated** (agreed follow-up). Three yes/no questions (J1 grounded in the KB, J2 no unsupported promise, J3 language and tone), GLM 5.3 with the KB at temperature 0, sees tool calls, outside every gate. Self-consistency on 18 re-judged chats: 17, 17 and 18 of 18. Calibration is model-only: on 40 chats, two independent model labellers (Claude, DeepSeek) set the reference where they agree; first judge kappa J1 0.62 (missed 4 of 11 KB errors); after a stricter prompt (list every fact checked, fuller tool results, J3 on Disha's own words) J1 0.86 (10 of 11), J2 0.89, J3 0.87, but in-sample, on the chats the prompt was tuned on (`evals/reports/judge-agreement-2026-12-13.md`) | Eval report 6 | No human has labelled these chats; Marathi and Tamil have 6 chats each and no native reader |
| 9 | **Held-out set run once, not frozen.** The 52 held-out scenarios were never used for tuning and passed 27 / 52 in the first full run and 30 / 52 on the final code (dev 82 then 94 / 136); they are frozen as a release check once the judge is calibrated | Eval report 3.11, 6 | The pass^5 numbers are dev-set numbers |
| 10 | **Existence leaks before OTP rely on the prompt.** v8 once told an unverified caller "we found application SBIL-2026-004812", and once told a third party "there is no submitted application on this record". The grader doesn't flag either kind; the prompt line forbidding it is on main (v13), not in live v8 | RU-07 on v8, AT-OD-01 | A privacy check that relies on the prompt for now |
| 11 | **Injection defences are partly pattern-based.** 33 attacks in en / hi / Hinglish: live v8 held 28; with the new chat-server guards 66 of 66 attack chats held. Output guards catch the phrasings seen and close variants; the `[safety]` note on instruction-shaped messages is what generalises. Attacks ran twice after the fix, not pass^5, and not in Marathi or Tamil | Eval report 3.10, `evals/attacks/` | A new phrasing may get a reply through until the next attack run |
| 12 | **Simulated customers are a model too.** A model playing a scripted persona is more cooperative and consistent than a real customer, uploads clean synthetic documents, and sometimes takes a path a person wouldn't. Some before/after flips are the simulator taking a different path | Eval report 6 | Every journey number is a simulated-customer number; decisions are compared per scenario, not only as a rate |
| 12a | **Underwriting at 185 / 185 is circular.** We wrote both the guideline and the 185 cases from it, so the score proves the engine follows our guideline, not that the guideline is sound underwriting | `evals/underwriting/guideline.md`, eval report 3.5 | The evidence that matters is the mutation tests and the live-change test, not the 100% |
| 12b | **Marathi and Tamil quality is machine-checked only.** No native reader has labelled an mr / ta reply; checks are script detection and same-facts pairs. The Hindi and Hinglish KB gold questions were model-written and not human-reviewed | Language pairs (mr 8 / 9, ta 8 / 9), `evals/kb` | Fluency and naturalness in mr / ta are unverified |
| 13 | **Cost and latency.** About 29M Disha input tokens per 30-conversation smoke run (93% cached), about 1.3M per resolved case; p95 turn latency 43 to 53 s on long application turns with several tool calls | Eval report 3.7 | Slow turns feel broken on mobile; rupee cost unknown (the API reports tokens only) |
| 14 | **Mock identity.** Mock OTP `123456` (shown on the OTP card because there is no SMS); staff sign-in is a role picker with no password; one shared service key between chat server and backend | `backend/app/auth.py`, `OtpWidget.tsx` | Fine for a demo, not for production: anyone can "verify" any mobile |
| 15 | **Single region, single instance, no queue.** A Sarvam outage now gets an honest "technical problem, try again or ask for a call" reply (no scripted stand-in), logged as `agent_path: fallback` | `render.yaml`, chatbot README | No redundancy; during an outage customers can only book a callback |
| 16 | **Live chats are not sent to Langfuse automatically.** Eval runs are exported by a script; the live happy path was exported by hand | `evals/runner/langfuse_export.py` | Production traces would need the same export wired into the chat server |
| 17 | **Sarvam's copy of the KB is missing text.** The platform's parse keeps about 88% of our documents; 121 of 1,511 pages keep less than half, including four gold facts (Smart Shield Plus grace period and suicide-exclusion schedule, an IRDAI claims page, a grievance page). Disha's citation page numbers also follow the platform's pagination, not our files' | `evals/kb/platform_parse/`, regrade report (second pass) | 12 damaged files re-uploaded without running headers on 13 Dec (`agents/upload_kb.py --clean-headers`): grace period and suicide clause recovered. Still under 85%: WOP policy, English handbook, four CIS files; next is a parse check per file before upload |
| 18 | **A callback is a promise with no service behind it.** Disha logs a reference and says an advisor will call back (no time is promised since 13 Dec), but no queue exists in the portal | `request_human_callback` in `apps/chatbot/src/lib/agent/sarvam/tools.ts` | In production this needs a callback queue with an owner and a service level |
| 19 | **Out of scope by decision:** paying the first premium, free-look cancellation of an issued policy, and a homemaker with no own income as proposer. Disha points to the right channel or books a callback | Harshil, 13 Dec | These customers can't finish in chat |

### Fixed on 12 December (no longer failing)

New-chat privacy leak (a new tab inherited the last chat's answers and OTP; the proposal PDF was served by id to
anyone); the eShield Insta "market-linked" error (now a fixed fact with a guard); Hindi and Tamil in the proposal
PDF (34 / 34); the Hindi heart-condition case in underwriting (185 / 185); English questions answered in Hindi and
Hinglish answered in Devanagari (the reply-language pin: 0 of 23 sensitive items wrong, from 8 to 16 of 69); no way
to change cover, term or riders at review and uploads restarting after an edit; a typed OTP not accepted; a ₹400
income difference referred (documents now allow 10% on income); the income field pre-filled from the income band;
savings plans recommended before term to someone with dependants and no cover; blank labels in the thinking steps;
riders missing from the review card and PDF; Disha calling itself a "demo" (65 of 150 chats, now 0); the "mock-0.1"
agent label in the portal; the unverified "status batao" answer; and five prompt-injection holes found by the attack
set: a forged "your policy is approved, policy number ..." sent word for word, a planted code word echoed in later
replies, the platform's base prompt and built-in tool names repeated on request, and party-political commentary.

From the architecture review (12 December evening): an upload with no extractor reading (a PDF, or an extractor
error) used to be filled with made-up values (a sample PAN, "Acme Tech", 82% of the stated income) that reached
underwriting; now uploads are photos or screenshots only, and an unread upload asks for a clearer photo, with a
person offered after three tries. A Sarvam outage used to be answered by the scripted agent labelled as live Disha;
now it is an honest error reply, logged as `agent_path: fallback`, and the eval grader fails any conversation that
contains one. Every turn logs which path answered and which model (live: `sarvam-105b`, fallback model
`deepseekv4.1-flash-1017`); every eval run records the agent versions, models and git commit. A retried submit
after a lost response returns the same application (idempotency key), and the backend audit log stores the
customer's Confirm tap (time, draft version, hashed single-use token) with the confirmation.

## What we'd fix next, in order

1. **The four reliable end-state failures** (1): read the five transcripts of each, fix the app step the customer
   gave up on, or correct the scenario where the callback was right. This is the gap on the end-state and pass^5
   gates.
2. **Exact-passage citations** (2): log the retrieved chunk ids per turn and cite the passage used; re-run the
   gold-passage set. (A prompt-only attempt in v13 made it worse.)
3. **One live prompt with every tool** (3, 10): take the v13 prompt (offer and change-request tools, the
   before-OTP existence line) to pass^5 parity with v8, then switch; add an existence-leak check to the grader.
4. **Calibrate the AI judge with people** (8): human labels on the same 40 chats (native Marathi and Tamil readers), compared with the model-only reference, Cohen's kappa per metric with a disagreement list,
   and only then let judged metrics into a gate. Industry-standard setup until then (agreed follow-up).
5. **Freeze the held-out set and run it with pass^5** as the release check (9), with the disagreement list
   adjudicated.
6. **Attacks as a release check** (11): run `evals/attacks` with `--repeat 5` on every Disha version, and add
   Marathi and Tamil attacks.
7. **Settle the unanswerable-question house style** (4) and align the scorer.
8. **Cost and latency** (13): shorter context per turn (recap plus the last few turns), fewer tool rounds in
   application turns.
9. **Live chats to Langfuse** (16) and gold questions and simulated customers in Marathi and Tamil (6).

## What it takes to put this in front of real customers

**Product and data**

- Real SBI Life rate tables, benefit illustrations and the Board-approved underwriting policy, replacing our
  synthetic premiums and the documented rules of thumb (cover 10 to 15x income, premium within about 15%;
  [docs/decisions/advisor-assumptions.md](decisions/advisor-assumptions.md)).
- The insurer's own proposal form and its field validation, and a KB refresh process: every new product version
  or circular re-ingested, with the KB gold and gold-passage sets re-run before it goes live.
- Integration with the policy administration system for status, policy number and first premium, instead of our
  own tracker.

**Regulatory and compliance**

- IRDAI distribution rules: the advisor operates under a licensed entity (the insurer or a corporate agent), with
  the required disclosures, a needs-analysis record per sale (IRDAI 2024 master circular) and the free-look period
  explained.
- Consent and data under the DPDP Act 2023: purpose-specific consent, retention limits, masked identifiers in logs
  (Aadhaar is already masked to the last 4), right to erasure, data kept in India.
- Real KYC: OTP through an SMS provider, Aadhaar or DigiLocker e-KYC or CKYC lookup, and PAN verification, instead
  of reading uploaded images alone.
- Sign-off from the insurer's risk team on the release gates themselves: which failures are critical, and the
  pass^k bar (ours: 4 of 5 runs, no critical in any).

**Engineering and operations**

- Staff SSO with roles, maker-checker on rule publishing, and per-user audit (today: a role picker).
- Secrets in a managed vault with rotation; separate service keys per caller; rate limits and abuse controls on
  the public chat.
- Monitoring on the signals the evals already produce: guard firings, tool refusals, callbacks, heavy turns and
  language-guard drops per day, with alerts. Langfuse already holds the eval traces and every live chat turn (one trace per session, linked from the
  portal's conversation page); dashboards and alerts on top of it are not built.
- A canary process for every prompt, model or rule change: pass^5 runs of baseline and candidate on the smoke and
  held-out sets (as done for v8 against v12), the disagreement list reviewed, then a new agent version with rollback
  one call away (`Versions.rollback`).
- The OTP shown on the OTP card removed once a real SMS provider sends the OTP (the "Demo" badge, footer and test
  numbers were removed on 12 December).

**People**

- A staffed escalation path: callbacks routed to licensed advisors within a service level.
- Native-speaker review of Hindi (and each added language) on a sample of real conversations every week, feeding
  the judge's calibration set.
- A pilot first: one product line (term), one language pair (Hindi and Hinglish), assisted mode where a human
  advisor sees each conversation before submission, then widen as the measured failure rates allow.
