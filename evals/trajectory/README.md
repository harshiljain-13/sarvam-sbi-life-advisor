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
