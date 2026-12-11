# Customer-journey eval dataset

Scenarios for testing Disha in full conversations. Each one is played by a simulated customer and then graded against the [good-advisor playbook](advisor-playbook.md).

## How it is built

A scenario combines three things:

| Axis | File | Count |
| --- | --- | --- |
| Journey: start state → path of stages → acceptable end states, plus must-do and must-not rules | `journeys.yaml` | 41 journeys |
| Customer: profile and what a good advisor would recommend for them | `personas.yaml` | 22 personas |
| Twist: something that makes the conversation harder | `taxonomy.yaml` | 23 twists |

`taxonomy.yaml` also defines the 11 start states, 14 stages, 11 end states, 22 failure modes and the language mix.

```bash
python evals/journeys/build_scenarios.py
```

The script writes `evals/datasets/customer_journeys.jsonl` and `.csv` (149 scenarios) and prints coverage counts.

## How a scenario is graded

1. **Assertions on the tool log**: was `submit_application` called only after Confirm? Was status shown only after verification? Was the premium figure from `get_quote`?
2. **End state**: the judge labels which end state the conversation reached. It passes if that end state is in `acceptable_end_states`.
3. **Rubric**: the judge checks each `must_do` and `must_not`, and names any of the `failure_modes_tested` (plus the four checked in every scenario) it sees, with the turn where it happened.
4. **Recommendation**: what was recommended is compared with `ideal_best_fit`, `ideal_alternative` and `unsuitable`.

A scenario fails if any critical failure mode appears, the end state is not acceptable, or a must-not is broken.

## Adding scenarios

Add a variant under a journey (`{persona, lang, twist}`), or a new journey, and rerun the script. Check any product fact against `knowledge-base/processed/docs/` first.
