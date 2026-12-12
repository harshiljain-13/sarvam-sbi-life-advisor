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
| `check_application_status()` | otp / tracker | customer asks about a submitted application | |
| `respond_to_offer(accept, application_id?)` | tracker | customer says yes or no in words to an underwriter's lower-cover offer (`open_offer` in context) | verified mobile; an open offer on their own application (backend checks); the customer's own words this turn must say yes (or no) in one of 5 languages, else refused. Accept/Decline taps on the **offer** card skip the model and go to the same server step |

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

The **offer** card itself (a lower cover the underwriter can approve) is shown by `check_application_status` when
an offer is open, or arrives with the underwriter's message in the chat. Its numbers are the backend's offer; the
backend never sends the rule id or the income multiple to the chat. Accepting only records the answer: the
underwriter then approves with `apply_offer`, which is refused unless the customer accepted.

Every tool call, refusal included, is in the turn log (`tool_calls`) that the staff portal's Conversations page
and the evals read.
