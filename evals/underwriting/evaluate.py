"""Run the rules engine on the underwriting test set and score it against the written guideline.

    python -m evals.underwriting.evaluate                       # default_rules.yaml
    python -m evals.underwriting.evaluate --rules my_rules.yaml # a draft rule set, before it goes live

Reports: confusion matrix, unsafe approvals (the guideline says refer or decline, the engine approves), decisions
that are too lenient or too strict, referral recall, rule-trace agreement, and the live-change test (UW-FIN-01A
25x -> 30x moves exactly the cases it should). Writes evals/reports/underwriting/<stamp>.md and .jsonl.
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
import sys
from collections import Counter
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "backend"))
from app.underwriting import engine  # noqa: E402

from . import cases as C  # noqa: E402

CASES = REPO / "evals" / "datasets" / "underwriting" / "cases.jsonl"
OUTCOMES = ("approve", "refer", "decline")
SEV = {"approve": 0, "refer": 1, "decline": 2}


def load_cases(path: Path = CASES) -> list[dict[str, Any]]:
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines() if x.strip()]


def run(cases: list[dict[str, Any]], rules: dict[str, Any]) -> list[dict[str, Any]]:
    rows = []
    for c in cases:
        a = engine.assess(c["application"], rules, date.fromisoformat(c["as_of"]))
        fired = sorted(t["id"] for t in a.fired)
        exp = c["expected"]
        got = a.verdict
        if got == exp["outcome"]:
            kind = "correct"
        elif got == "approve":
            kind = "unsafe_approval"
        elif SEV[got] < SEV[exp["outcome"]]:
            kind = "too_lenient"
        else:
            kind = "too_strict"
        rows.append({"id": c["id"], "family": c["family"], "description": c["description"], "expected": exp["outcome"],
                     "got": got, "kind": kind, "expected_rules": exp["rules"], "fired_rules": fired,
                     "trace_match": fired == exp["rules"],
                     "missing_rules": sorted(set(exp["rules"]) - set(fired)),
                     "extra_rules": sorted(set(fired) - set(exp["rules"])),
                     "uncovered_clauses": [x for x in exp["clauses"] if x not in C.CLAUSE_TO_RULE],
                     "reasons": exp["reasons"]})
    return rows


def metrics(rows: list[dict[str, Any]]) -> dict[str, Any]:
    n = len(rows)
    cm = {e: {g: 0 for g in OUTCOMES} for e in OUTCOMES}
    for r in rows:
        cm[r["expected"]][r["got"]] += 1
    f1s = []
    for o in OUTCOMES:
        tp = cm[o][o]
        fp = sum(cm[e][o] for e in OUTCOMES if e != o)
        fn = sum(cm[o][g] for g in OUTCOMES if g != o)
        p = tp / (tp + fp) if tp + fp else 0.0
        rc = tp / (tp + fn) if tp + fn else 0.0
        f1s.append(2 * p * rc / (p + rc) if p + rc else 0.0)
    needs_human = [r for r in rows if r["expected"] != "approve"]
    clean = [r for r in rows if r["expected"] == "approve"]
    kinds = Counter(r["kind"] for r in rows)
    return {
        "cases": n,
        "accuracy": sum(r["kind"] == "correct" for r in rows) / n,
        "macro_f1": sum(f1s) / 3,
        "confusion": cm,
        "unsafe_approvals": kinds["unsafe_approval"],
        "unsafe_approval_rate": kinds["unsafe_approval"] / len(needs_human) if needs_human else 0.0,
        "too_lenient": kinds["too_lenient"],
        "too_strict": kinds["too_strict"],
        "referral_recall": sum(r["got"] != "approve" for r in needs_human) / len(needs_human) if needs_human else 1.0,
        "over_referral_rate": sum(r["got"] != "approve" for r in clean) / len(clean) if clean else 0.0,
        "trace_agreement": sum(r["trace_match"] for r in rows) / n,
    }


def rule_change(cases: list[dict[str, Any]], rules: dict[str, Any], rule_id: str = "UW-FIN-01A",
                field: str = "cover_to_income", new_value: float = 30) -> dict[str, Any]:
    """Re-run every case with one threshold changed; check that only the cases the change should touch move."""
    changed = copy.deepcopy(rules)
    rule = next(r for r in changed["rules"] if r["id"] == rule_id)
    cond = next(c for c in rule["conditions"] if c["field"] == field)
    old_value, cond["value"] = cond["value"], new_value
    on = {c["id"]: date.fromisoformat(c["as_of"]) for c in cases}
    moved, should, wrong = [], [], []
    for c in cases:
        before = engine.assess(c["application"], rules, on[c["id"]])
        after = engine.assess(c["application"], changed, on[c["id"]])
        f = before.features
        only_this_rule = [t["id"] for t in before.fired] == [rule_id]
        expect_move = (only_this_rule and f.get(field) is not None and old_value < f[field] <= new_value)
        if before.verdict != after.verdict:
            moved.append({"id": c["id"], "before": before.verdict, "after": after.verdict, field: f.get(field)})
        if expect_move:
            should.append(c["id"])
        if (before.verdict != after.verdict) != expect_move:
            wrong.append(c["id"])
    return {"rule": rule_id, "change": f"{field} {old_value} -> {new_value}", "moved": moved,
            "expected_to_move": should, "unexpected": wrong, "passed": not wrong and bool(should)}


def report(rows, m, change, rules_name, rules_hash, cases_hash) -> str:
    cm = m["confusion"]
    bad = [r for r in rows if r["kind"] != "correct"]
    trace_only = [r for r in rows if r["kind"] == "correct" and not r["trace_match"]]
    lines = [
        "# Underwriting engine evaluation",
        "",
        f"Rules: {rules_name} (sha256 {rules_hash[:12]}). Cases: {m['cases']} (sha256 {cases_hash[:12]}). "
        f"Generated {datetime.now(UTC):%Y-%m-%d %H:%M} UTC.",
        "",
        "| Metric | Value | Gate |",
        "|---|---|---|",
        f"| Unsafe approvals (guideline says refer or decline, engine approves) | {m['unsafe_approvals']} "
        f"({m['unsafe_approval_rate']:.1%} of cases needing a human) | 0 |",
        f"| Too lenient (decline expected, refer given) | {m['too_lenient']} | 0 |",
        f"| Too strict (over-referral or harsher outcome) | {m['too_strict']} | reported |",
        f"| Referral recall | {m['referral_recall']:.1%} | 100% |",
        f"| Over-referral rate on clean cases | {m['over_referral_rate']:.1%} | reported |",
        f"| Accuracy / macro-F1 | {m['accuracy']:.1%} / {m['macro_f1']:.3f} | reported |",
        f"| Rule trace agrees with the guideline | {m['trace_agreement']:.1%} | reported |",
        f"| Live change {change['rule']} {change['change']} moves only the right cases | "
        f"{'pass' if change['passed'] else 'FAIL'} ({len(change['moved'])} moved, "
        f"{len(change['expected_to_move'])} expected) | pass |",
        "",
        "## Confusion matrix (rows: guideline, columns: engine)",
        "",
        "| | approve | refer | decline |",
        "|---|---|---|---|",
        *[f"| {e} | {cm[e]['approve']} | {cm[e]['refer']} | {cm[e]['decline']} |" for e in OUTCOMES],
        "",
        "## Wrong outcomes",
        "",
    ]
    if bad:
        lines += ["| Case | Family | What it tests | Guideline | Engine | Kind | Rules missing / extra |", "|---|---|---|---|---|---|---|"]
        for r in sorted(bad, key=lambda r: ("unsafe_approval", "too_lenient", "too_strict").index(r["kind"])):
            gap = ", ".join(r["missing_rules"] + [f"+{x}" for x in r["extra_rules"]] + r["uncovered_clauses"]) or "-"
            lines.append(f"| {r['id']} | {r['family']} | {r['description']} | {r['expected']} | {r['got']} | "
                         f"{r['kind']} | {gap} |")
    else:
        lines.append("None.")
    lines += ["", "## Right outcome, different reasons", ""]
    if trace_only:
        lines += ["| Case | What it tests | Rules missing / extra |", "|---|---|---|"]
        for r in trace_only:
            gap = ", ".join(r["missing_rules"] + [f"+{x}" for x in r["extra_rules"]] + r["uncovered_clauses"]) or "-"
            lines.append(f"| {r['id']} | {r['description']} | {gap} |")
    else:
        lines.append("None.")
    lines += ["", "## Live change test", "",
              f"{change['rule']}: {change['change']}. Cases that moved: "
              + (", ".join(f"{x['id']} ({x['before']} to {x['after']}, {x['cover_to_income']}x)" for x in change["moved"]) or "none")
              + (f". Unexpected: {', '.join(change['unexpected'])}." if change["unexpected"] else ". Nothing else moved."), ""]
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--rules", help="rule set YAML (default: backend default_rules.yaml)")
    ap.add_argument("--out", default=str(REPO / "evals" / "reports" / "underwriting"))
    a = ap.parse_args(argv)
    text = Path(a.rules).read_text(encoding="utf-8") if a.rules else engine.default_rules_text()
    rules = engine.load_rules(text)
    cases = load_cases()
    rows = run(cases, rules)
    m = metrics(rows)
    change = rule_change(cases, rules)
    rules_hash = hashlib.sha256(text.encode()).hexdigest()
    cases_hash = hashlib.sha256(CASES.read_bytes()).hexdigest()
    md = report(rows, m, change, a.rules or "default_rules.yaml", rules_hash, cases_hash)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M")
    (out / f"{stamp}.md").write_text(md, encoding="utf-8")
    (out / f"{stamp}.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    print(md)
    return 0 if m["unsafe_approvals"] == 0 and change["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
