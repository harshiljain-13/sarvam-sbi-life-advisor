# Underwriting engine evaluation (step 2 of the eval plan)

The engine is plain code, so this eval is exact. Expected outcomes come from the written guideline
(`guideline.md`, coded in `cases.py:expected()`), not from the engine.

```
python -m evals.underwriting.cases       # regenerate evals/datasets/underwriting/cases.jsonl (146 cases)
python -m evals.underwriting.evaluate    # score default_rules.yaml; --rules file.yaml for a draft rule set
python -m pytest evals/underwriting -q
```

## The cases

| Family | Cases | What it tests |
|---|---|---|
| clean | 16 | Healthy applicants across products, ages and all 5 languages: approve, nothing fires |
| entry_age | 32 | Every product's entry age: one below, on the edge, one above |
| cover_multiple | 17 | Each age band's income multiple: just under, exactly at, Rs 1,000 over, 1x over; age 34/35 and 44/45 edges |
| non_medical_limit, premium_ratio | 7 | Rs 1 crore and 30% limits, including a hair over |
| medical | 28 | Each condition in each language, plus wording traps ("heartburn", "BP normal hai", "no diabetes") |
| bmi | 7 | 15.9, 16.0, 31.9, 32.0, 35.0, 35.1 |
| occupation | 15 | Hazardous jobs in English, Hindi, Marathi, Tamil, Hinglish, plus false friends ("navy blue", "pilot project") |
| documents | 8 | Name mismatch, no income proof, confidence 0.70 / 0.74 / 0.75 / 0.76, document income beats typed income |
| missing_data | 4 | Missing date of birth, height, weight, income |
| rule_change | 8 | 26x, 28x, 30x, 31x for under-35s: the live-change demo (25x to 30x) |
| combined | 4 | Several rules at once; the worst outcome wins |

Append new cases at the end of `build()` so existing ids never change.

## What it reports

Confusion matrix, unsafe approvals (gate: 0), too-lenient decisions (decline expected, refer given), over-referral,
referral recall, macro-F1, whether the rules that fired are the ones the guideline names, and the live-change test:
raise UW-FIN-01A from 25x to 30x and check that exactly the cases between 25x and 30x move from refer to approve and
nothing else moves. Every report records the rules file hash and the dataset hash.

## Mutation tests

`test_underwriting.py` breaks the rule set on purpose (a decline rule switched off, `>` written as `>=`, a limit
typed with a missing zero, an age band off by one) and checks that the eval notices each time. The off-by-one
mutation was not caught at first; case U146 was added for it.

## First run (2026-12-11)

10 unsafe approvals out of 88 cases that need a human, all listed in `KNOWN_UNSAFE` in the test file:
rounding before the threshold check (12.001x and 30.04% pass), Tamil "diabetes" and non-English occupation words
not recognised, and no rule for missing date of birth, height or weight. 4 over-referrals from word matching
("BP normal hai", "no diabetes", "navy blue", "pilot project"). The live-change test passes. Full report:
`evals/reports/underwriting/`.
