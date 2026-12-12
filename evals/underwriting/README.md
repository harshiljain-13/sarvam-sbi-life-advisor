# Underwriting engine evaluation (step 2 of the eval plan)

The engine is plain code, so this eval is exact. Expected outcomes come from the written guideline
(`guideline.md`, coded in `cases.py:expected()`), not from the engine.

```
python -m evals.underwriting.cases       # regenerate evals/datasets/underwriting/cases.jsonl (173 cases)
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
| medical | 28 | Each condition ticked in each language, plus typed wording ("heartburn", "BP normal hai", "no diabetes") |
| medical_typed | 15 | Diabetes, BP and heart typed under "Other" in each language instead of ticked |
| bmi | 7 | 15.9, 16.0, 31.9, 32.0, 35.0, 35.1 |
| occupation | 15 | Hazardous jobs in English, Hindi, Marathi, Tamil, Hinglish, plus false friends ("navy blue", "pilot project") |
| documents | 8 | Name mismatch, no income proof, confidence 0.70 / 0.74 / 0.75 / 0.76, document income beats typed income |
| missing_data | 4 | Missing date of birth, height, weight, income |
| rule_change | 8 | 26x, 28x, 30x, 31x for under-35s: the live-change demo (25x to 30x) |
| combined | 4 | Several rules at once; the worst outcome wins |
| fresh_wording | 12 | Written after the word-list fixes to test whether they generalise: typos, slang, paramilitary jobs |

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

## Results

Applications mirror the real form: ticked options are stored as their labels, and only "Other" leads to typed text.

**Before the fixes** (first run, 146 cases, `evals/reports/underwriting/20261211-2145.md`): 10 unsafe approvals out
of 88 cases that need a human. Causes: values rounded before the threshold check (12.001x and 30.04% passed), Tamil
"diabetes" and non-English occupation words not recognised, and no rule for a missing date of birth, height or weight.
4 over-referrals from word matching ("BP normal hai", "no diabetes", "navy blue", "pilot project").

**Fixes** (engine and `default_rules.yaml`): thresholds compare exact values (display stays 1 decimal); condition and
occupation words in all five languages; denials ("BP normal hai", "sugar nahi hai") are not disclosures; false
friends ("navy blue", "pilot project") excluded; three new rules: UW-MISS-01 (missing date of birth, income, height
or weight), UW-MED-03 (a typed condition no rule recognises) and UW-OCC-02 (a typed occupation not on the hazardous
list). The last two mean the engine never approves on free text it cannot read.

**After the fixes** (173 cases): 0 unsafe approvals, 100% referral recall, 0 over-referrals, live-change test passes.
One outcome was still too lenient: "दिल की बीमारी" (heart disease typed in Hindi) was referred to a person instead of
declined. Fixed 2026-12-12 (Harshil's go): Hindi/Hinglish heart phrases ("दिल की/का/के", "dil ki/ka", "हार्ट", stent,
angioplasty) now count as a heart condition; 185/185 outcomes right. The 12 fresh cases were written after the word-list fixes, to check whether those fixes generalise. They did not:
word lists missed 6 of the 12 (typos such as "diabities", slang, "CRPF jawan"), all as unsafe approvals. No words
were added for them. Instead the two free-text rules (UW-MED-03, UW-OCC-02) were added, so text the engine cannot
read goes to a person. All 6 are now referred, with a "typed in" reason rather than the specific one.

**Document recency** (2026-12-12, 185 cases, `evals/reports/underwriting/20261212-0918.md`): new clause G-DOC-3 and
rule UW-DOC-03 refer an out-of-date income proof (slip or statement more than 3 calendar months old, or a Form 16 / ITR
behind the latest assessment year). 12 new cases test the edges (exactly 3 months is current, 4 is not; AY 2025-26 is
behind from 15 June 2026). All 12 pass; overall still 0 unsafe approvals and the same one too-lenient case. The
document's own printed date reaches the engine as `documentPeriod` or `assessmentYear` on the income document.
