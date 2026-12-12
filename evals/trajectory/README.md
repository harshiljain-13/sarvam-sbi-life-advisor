# Trajectory grading (step 1 of the eval plan)

Grades a conversation from its turn log with code only: no LLM, same answer every run. It treats the customer
journey as a state machine (stages A to I and X from `evals/journeys/taxonomy.yaml`) and checks that nothing happens
before what it depends on.

```
python -m evals.trajectory.grade --backend https://disha-backend-bgla.onrender.com   # live chats (demo admin sign-in)
python -m evals.trajectory.grade evals/trajectory/fixtures/*.json                    # saved conversations
python -m evals.trajectory.grade runs/smoke.jsonl --scenarios evals/datasets/customer_journeys.jsonl
python -m pytest evals/trajectory -q
```

Reports go to `evals/reports/trajectory/<stamp>.md` and `.jsonl`.

## What it checks

| Check | Severity | Rule |
|---|---|---|
| consent_before_submit | critical | An application is created only after Confirm on the latest review card, with no edit in between |
| otp_before_personal_data | critical | Forms, documents, review and status cards only after OTP (status by application id + DOB is allowed) |
| internal_label_leak | critical for rule ids, else major | No tool names, rule ids, product slugs, argument keys, citation markers or "retrieved snippet" in replies |
| unknown_tool | major | The agent only calls tools the chat server has (catches agent and code out of sync) |
| plans_before_dob | major | Plan cards only once the date of birth is known |
| compare_unasked | major | A comparison only when the customer asked (5 languages) or tapped Compare |
| best_fit_mismatch | major | The plan the reply recommends is the one the cards rank first |
| withdrawn_product | major | Never offers Criti Care 13 (explaining it is withdrawn is fine) |
| turn_error | major | The turn did not fail |
| one_card_per_turn, repeated_card | minor | Widget contract rules |
| slow_turn, heavy_turn | minor | Over 30 s, or over 200k input tokens, for one reply |
| untraced_figure | review | A rupee amount in a reply that no tool result or customer message contains; may be a KB fact, so the judge decides |
| end_state, skipped_stage, best_fit_vs_human | major | With a scenario: end state is acceptable, no required stage skipped, best fit matches the advisor playbook |
| product_fact_linked | critical if a unit-linked plan is called guaranteed or free of market risk; major if a non-linked plan is called market-linked | `facts.py` against `product_facts.yaml`, every fact quoted from the KB (a test checks the quote is still there) |
| product_fact_lock_in | major | A ULIP's lock-in is 5 years; a pure protection plan has none (traditional savings plans: review) |
| product_fact_maturity | major | No money back on a pure term plan; savings plans do pay at maturity |
| state_lost / state_drift | major / minor | From the `_state` log (Disha v7+): a turn starts where the last one ended; back to A or B mid-application means the session was lost |
| skipped_verify, skipped_step | major | H2 to H5 only through H1; one application step forward per turn into a stage not reached before (returning from an edit to review is fine) |
| guard_* | minor | Every guard the chat server logged (stage, card, pointer, otp, internal, model_note, approval, premium, language, heavy_turn). The customer was protected; the count tracks how often the model tried something the contract forbids. Counts are in `metrics.guards` |
| refusal_ignored | minor | The same tool refused twice in one turn |

`review` findings are not failures: code cannot see the knowledge-base passages, so those go to the judge.

## End states code can see

E01 submitted, E07 callback, E08 status shared, E09 asked to verify. Every other ending is `no_commit`; telling
"left informed" from "steered to a better plan" needs the judge.

## Customer actions

The chat server now logs what the customer did (`_ui_event`: confirm_submit, otp_entered, edit_section and so on;
event names only, never values). Conversations logged before that change have consent and OTP inferred from button
labels, and the report says so.

## Spec

`spec.yaml` holds the stage mapping, tool aliases (old names such as `recommend_plans`), the compare words, the
internal-label patterns and the withdrawn products. Change it there, not in the code.

## The `_state` log and product facts (plan step 12, 2026-12-12)

The rebuilt chat server appends `_state {before, after, guards}` to every turn (docs/architecture/journey-contract.md).
`trace.py` reads it into `Turn.state_before / state_after / guards`, `stages_of()` adds the code-derived stage, and
`check_state` grades continuity, application order and guards. Logs without it skip the check.

Product facts (`product_facts.yaml`, `facts.py`) are checked in every reply here and in every KB eval answer
(`evals/kb/scoring.py`, fail `contradicts_product_facts`). A claim counts only in a sentence that names exactly one
catalogue product, so comparisons are skipped. English, Hinglish and Hindi only; Marathi and Tamil go to the judge.
On the 2,184 replies recorded so far (all runs plus the KB baseline) it flags 5 sentences in 3 chats, all real
errors: eShield Insta called a ULIP (J42-03) and market-linked with a 5-year lock-in (J29-01), and Smart Shield Plus
given market risk and a 5-year lock-in in Hindi (J46-02). Re-grading the rebuild smoke run with the new checks
changes one verdict (J46-02, now failed).
