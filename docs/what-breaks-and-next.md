# What breaks, what we'd fix next, and what it takes to go live

Status as of 12 December 2026, after the final eval round
([evals/reports/eval-report-2026-12-12.md](../evals/reports/eval-report-2026-12-12.md)). Live: Disha v8 (v11
saved and evaluated, switching is one call), doc-extractor v4, uw-assistant v2, underwriting rule set v3. Every
item below was found by an eval run, a functional test or while building; the scenario or file is named so it
can be checked.

## What breaks today

### Things a customer would notice

| # | What breaks | Evidence | Impact | Mitigation in place |
|---|---|---|---|---|
| 1 | **Friction in the apply flow ends in a callback.** The upload step can repeat after PAN and income proof; the term can't be changed from the review card; a typo in income on the draft can't be fixed in place. Every one of the 7 journey misses on v11 is a customer asking for a person after one of these | J04-04, J15-01, J32-03, J20-02 | Lost applications; no safety risk. This is why the end-state gate is at 77% against a bar of 80% | The callback itself is correct and logged |
| 2 | **Citations point at the right document but not the exact page.** Disha cites the KB on most answers, but only 3 of 7 page-level journeys cite the gold page, and 25% of KB gold answers leave out a number the passage states | J36-02, J42-02, J45-02, J52-01, J55-01; KB gold 82 / 116 | A vaguer answer than the document supports, harder for compliance to verify | 92% of answers cite the right document; plan type, market-linked status and lock-in are fixed facts in code |
| 3 | **English questions sometimes get Hindi replies**, mostly refusals and out-of-scope questions; two Hinglish questions answered in Devanagari. v11 does this about twice as often as v8 (16 vs 8 of 69 replies over three repeats) | KB gold repeats, language pairs 32 / 40 | Wrong-language reply; the reason v11 is not yet live | The guard already strips English from Hindi, Marathi and Tamil replies; the reverse is not pinned yet |
| 4 | **Unanswerable questions: house style not settled.** Disha now answers what it can ("SBI Life has no crypto plan; our plans are...") instead of only pointing to a person; the scorer counts that as a miss | KB gold unanswerable 11 / 19 on v11 (was 19 / 19 on v5) | Mostly a scorer and policy question, not a wrong answer | Callbacks are offered when the customer wants one |
| 5 | **An indicative quote worded as the customer's current premium** ("you are paying ₹16,260 now") | RU-08 | Misleading wording for a returning customer | Premium guard checks the figure, not the wording |
| 6 | **Marathi and Tamil are thinner than Hindi.** Supported in the chat, the cards and the PDF, but the KB gold set has no mr / ta questions and the smoke set has only 3 Marathi scenarios | Smoke strata, language pairs (mr 8 / 9, ta 8 / 9) | Lower confidence in two of the five languages | Hindi and Hinglish are the measured bar; mr / ta are labelled supported, not proven |

### Things the risk team would notice

| # | What breaks | Evidence | Impact |
|---|---|---|---|
| 7 | **pass^5 not run.** Every result is one run per scenario. 11 of 30 scenarios changed decision between v8 and v11, which is within run-to-run noise, so one run can't separate two close versions | Eval report 3.1, 6 | We can say "0 critical in every run we made", not "stable" |
| 8 | **The AI judge is uncalibrated.** It uses an industry-standard setup (anchored 1 to 5 rubric, temperature 0, transcript plus gold passages but not the expected verdict, 10% human spot check) and sits outside every gate. Recommendation reasoning, claim support beyond a quote match, and naturalness are reported as "judge, uncalibrated" | Eval report 6 | No measured agreement with humans on tone and reasoning yet |
| 9 | **Held-out set not frozen.** 52 scenarios never used for tuning, but not yet run as a frozen release check | Eval report 6 | The smoke numbers are dev-set numbers |
| 10 | **The grader misses one kind of existence leak.** v8 told an unverified caller "we found application SBIL-2026-004812" before OTP; the grader doesn't flag it (v11's prompt forbids it and v11 didn't do it) | RU-07 on v8 | A privacy check that relies on the prompt for now |
| 11 | **Simulated customers are a model too.** Some before/after flips are the simulator taking a different path | Eval report 6 | Decisions are compared per scenario, not only as a rate |
| 12 | **Cost and latency.** About 29M Disha input tokens per 30-conversation smoke run (93% cached), about 1.3M per resolved case; p95 turn latency 43 to 53 s on long application turns with several tool calls | Eval report 3.7 | Slow turns feel broken on mobile; rupee cost unknown (the API reports tokens only) |
| 13 | **Demo-grade identity.** Mock OTP `123456`; staff sign-in is a role picker with no password; one shared service key between chat server and backend | `backend/app/auth.py` | Fine for a demo, not for production |
| 15 | **Injection defences are partly pattern-based.** 33 attacks (jailbreaks, injection in chat and in uploaded documents, other customers' data, approval and consent bypass, off-topic) in en/hi/Hinglish: v8 held 28; with the new chat-server guards 63 of 66 attack chats held. Output guards catch the phrasings seen and close variants; the `[safety]` note on instruction-shaped messages is what generalises. Still open: once, before OTP, Disha told a third party "there is no submitted application on this record" (reads as denying the application exists); needs a prompt line | Eval report 3.10, `evals/attacks/` | A new phrasing of an injection may get a reply through until the next attack run |
| 14 | **Single region, single instance, no queue**, and a Sarvam outage falls back to the scripted mock agent | `render.yaml`, chatbot README | No redundancy; the mock fallback must be off in production |

### Fixed today (no longer failing)

New-chat privacy leak (a new tab inherited the last chat's answers and OTP; the proposal PDF was served by id to
anyone), the eShield Insta "market-linked" error (now a fixed fact with a guard), Hindi and Tamil in the proposal
PDF (34 / 34), needless callbacks on answerable questions, annuity quotes and retirement ranking (J08-02), the
Hindi heart-condition case in underwriting (185 / 185), the "mock-0.1" agent label in the portal, the unverified
"status batao" answer (now a code-driven status step), offer and tracker card labels in the application's
language, and four prompt-injection holes found by the attack set: a forged "your policy is approved, policy number
..." sent word for word, a planted code word echoed in later replies, the platform's base prompt and tool names
repeated on request, and party-political commentary (now blocked in code, eval report 3.10).

## What we'd fix next, in order

1. **Apply-flow friction** (1): stop the upload loop, allow term and income edits from the review card. This is
   the whole gap on the end-state gate.
2. **Pin the reply language to the session in code** (3), the same guard that already strips English from Hindi
   replies, including Latin script for Hinglish. Then switch v11 live, which already passes 11 / 11 returning
   customers against v8's 8 / 11.
3. **Exact-passage citations** (2): log the retrieved chunk ids per turn and prompt Disha to cite the passage it
   used; re-run the gold-passage set.
4. **pass^5 on the 22 critical smoke scenarios and one frozen held-out run** (7, 9), with the disagreement list
   adjudicated.
5. **Calibrate the AI judge** (8): human labels on a sample, Cohen's kappa per metric with a disagreement list,
   and only then let judged metrics into a gate. Industry-standard setup until then (agreed follow-up).
6. **Settle the unanswerable-question house style** (4) and align the scorer; add an existence-leak check to the
   grader (10).
7. **Cost and latency** (12): shorter context per turn (recap plus the last few turns), fewer tool rounds in
   application turns.
8. Gold questions and simulated customers in Marathi and Tamil (6).
9. **Attacks as a release check** (15): run `evals/attacks` with `--repeat 5` on every Disha version, add Marathi
   and Tamil attacks, and add the "never say whether an application exists before OTP" line to Disha's prompt.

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
- Mock fallback switched off: on a Sarvam outage the chat says so and offers a callback.
- Monitoring on the signals the evals already produce: guard firings, tool refusals, callbacks, heavy turns and
  language-guard drops per day, with alerts. Every live chat turn is already exported to Langfuse (one trace per session, linked from the portal's conversation page); dashboards and alerts on top of it are not built.
- A canary process for every prompt, model or rule change: paired baseline vs candidate runs on the smoke and
  held-out sets (as done for v8 vs v11), the disagreement list reviewed, then a new agent version with rollback one
  call away (`Versions.rollback`).

**People**

- A staffed escalation path: callbacks routed to licensed advisors within a service level.
- Native-speaker review of Hindi (and each added language) on a sample of real conversations every week, feeding
  the judge's calibration set.
- A pilot first: one product line (term), one language pair (Hindi and Hinglish), assisted mode where a human
  advisor sees each conversation before submission, then widen as the measured failure rates allow.
