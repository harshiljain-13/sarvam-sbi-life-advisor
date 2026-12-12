# Widget contract: how Disha decides what the customer sees

Every card in the chat (quick replies, date picker, plan cards, comparison table, cover picker, and the secure
application steps) appears because of exactly one function-tool call. Nothing else renders a card.

```
customer turn ──► chat server ──► disha-advisor (Sarvam)          free text, quick replies, starters
                      │                │ calls a card tool, e.g. show_comparison(["smart-shield-plus","eshield-insta"])
                      │                ▼
                      │          tools.ts executor: gates ──► card builder (cards.ts) ──► { widget } streamed to the app
                      │                │ result {shown_to_customer, ...} or {refused, reason} back to the model
                      │
                      ├─ card tap (Compare / Choose) ──► the same executor, run directly; Disha is told what is on screen
                      └─ secure step (OTP, form, uploads, cover submit, review) ──► deterministic flow, no model
```

## Card tools (agents/definitions.py, executed in apps/chatbot/src/lib/agent/sarvam/tools.ts)

| Tool | Card | When | Gate in code |
|---|---|---|---|
| `show_quick_replies(options, multi_select)` | chips | a question with 2 to 5 fixed answers | 2-5 options |
| `ask_date_of_birth()` | dob | the customer's own DOB is needed | refused if DOB already saved |
| `show_plan_cards(goal)` | plans | goal and DOB known, or customer asks for options | needs DOB |
| `show_comparison(product_ids)` | compare | customer asks to compare / how plans differ / says yes to an offer to compare | refused unless the customer's own turn asks (5 languages) or it is a Compare tap |
| `show_cover_picker(product_id)` | cover | customer picks a plan | refused if that plan's application is already under way |
| `continue_application()` | otp / form / upload / review | customer wants to carry on | state machine picks the step |
| `submit_application()` | tracker | after Confirm on the review card | consent token for the exact draft version |
| `check_application_status()` | otp / tracker | customer asks about a submitted application | a tracker with a lower-cover offer carries Accept / Keep-my-cover buttons; the tap runs server-side (`answer_cover_offer`), never through the model |

Rules for every card tool:

- **The model passes ids, the server builds the card.** Premiums, limits and comparison rows come from the
  product catalogue and the saved needs (`lib/agent/cards.ts`), so a card cannot disagree with the real numbers.
- **One card per turn.** A second card call in the same turn is refused.
- **No repeats.** The card that is already the latest on screen (same kind, same plans) is refused unless the
  customer tapped for it. The context sent with every turn includes `latest_card_on_screen`.
- **Refusals are normal.** A refused call returns `{ "refused": true, "reason": ... }` and the model answers in text.
- **Taps go through the same code.** Compare and Choose taps call `show_comparison` / `show_cover_picker`
  directly (instant, no model needed for the card), then Disha gets a `[ui_event]` line and adds a sentence.
- **Flow steps never add suggestion chips** in live mode; only Disha decides on quick replies.
- **No narration.** Text the model writes before a tool call is dropped; only the final answer is shown.

Every tool call, refusal included, is in the turn log (`tool_calls`) that the staff portal's Conversations page
and the evals read.
