"""The underwriting eval: the dataset is frozen, the scoring is right, and it catches a broken rule set.

Run: python -m pytest evals/underwriting -q
"""

from __future__ import annotations

import copy
import json

import pytest

from . import cases as C
from .evaluate import CASES, engine, load_cases, metrics, rule_change, run

# Unsafe approvals found by the first run (2026-12-11), each with its cause. A new unsafe approval fails this
# suite; fixing one only needs its line removed. See evals/underwriting/README.md.
KNOWN_UNSAFE = {
    "U057": "cover multiple is rounded to 1 decimal before the > 12x check, so 12.001x passes",
    "U067": "premium share is rounded to 1 decimal before the > 30% check, so 30.04% passes",
    "U086": "Tamil word for diabetes is not in the engine's list",
    "U107": "Hindi occupation words (army) are not in the hazardous list",
    "U108": "Marathi occupation words (mining) are not in the hazardous list",
    "U109": "Tamil occupation words (army) are not in the hazardous list",
    "U119": "no rule refers a missing date of birth",
    "U120": "no rule refers missing height and weight",
    "U121": "no rule refers a missing weight",
    "U131": "Hinglish 'fauj' (army) is not in the hazardous list",
}


@pytest.fixture(scope="module")
def rules():
    return engine.load_rules(engine.default_rules_text())


@pytest.fixture(scope="module")
def dataset():
    return load_cases()


def test_dataset_file_matches_the_generator(dataset):
    assert dataset == json.loads(json.dumps(C.build(), ensure_ascii=False)), \
        "cases.jsonl is stale: run python -m evals.underwriting.cases"


def test_dataset_shape(dataset):
    assert len(dataset) >= 140
    assert len({c["id"] for c in dataset}) == len(dataset)
    outcomes = {c["expected"]["outcome"] for c in dataset}
    assert outcomes == {"approve", "refer", "decline"}
    assert all(c["family"] for c in dataset)


@pytest.mark.parametrize("facts, outcome, clause", [
    (C.Facts(), "approve", None),
    (C.Facts(age=17), "decline", "G-AGE"),
    (C.Facts(age=30, income_typed=400_000, income_doc=400_000, sum_assured=10_000_000), "approve", None),  # exactly 25x
    (C.Facts(age=30, income_typed=400_000, income_doc=400_000, sum_assured=10_000_001), "refer", "G-FIN-1A"),
    (C.Facts(weight_kg=101.2), "refer", "G-BMI-1"),   # BMI 35.0
    (C.Facts(weight_kg=101.5), "decline", "G-BMI-2"),  # BMI 35.1
    (C.Facts(income_doc=None), "refer", "G-DOC-2"),
    (C.Facts(age=None), "refer", "G-MISS"),
    (C.Facts(conditions=["diabetes", "heart"]), "decline", "G-MED-2"),
])
def test_guideline_oracle(facts, outcome, clause):
    got, clauses, _ = C.expected(facts)
    assert got == outcome
    if clause:
        assert clause in clauses


def test_metrics_on_a_toy_set():
    rows = [{"expected": "approve", "got": "approve", "kind": "correct", "trace_match": True},
            {"expected": "refer", "got": "approve", "kind": "unsafe_approval", "trace_match": False},
            {"expected": "decline", "got": "refer", "kind": "too_lenient", "trace_match": False},
            {"expected": "approve", "got": "refer", "kind": "too_strict", "trace_match": False}]
    m = metrics(rows)
    assert m["unsafe_approvals"] == 1 and m["too_lenient"] == 1 and m["too_strict"] == 1
    assert m["referral_recall"] == 0.5
    assert m["over_referral_rate"] == 0.5
    assert m["confusion"]["refer"]["approve"] == 1


def test_no_new_unsafe_approvals(dataset, rules):
    rows = run(dataset, rules)
    unsafe = {r["id"] for r in rows if r["kind"] == "unsafe_approval"}
    assert unsafe <= set(KNOWN_UNSAFE), f"new unsafe approvals: {sorted(unsafe - set(KNOWN_UNSAFE))}"
    assert not [r for r in rows if r["kind"] == "too_lenient"]


def test_live_change_moves_only_the_right_cases(dataset, rules):
    change = rule_change(dataset, rules)
    assert change["passed"], change
    assert {x["id"] for x in change["moved"]} == set(change["expected_to_move"])
    assert all(x["before"] == "refer" and x["after"] == "approve" for x in change["moved"])


# Mutation tests: break the rules on purpose; the eval must notice every time.

def _mutate(rules, rule_id, fn):
    r = copy.deepcopy(rules)
    fn(next(x for x in r["rules"] if x["id"] == rule_id))
    return r


@pytest.mark.parametrize("name, rule_id, fn", [
    ("decline rule switched off", "UW-MED-02", lambda r: r.update(enabled=False)),
    ("> written as >= on the BMI decline edge", "UW-BMI-02", lambda r: r["conditions"][0].update(op=">=")),
    ("> written as >= on the cover limit", "UW-FIN-01A", lambda r: r["conditions"][1].update(op=">=")),
    ("non-medical limit typed with a missing zero", "UW-NML-01", lambda r: r["conditions"][0].update(value=100000000)),
    ("age band upper edge off by one", "UW-FIN-01B", lambda r: r["conditions"][1].update(value=46)),
    ("refer rule downgraded to approve by deleting its condition", "UW-DOC-02",
     lambda r: r.update(conditions=[{"field": "income_proof_missing", "op": "==", "value": "never"}])),
])
def test_eval_catches_a_broken_rule_set(dataset, rules, name, rule_id, fn):
    baseline = {r["id"]: (r["kind"], r["trace_match"]) for r in run(dataset, rules)}
    mutated = {r["id"]: (r["kind"], r["trace_match"]) for r in run(dataset, _mutate(rules, rule_id, fn))}
    newly_wrong = [i for i in mutated if mutated[i] != baseline[i]]
    assert newly_wrong, f"mutation not caught: {name}"


def test_cases_file_exists():
    assert CASES.exists()
