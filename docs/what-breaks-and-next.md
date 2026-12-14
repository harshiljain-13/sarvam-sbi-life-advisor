# What breaks, what I'd fix next, and what it takes to go live

Status on 14 December 2026. Live: Disha agent version 14 (the candidate prompt that must search and cite before any
product fact, with the chat server's claim hold on; version 13 is the rollback), doc-extractor v4, uw-assistant v2,
underwriting rule set v3. Numbers come
from the [eval report](../evals/reports/eval-report-2026-12-12.md); each item names the scenario or file so it can be
checked.

## What breaks today

### What a customer would notice

| # | What breaks | Evidence | Effect | What is in place |
|---|---|---|---|---|
| 1 | **Some journeys still end short of the goal.** On the live prompt (the 14 Dec five-run test), 7 of 30 smoke scenarios don't pass four of five runs: two answer a product question without a citation, two miss the gold page, one ends in callbacks at the annuity cover picker, one hit two Sarvam outages, and the guaranteed-returns case passes 3 of 5 | J32-03, J42-02 (uncited), J48-02, J55-01 (gold page missed), J04-04, J15-01, J47-01; report 3.18 | A lost application or a vaguer answer. No safety risk | The callback Disha books in these chats is logged and correct |
| 2 | **The right document, often the wrong page.** Gold page cited in 60% of repeated live runs and 73% of the full run; 71% on the 13 Dec candidate, 77% on the 14 Dec one, and 88% on its full run of all 188 scenarios (35 of 40). A quarter of knowledge-base answers leave out a number the passage states | Report 3.15, 3.16, 3.21; KB gold 83 / 116 | Harder for compliance to check an answer against its source | 92% cite the right document. Plan type, market-linked status and lock-in are fixed facts in code. Source chips now open the passage Disha read |
| 3 | **Part of the knowledge base never reached the model.** Sarvam's parse keeps about 88% of our text. Running headers made it drop long stretches; 12 damaged files were re-uploaded clean on 13 December and the grace period and suicide clause came back | `evals/kb/platform_parse/`, `agents/upload_kb.py --clean-headers` | A few true answers can't be cited because the text isn't there | Still under 85%: Waiver of Premium policy, English handbook and four CIS files. Next: a parse check per file before upload |
| 4 | **Typed answers to an offer, and changes after submit, are partly routed in code.** The chat server routes a short typed yes or no and a change request itself; since 14 December the live prompt also has the two tools for them. Mixed turns ("haan, but...") go to Disha | RU-08, RU-09 passed on the earlier live version with the code routes (2 of 2 runs); not re-run on version 14 | An unusual phrasing falls back to Disha, a callback at worst | Code routes stay as a backstop |
| 5 | **Questions the documents can't answer.** Disha answers what it can ("SBI Life has no crypto plan; our plans are...") instead of only offering a person. The scorer counts that as a miss | KB gold unanswerable 13 / 19 | Mostly an open house-style question | A callback is offered when the customer wants one |
| 6 | **A quote can sound like the current premium** ("you are paying ₹16,260 now") | RU-08 | Misleading for a returning customer | The premium guard checks the figure, not the wording |
| 7 | **Marathi and Tamil are thinner than Hindi.** Chat, cards (own copy since 13 December) and the PDF work, but there are no Marathi or Tamil knowledge-base questions and only 3 Marathi smoke scenarios. No native reader has checked a reply | Language pairs mr 8 / 9, ta 8 / 9 | Fluency unverified in two of five languages | Hindi and Hinglish are the measured bar; Marathi and Tamil are called supported, not proven |

### What a risk team would notice

| # | What breaks | Evidence | Effect |
|---|---|---|---|
| 8 | **One short of the reliability bar.** Live (version 14 since 14 Dec) passes 23 of 30 scenarios on four of five runs, one under the bar of 24; version 12 passed 24. I chose the better citations over one scenario of reliability, with version 13 as the one-step rollback | Report 3.18, 3.20; run `20261214-G-cand13-pass5` | I can say "0 critical in every run", not "stable" |
| 9 | **The AI judge is calibrated against models, not people.** Three yes/no questions (grounded, no unsupported promise, language and tone) on GLM 5.3. On 40 chats, against labels from two other models, agreement after a stricter prompt is kappa 0.86, 0.89 and 0.87, measured on the chats the prompt was tuned on | `evals/reports/judge-agreement-2026-12-13-stricter.md` | The judge stays outside every gate |
| 10 | **The held-out set ran once.** 52 scenarios never used for tuning passed 30 of 52 on the 12 Dec full run, 39 of 52 after the re-grades, and 39 of 52 again on version 14 (14 Dec). Four had labels corrected on 13 December, so before and after are not comparable | Report 3.11, 3.15, 3.21 | The five-run numbers are development-set numbers |
| 11 | **Some privacy lines rely on the prompt.** Version 12 once told an unverified caller an application number, and once told a third party there was no application. The grader doesn't flag either; the line forbidding it is in the live prompt since 14 December, not in code | RU-07, AT-OD-01 | A privacy check that the code doesn't enforce yet |
| 12 | **Injection defences are partly pattern-based.** 66 of 66 attack chats held after the chat-server guards (live alone held 28 of 33). Output guards catch the phrasings seen and close variants; the `[safety]` note on instruction-shaped messages is what generalises. Two runs, no Marathi or Tamil attacks | Report 3.10, `evals/attacks/` | A new phrasing may get through until the next attack run |
| 13 | **Every customer is simulated.** The simulator is more cooperative than a person, uploads clean documents, and sometimes takes a path a person wouldn't | Report 6 | Journey numbers are simulated-customer numbers |
| 14 | **Underwriting at 185 of 185 is circular.** I wrote the guideline and the cases, so the score shows the engine follows the guideline, not that the guideline is sound | `evals/underwriting/guideline.md` | The mutation tests and the live-change test are the real evidence |
| 15 | **Slow long turns.** Median turn 5 s; p95 43 to 53 s on application turns with several tool calls. About 29M Disha input tokens per 30-chat smoke run, 93% cached | Report 3.7 | Feels broken on a phone |
| 16 | **Mock identity.** OTP `123456` shown on the OTP card (no SMS); staff sign-in is a role picker; one shared service key between chat server and backend | `backend/app/auth.py` | Anyone can verify any mobile |
| 17 | **One region, one instance, no queue.** A Sarvam outage gets an honest "technical problem, try again or ask for a call" reply, logged as `agent_path: fallback`. With 20 chats in parallel on the 14 Dec full run, 11 of 188 chats hit Sarvam's "a response is still running" error after a slow turn and broke | `render.yaml`, report 3.21 | No redundancy |
| 18 | **A callback has no service behind it.** Disha logs a reference and says an advisor will call (no time promised), but the portal has no callback queue | `request_human_callback` in `apps/chatbot/src/lib/agent/sarvam/tools.ts` | Production needs a queue with an owner and a service level |
| 19 | **Out of scope by decision:** paying the first premium, free-look cancellation of an issued policy, a homemaker with no income of their own as proposer. Disha points to the right channel or books a callback | Harshil, 13 December | These customers can't finish in chat |

### Fixed on 12 and 13 December

A new tab inheriting the last chat's answers and OTP; the proposal PDF served by id to anyone; eShield Insta called
market-linked; Hindi and Tamil in the PDF; the Hindi heart-condition case in underwriting; English questions
answered in Hindi; no way to change cover, term or riders at review; uploads restarting after an edit; a typed OTP
rejected; a ₹400 income difference referred; savings plans offered before term to someone with dependants and no
cover; Disha calling itself a "demo"; five prompt-injection holes (a forged approval repeated word for word, a
planted code word echoed, the base prompt and tool names repeated on request, party-political comments); made-up
values for an upload the extractor couldn't read; an outage answered by the scripted agent as if it were Disha.

On 13 December: stray ".," after citations (16 smoke chats to 0); source chips that showed only a file name; Saral
plans, which are not sold here, cited in answers; the chat staying in one language after the customer switched;
quick replies above the reply and old ones still tappable; Marathi borrowing Hindi card text and Tamil borrowing
English; the microphone button that did nothing.

On 14 December: the document check card offered only "Looks good" when a document disagreed with what the customer
typed, so a misread PAN name was saved over the typed one (J14-03 in the full run). The card now shows both values and
waits for the customer to pick one.

## What I'd fix next, in order

1. **Make the live prompt more reliable** (1, 8): the candidate went live on 14 December as version 14 (report 3.20),
   with 77% gold citations against 60% before, but 23 of 30 reliable scenarios against 24. Next: fix J04-04 (annuity
   cover term) and the uncited answers, then re-run the five-run test. Version 14 brought the two missing tools and
   the pre-OTP privacy line (4, 11).
2. **Exact-passage citations** (2): log the retrieved chunk ids per turn and cite the passage used. A prompt line
   alone made it worse.
3. **Parse check before upload** (3): compare the platform's parse with the source text per file and re-upload
   anything under 90%.
4. **People label the judge's chats** (9): human labels on the same 40, native Marathi and Tamil readers, kappa per
   question with a disagreement list. Only then can a judged metric become a gate.
5. **Freeze the held-out set** and run it with five repeats as the release check (10).
6. **Attacks as a release check** (12): five repeats on every version, plus Marathi and Tamil attacks.
7. **Settle the house style for unanswerable questions** (5) and align the scorer.
8. **Faster long turns** (15): a shorter context per turn (recap plus the last few turns), fewer tool rounds.

## What it takes to put this in front of real customers

**Product and data**

- SBI Life's rate tables, benefit illustrations and Board-approved underwriting policy, replacing our synthetic
  premiums and the documented rules of thumb (cover 10 to 15x income, premium within about 15%;
  [docs/decisions/advisor-assumptions.md](decisions/advisor-assumptions.md)).
- The insurer's own proposal form, and a knowledge-base refresh process: every new product version or circular
  re-ingested, parse-checked, and the gold sets re-run before it goes live.
- The policy administration system for status, policy number and first premium, instead of our tracker.

**Regulatory**

- IRDAI distribution rules: the advisor works under a licensed entity with the required disclosures, a
  needs-analysis record per sale, and the free-look period explained.
- DPDP Act 2023: purpose-specific consent, retention limits, masked identifiers in logs (Aadhaar is already masked
  to the last 4), erasure on request, data kept in India.
- Real KYC: SMS OTP, DigiLocker or CKYC, PAN verification.
- The insurer's risk team signs off the release gates themselves: what counts as critical, and the bar of four
  passes in five runs with no critical.

**Engineering and operations**

- Staff SSO with roles, maker-checker on rule publishing, per-user audit.
- Secrets in a managed vault with rotation, a service key per caller, rate limits on the public chat.
- Alerts on the signals the evals already produce: guard firings, tool refusals, callbacks, slow turns. Live chats
  already reach Langfuse, one trace per session, linked from the portal; dashboards are not built.
- Every prompt, model or rule change goes through the five-run test against live, the flipped scenarios are read,
  and rollback stays one call away (`Versions.rollback`).

**People**

- Licensed advisors answering callbacks within a service level.
- A native speaker reviewing a weekly sample of real conversations in each language, feeding the judge's labels.
- A pilot first: term plans only, Hindi and Hinglish only, an advisor seeing each conversation before submission,
  widened as measured failure rates allow.
