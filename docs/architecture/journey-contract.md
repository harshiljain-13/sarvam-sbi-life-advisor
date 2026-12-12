# Journey contract

The customer journey as a state machine that code enforces. The full plan, with the diagram and the reasoning, is
the Claude Doc "Disha journey contract and rebuild plan"; this file is the repo copy of the rules and what changed.

Code: `apps/chatbot/src/lib/agent/journey/` (`stage.ts`, `guards.ts`, `labels.ts`), the gate in
`sarvam/tools.ts` (`runTool`), the turn loop in `sarvam/index.ts` and the `_state` entry in `app/api/chat/route.ts`.
Tests: `journey/journey.test.ts` (`npm test` in apps/chatbot).

## How a turn works

1. Before the turn, `route.ts` records `stageBefore = stageOf(session)`, clears the turn's guard log, and marks the
   card on screen inactive (the UI only keeps the last message's cards usable).
2. Every customer message to Disha starts with a `[context]` block: `stage`, `needs`, `missing_facts`,
   `allowed_next`, `latest_card_on_screen {kind, active}`, the draft and consent state. A `[recap]` line is added
   when the turn starts a fresh Sarvam conversation.
3. Every function tool passes `stageGate` first. A refused call returns
   `{refused, reason, stage, allowed_next, shown_to_customer: []}` so the model can recover in the same turn.
4. Every block of Disha's text passes `guardText` before it is streamed.
5. After the turn, a `_state` entry `{before, after, guards}` is appended to the tool log, so the grader, the
   staff portal transcript and Langfuse see the stage moves and every guard that fired.

The model never sets the stage. `stageOf` derives it from the session: greet = A (B once any need is saved),
explore = C, cover = F, verify = H1 (I for a status lookup), collect = H2, documents = H3, review = H4,
submitted = H5 (I afterwards), status = I, a callback booked this turn = X. D (explain) and E (compare) are moves
inside C to G; G (decide) happens in words, so code reports it as C.

## Stages: what changed

| Stage | Enters when | Leaves when | Allowed beyond the always-on tools | What changed in this rebuild |
|---|---|---|---|---|
| A Open | new chat | any need saved | DOB picker, plan cards, cover picker | Greeting, AI disclosure and goal question in one turn; no English pointer lines (language guard). |
| B Discover | a need is saved | plans shown | DOB picker, plan cards, cover picker | `missing_facts` in the context, in discovery order; risk appetite and horizon for savings, child and retirement goals; existing cover saved (`save_needs` gained `risk_appetite`, `horizon_years`, `existing_cover`). Plan cards are refused until the minimum facts are known, unless the customer asks for plans. |
| C Recommend (D, E, G) | plan cards shown | a plan is picked | + `continue_application` | Ranking moved to code (`rankPlans`: age eligibility, risk, horizon, dependants, existing cover). The tool returns `best_fit`, `alternative`, `why_this_order` and a cover guide (10 to 15 times income minus existing cover). Compare only on the customer's ask. |
| F Quote | a plan is picked | the OTP step starts | cover picker, `continue_application`, plan cards on ask | For protection, the cover picker is refused until tobacco use is known. Plan cards mid-quote only when the customer asks for other plans. |
| H1 Verify | apply starts | OTP verified | `continue_application`, cover picker, plan cards on ask | Personal-data cards are held back until the mobile is verified (guard `otp`). |
| H2 Collect | OTP verified | form done | same | The health step has a tobacco question; changing it re-prices and bumps the draft version (consent must be given again). |
| H3 Documents | form done | both documents read | same | A key field missing from an extraction asks for a re-upload; key fields under 0.75 confidence are shown as "please check"; on the third failed upload the customer gets a "Talk to a human" option. |
| H4 Review | documents done | consent confirmed and submitted | + `submit_application` | Editing a section from review returns to review, not to the uploads. Review shows "Not answered" for tobacco when unknown. |
| H5 Submitted | submit returned an application id | next turn | plan cards, cover picker, DOB | `submit_application` refuses without a tobacco answer and without consent on the current draft version. |
| I Status | status intent or after submit | - | plan cards, cover picker, DOB, `continue_application` | Tracker only after OTP. Never predicts a decision (approval guard). |
| X Hand-off | `request_human_callback` this turn | end of turn | always-on tools only | Every other card tool is refused for the rest of the turn ("confirm it in text and stop selling"). A callback on an unanswered product question is raised only after the customer says yes. |

## Guards enforced in code

| Guard | Where | What it does | Logged as |
|---|---|---|---|
| Stage gate | `stageGate` in `runTool` | Refuses tools outside the stage's policy with a reason and the allowed moves | `stage` |
| One card per turn, no repeats | `gate()` in `tools.ts` | A second card in a turn is refused; display cards (plans, compare) are not re-shown unless the customer asks again or taps; input cards can be re-shown when inactive | `card` |
| Inactive card | turn loop | If Disha points at a card ("the card above") and no card was shown this turn and the last card is inactive, the card is shown again | `pointer` |
| OTP before personal data | `flow()` and `deterministic()` | Form, document and review cards are held back until the mobile is verified | `otp` |
| Consent | `submit_application` | Refused unless consent is confirmed for the current draft version and tobacco is answered | tool result |
| Internal labels | `guardText` | Removes tool, card, stage and rule ids and context keys (the same list as `evals/trajectory/spec.yaml` `internal_label_patterns`, checked by a test) | `internal` |
| Model notes | `guardText` | Drops sentences that talk about "the user" or the instructions | `model_note` |
| Approval promises | `guardText` | Drops "will be approved" in 5 languages and adds a neutral line about the underwriter | `approval` |
| Premium figures | `guardText` | Drops a premium sentence whose amount is not within 2% of a number a tool or the customer produced, and adds a calculator line | `premium` |
| Language | `guardText` | In hi, mr and ta chats, drops a sentence of four or more English words with no letter of the customer's script | `language` |
| Heavy turn | turn loop | A turn over 200k input tokens ends that Sarvam conversation; the next turn starts fresh with a `[recap]` | `_usage` |

## Correct endings that are not a submission

E07 human callback (asked for, or a question the knowledge base cannot answer, after the customer says yes);
E03 / E02 "not now" with a one-line recap; E05 not eligible, with an eligible alternative; E06 existing
policyholder answered from the knowledge base; E10 out of scope, one line; E12 abuse, one line and stop; distress:
gentle, no selling, Tele-MANAS 14416 if self-harm is mentioned; E08 / E09 status answered from the tracker only;
E11 existing cover already enough, said honestly.

## Other agents

- doc-extractor prompt v3 (`agents/prompts/doc_extractor.md`): each value only from the line whose label names it
  (gross total income is not gross salary; a statement period is never taken from transaction dates); a key field
  is returned only when every character is readable; confidence anchors. Tuning used only the `tune` part of
  `evals/extraction/splits.json` (76 cases); the 36 `holdout` cases were scored once per version.
- uw-assistant (`agents/prompts/uw_assistant.md`, `backend/app/services/assist.py`): writes a case summary and a
  draft note in the customer's language plus an English copy. Code keeps only bullets whose source
  (`rule:`, `field:`, `document:`) exists in the case and whose figures appear in it, drops any bullet that
  recommends a decision, and replaces a note that contradicts the underwriter's action, names a rule id or is in
  the wrong script with the fixed template. Drops and fallbacks are written to the audit log. It never decides.
