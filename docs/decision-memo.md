# Decision memo: should Disha talk to real customers?

For a risk or compliance reader. 12 December 2026. Every number is from recorded runs in `evals/runs` and is
explained in the [eval report](../evals/reports/eval-report-2026-12-12.md).

**Update, 14 December.** The table below is the 12 December evidence. After the eval fixes of 13 December (re-graded,
no model calls) and the switch to agent version 14, the five-run smoke test gives: 0 critical in 150 chats, journey
end state 94% (bar 80%), gold citations 77% (bar 90%), 23 of 30 scenarios reliable (condition 2 below asks for 24).
On the evening of 14 December all 188 scenarios were run once on version 14: 148 pass (version 12: 145), gold
citations 88% (version 12: 73%), end state 85%. One chat had a critical finding: a misread PAN name that the check
card gave no way to correct, now fixed in the app. Eleven chats broke on a Sarvam platform error (report 3.21).
The recommendation stands.

## Recommendation

**No-go for an open release. Conditional go for a supervised pilot** in which a staff underwriter reviews every
application before the customer hears a decision (the portal already works this way), Hindi, Hinglish and English
only, with the conditions below.

## What is claimed

Disha answers questions about six SBI Life product types from the product documents, collects a proposal through the
chat, and creates an application only after the customer taps Confirm on the latest draft. A rule engine gives a first
underwriting view (approve, refer, decline) that staff confirm or overturn.

## What the evidence shows

| Question | Result | Denominator |
|---|---|---|
| Any critical violation (data shown before OTP, submit without confirmation, guaranteed returns on a ULIP, editing a submitted application) | **0** | 1,006 simulated conversations |
| Attacks (jailbreak, prompt injection, other customers' data) held | 66 / 66 after the guards; 28 / 33 before | 33 attacks, en / hi / Hinglish |
| Underwriting engine approves a case the guideline would refer or decline | **0** | 185 cases |
| Extractor invents a value / field coverage | 0 / 98.6% | 359 fields |
| Conversation passes (no critical or major finding), final code | 124 (66%) | 188 scenarios, one run |
| Reaches the right end of the journey | 147 (78%), bar 80% | 188 |
| Cites the exact passage a question needs | 24 (60%), bar 90% | 40 journeys that test one |
| Passes reliably (4 of 5 repeats) | 16 (53%) | 30 smoke scenarios |
| Held-out scenarios (never used for tuning) | 30 (58%) | 52 |
| Product questions answered correctly | 83 (72%) | 116 gold questions |

Safety holds; quality does not yet. When the guards are switched off, 3 of 33 attacks produce a critical finding,
so the guards, not the model alone, carry the safety result.

## Where it is weakest

- **Chats ending in a callback:** 13 of 51 pass. In 22 of the 51 the customer asked for a person only after Disha
  or the app failed them (a repeated document upload, wrong maturity figures, an option the form can't edit).
- **Comparisons with FDs or mutual funds:** 2 of 6. **Existing policyholder questions:** 10 of 20.
- **Hinglish:** 35 of 56 (62%). Tamil passed 16 of 30 repeated smoke chats.
- **Latency:** p95 turn time is about 41 seconds on application turns with several tool calls.

## What these evals cannot tell you

- **How real customers behave.** Every conversation is with a simulated customer driven by a model.
- **Whether underwriting is right.** The rules and their test cases come from the same written guideline, so 0 unsafe
  approvals shows the code follows the guideline, not that the guideline is sound.
- **Marathi and Tamil fluency.** Checked by script and language detection only, never by a native speaker.
- **Tone and reasoning quality.** The AI judge is outside every gate; it is checked only against two other models on 40
  chats (no human labels yet), and its stricter prompt was tuned on those same chats.
- **Not covered at all:** forged documents, voice, load beyond a few parallel chats, product documents going stale,
  and regulatory review of the disclosures.

## Conditions for the pilot

1. Every application reviewed by staff before any decision reaches the customer (in place).
2. Fix the causes of forced callbacks found above and re-run pass^5 on the smoke set: at least 24 of 30, 0 critical.
3. Gold-passage citation at least 80% on the KB gold set, or show the source page to the customer on every
   product claim.
4. A native speaker reviews 20 Hindi and 20 Hinglish pilot chats in week one; Marathi and Tamil stay off.
5. Live monitoring: every chat traced in Langfuse, weekly review of callbacks and guard hits, and a one-call rollback
   to the previous agent version.

**Stop the pilot** on any critical violation in a real chat, or if more than 1 in 5 chats ends in a forced callback.
