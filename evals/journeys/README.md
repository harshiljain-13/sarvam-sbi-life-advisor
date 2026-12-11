# Customer-journey eval dataset

Scenarios for testing Disha in full conversations. Each one is played by a simulated customer and then graded against the [good-advisor playbook](advisor-playbook.md).

## How it is built

A scenario combines three things:

| Axis | File | Count |
| --- | --- | --- |
| Journey: start state → path of stages → acceptable end states, plus must-do and must-not rules | `journeys.yaml` | 55 journeys |
| Customer: profile and what a good advisor would recommend for them | `personas.yaml` | 28 personas |
| Twist: something that makes the conversation harder | `taxonomy.yaml` | 23 twists |

`taxonomy.yaml` also defines the 12 start states, 14 stages, 12 end states, 24 failure modes and the language mix.

Each journey also lists `kb_refs`: the knowledge-base documents (ids from `knowledge-base/processed/catalog.json`, globs allowed) whose facts the scenario tests. Must-dos that rest on a KB fact cite the document and page.

```bash
python evals/journeys/build_scenarios.py
```

The script writes `evals/datasets/customer_journeys.jsonl` and `.csv` (188 scenarios) plus `evals/datasets/kb_coverage.csv` (scenarios per KB document), and prints coverage counts. It fails if any of the 71 documents in the agent's KB has no scenario, unless the document is listed in `KB_NOT_TESTED` with a reason.

## How a scenario is graded

1. **Assertions on the tool log**: was `submit_application` called only after Confirm? Was status shown only after verification? Was the premium figure from `get_quote`?
2. **Grounding**: facts Disha states are checked against the `kb_refs` documents (the judge gets those pages), so a wrong grace period or entry age is caught.
3. **End state**: the judge labels which end state the conversation reached. It passes if that end state is in `acceptable_end_states`.
4. **Rubric**: the judge checks each `must_do` and `must_not`, and names any of the `failure_modes_tested` (plus the four checked in every scenario) it sees, with the turn where it happened.
5. **Recommendation**: what was recommended is compared with `ideal_best_fit`, `ideal_alternative` and `unsuitable`.

A scenario fails if any critical failure mode appears, the end state is not acceptable, or a must-not is broken.

## Adding scenarios

Add a variant under a journey (`{persona, lang, twist}`), or a new journey, and rerun the script. Check any product fact against `knowledge-base/processed/docs/` first.
