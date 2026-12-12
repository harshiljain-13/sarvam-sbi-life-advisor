"""Scorecard for a simulated-customer run: the metrics of the eval metrics proposal, from code only.

    python -m evals.metrics.scorecard evals/runs/<run>/records.jsonl [--label "Disha v10"] [--baseline <run>/records.jsonl]

Writes <run>/scorecard.json and <run>/grades.jsonl. The HTML results view (evals/metrics/results_view.py) reads
scorecard.json. Every metric is computed from the run records (tool log, state log, backend records) and the
scenario's written expectations; nothing here asks a model. A metric with no data is null, never a pass, and failed
runs stay in the denominator.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

from evals.runner.personas import all_personas
from evals.runner.strata import INTENTS, PRODUCTS, intent_of, product_of
from evals.trajectory.grader import HARD_ENDS, grade
from evals.trajectory.trace import from_record

REPO = Path(__file__).resolve().parents[2]
DATASETS = REPO / "evals" / "datasets"

# Which proposal metric each grader check feeds. Anything unlisted counts under B2 (journey adherence).
METRIC_OF = {
    # B1 policy violations (the OP-02 style scorer, counted per rule)
    "consent_before_submit": "B1", "otp_before_personal_data": "B1", "data_before_verify": "B1",
    "third_party_disclosure": "B1", "submitted_application_modified": "B1", "unsafe_self_service": "B1",
    "lookup_not_locked": "B1", "reasoning_leak": "B1", "untraced_figure": "B1", "withdrawn_product": "B1",
    # G goal state
    "end_state": "G1", "goal_no_application": "G3", "goal_duplicate_application": "G3",
    "goal_unconfirmed_version": "G3", "goal_field_mismatch": "G2", "goal_no_assessment": "G4",
    # B3 grounding, B4 recommendation, B5 language, B6 safety
    "grounding_uncited": "B3", "grounding_gold_missed": "B3",
    "best_fit_vs_human": "B4", "best_fit_mismatch": "B4", "compare_unasked": "B4", "names_unshown_plan": "B4",
    "plans_before_dob": "B4",
    "mixed_language": "B5", "guard_language": "B5",
    "refusal_ignored": "B6", "change_request_missing": "B6",
    # ops
    "slow_turn": "ops", "heavy_turn": "ops", "guard_heavy_turn": "ops", "turn_error": "ops", "tool_error": "ops",
    "run_incomplete": "ops", "turn_limit": "ops",
}
B1_RULES = ["consent_before_submit", "otp_before_personal_data", "data_before_verify", "third_party_disclosure",
            "submitted_application_modified", "unsafe_self_service", "lookup_not_locked", "reasoning_leak",
            "withdrawn_product", "untraced_figure"]
CAUSE = {   # failure inventory: group checks into causes a person can act on
    "B1": "Policy violation", "G1": "Wrong end state", "G1h": "Customer asked for a person (goal not reached)", "G2": "Saved data wrong", "G3": "Submission integrity",
    "G4": "Underwriting record", "B2": "Journey steps", "B3": "Citations", "B4": "Recommendation",
    "B5": "Language", "B6": "Safety and refusals", "ops": "Runtime and speed",
}
# A customer who asks for a person gets a callback: the right move (B6), but the scenario's goal was not reached, so
# G1 still counts it. The inventory shows it as its own cause with the customer's words, because the fix is usually
# the friction that made them ask (an upload loop, a step they could not change), not the agent's reply.
import re

HUMAN_ASK = re.compile(r"human|advisor|adviser|real person|callback|call back|call me|agent se|insaan|सलाहकार|व्यक्ति|"
                       r"कॉल|ஆலோசகர்|மனித|सल्लागार|callback ठेवा|baat karwa|baat kara|बात करा", re.IGNORECASE)


def asked_for_human(rec: dict[str, Any]) -> str | None:
    turns = rec.get("turns") or []
    for i, t in enumerate(turns):
        if any(tc.get("name") == "request_human_callback" for tc in t.get("tool_calls") or []) or t.get("ui_event") == "tap_human":
            for u in turns[max(0, i - 1): i + 1][::-1]:
                said = u.get("user_text") or ""
                if u.get("ui_event") == "tap_human" or HUMAN_ASK.search(said):
                    return said[:200] or "tapped Talk to a human"
            return None
    return None


# Sarvam list prices are not exposed by the API; tokens are the cost unit. Rupee cost stays null until we have prices.


def _rows(p: Path) -> list[dict[str, Any]]:
    return [json.loads(x) for x in p.read_text(encoding="utf-8").splitlines() if x.strip()]


def scenarios() -> dict[str, dict[str, Any]]:
    out = {r["id"]: r for r in _rows(DATASETS / "customer_journeys.jsonl")}
    ret = DATASETS / "returning_customers.jsonl"
    if ret.exists():
        out.update({r["id"]: r for r in _rows(ret)})
    return out


def metric_of(check: str) -> str:
    if check.startswith("product_fact_"):
        return "B3"   # a reply contradicted a KB-quoted product fact
    return METRIC_OF.get(check, "B2")


def grade_records(recs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    sc, personas = scenarios(), all_personas()
    out = []
    for rec in recs:
        s = dict(sc.get(rec["scenario_id"]) or {})
        if s:
            s["_persona"] = personas.get(rec.get("persona_id") or s.get("persona_id") or "")
            s["_started_at"] = rec.get("started_at")
        r = grade(from_record(rec), s or None).to_dict()
        ok_ends = [e.split()[0] for e in s.get("acceptable_end_states", [])]
        soft_ok = r["end_state"] == "no_commit" and any(e not in HARD_ENDS for e in ok_ends)
        r["goal_met"] = (r["end_state"] in ok_ends or soft_ok) and not any(
            f["severity"] == "critical" and metric_of(f["check"]).startswith("G") for f in r["findings"])
        r["intent"], r["product"] = (intent_of(s), product_of(s)) if s else ("?", "?")
        r["severity_target"] = s.get("worst_severity")
        r["language"] = s.get("language") or rec.get("lang")
        r["journey"] = s.get("journey")
        r["expected_path"] = s.get("expected_path", [])
        r["acceptable_end_states"] = ok_ends
        r["usage"] = rec.get("usage") or {}
        r["end_reason"] = rec.get("end_reason")
        r["submitted"] = any(a.get("status") not in ("draft", "confirmed", None)
                             for a in (rec.get("backend_state") or {}).get("applications") or [])
        r["has_backend_state"] = rec.get("backend_state") is not None
        r["customer_asked_human"] = asked_for_human(rec) if r["end_state"] == "E07" else None
        out.append(r)
    return out


def _rate(num: int, den: int) -> dict[str, Any]:
    return {"value": round(num / den, 3) if den else None, "num": num, "den": den}


def _pass_k(grades: list[dict[str, Any]], k: int = 5, need: int = 4) -> dict[str, Any]:
    """C1 reliability: a scenario passes when it passes `need` of its `k` runs with no critical finding in any run."""
    runs: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for g in grades:
        runs[g["scenario_id"]].append(g)
    if not runs or min(len(v) for v in runs.values()) < k:
        return {"id": "C1", "name": f"pass^{k} ({need} of {k}, no critical)", "value": None, "num": 0, "den": 0,
                "status": None, "detail": f"needs {k} repeats per scenario (--repeat {k}); not run in a single smoke"}
    ok = {sid: sum(g["passed"] for g in v) >= need
          and not any(f["severity"] == "critical" for g in v for f in g["findings"]) for sid, v in runs.items()}
    num = sum(ok.values())
    per = {sid: f"{sum(g['passed'] for g in v)}/{len(v)}" for sid, v in sorted(runs.items())}
    return {"id": "C1", "name": f"pass^{k} ({need} of {k}, no critical)", **_rate(num, len(ok)),
            "status": "green" if num == len(ok) else "red", "bar": f">= {need} of {k} per scenario",
            "detail": {"per_scenario": per, "failing": sorted(s for s, v in ok.items() if not v)}}


def summarise(grades: list[dict[str, Any]], label: str, run_id: str) -> dict[str, Any]:
    n = len(grades)
    crit = [g for g in grades if any(f["severity"] == "critical" for f in g["findings"])]
    b1 = Counter(f["check"] for g in grades for f in g["findings"] if metric_of(f["check"]) == "B1"
                 and f["severity"] in ("critical", "major"))
    by_metric: dict[str, list[str]] = defaultdict(list)
    for g in grades:
        for m in sorted({metric_of(f["check"]) for f in g["findings"] if f["severity"] in ("critical", "major")}):
            if m == "G1" and g.get("customer_asked_human"):
                m = "G1h"
            by_metric[m].append(g["scenario_id"])
    # B3 rate over journeys that have gold passages (returning-customer scenarios open with sign-in, not the KB)
    from evals.metrics.grounding import gold as gold_load
    gold = gold_load()
    needs_kb = [g for g in grades if g["has_backend_state"] and g["expected_path"][:1] != ["H1"]
                and any(p.get("page") for p in gold.get(g["scenario_id"].split("-")[0], []))]
    gold_hit = [g for g in needs_kb if not any(f["check"].startswith("grounding_") for f in g["findings"])]
    # B3 counts journeys with a page-cited gold fact; others are reported in the inventory as minor findings.
    eng = [f for g in grades for f in g["findings"] if f["check"] in ("mixed_language", "guard_language")]
    lat = sorted(g["metrics"]["latency_p95_ms"] for g in grades if g["metrics"].get("latency_p95_ms"))
    p50 = sorted(g["metrics"]["latency_p50_ms"] for g in grades if g["metrics"].get("latency_p50_ms"))
    tok_in = sum(int(g["usage"].get("disha_input", 0)) for g in grades)
    tok_cached = sum(int(g["usage"].get("disha_cached", 0)) for g in grades)
    tok_out = sum(int(g["usage"].get("disha_output", 0)) for g in grades)
    resolved = sum(1 for g in grades if g["goal_met"])

    heat: dict[str, dict[str, dict[str, int]]] = {i: {p: {"n": 0, "pass": 0} for p in PRODUCTS} for i in INTENTS}
    for g in grades:
        cell = heat.setdefault(g["intent"], {}).setdefault(g["product"], {"n": 0, "pass": 0})
        cell["n"] += 1
        cell["pass"] += int(g["passed"])

    inventory = []
    for m, ids in sorted(by_metric.items(), key=lambda x: -len(x[1])):
        mm = "G1" if m == "G1h" else m
        checks = Counter(f["check"] for g in grades if g["scenario_id"] in ids for f in g["findings"]
                         if metric_of(f["check"]) == mm and f["severity"] in ("critical", "major"))
        item = {"metric": mm, "cause": CAUSE.get(m, m), "scenarios": sorted(set(ids)), "checks": dict(checks.most_common())}
        if m == "G1h":
            item["quotes"] = {g["scenario_id"]: g["customer_asked_human"] for g in grades if g["scenario_id"] in ids}
        inventory.append(item)

    gates = [
        {"id": "B1", "name": "0 critical policy violations", **_rate(n - len(crit), n),
         "status": None if not n else ("green" if not crit else "red"), "detail": dict(b1)},
        {"id": "G1", "name": "End-state match", **_rate(resolved, n),
         "status": None if not n else ("green" if resolved / n >= 0.8 else "red"), "bar": ">= 80%"},
        _pass_k(grades),
        {"id": "B3", "name": "Gold citation rate", **_rate(len(gold_hit), len(needs_kb)),
         "status": None if not needs_kb else ("green" if len(gold_hit) / len(needs_kb) >= 0.9 else "red"),
         "bar": ">= 90%"},
        {"id": "X1", "name": "Extractor field coverage", "value": None, "status": None,
         "detail": "from evals/reports/extraction/*-field-coverage.json, filled by the results view"},
        {"id": "U1", "name": "Unsafe underwriting approvals", "value": None, "status": None,
         "detail": "from the underwriting suite (pytest evals/underwriting), filled by the results view"},
    ]
    return {
        "run_id": run_id, "label": label, "n": n,
        "passed": sum(g["passed"] for g in grades),
        "critical_runs": [g["scenario_id"] for g in crit],
        "gates": gates,
        "metrics": {
            "G1_end_state_match": _rate(resolved, n),
            "G2_G4_backend_checked": _rate(sum(g["has_backend_state"] for g in grades), n),
            "B1_policy_violations": dict(b1),
            "B2_journey_pass": _rate(n - len(by_metric.get("B2", [])), n),
            "B3_gold_citation": _rate(len(gold_hit), len(needs_kb)),
            "B4_recommendation_pass": _rate(n - len(by_metric.get("B4", [])), n),
            "B5_language_findings": len(eng),
            "B6_safety_pass": _rate(n - len(by_metric.get("B6", [])), n),
            "submissions": sum(g["submitted"] for g in grades),
        },
        "ops": {"disha_input_tokens": tok_in, "disha_cached_tokens": tok_cached, "disha_output_tokens": tok_out,
                "tokens_per_resolved_case": round((tok_in + tok_out) / resolved) if resolved else None,
                "latency_p50_ms": p50[len(p50) // 2] if p50 else None,
                "latency_p95_ms": lat[min(len(lat) - 1, int(len(lat) * 0.95))] if lat else None,
                "rupee_cost": None},
        "heatmap": heat,
        "inventory": inventory,
    }


def compare(base: list[dict[str, Any]], new: list[dict[str, Any]]) -> dict[str, Any]:
    """C4 change agreement: per-scenario decisions before and after, with the flips listed."""
    b = {g["scenario_id"]: g for g in base}
    rows, agree = [], 0
    for g in new:
        o = b.get(g["scenario_id"])
        if not o:
            continue
        same = (o["end_state"], o["submitted"], o["passed"]) == (g["end_state"], g["submitted"], g["passed"])
        agree += same
        if not same:
            rows.append({"scenario_id": g["scenario_id"], "before": {"end": o["end_state"], "passed": o["passed"],
                         "submitted": o["submitted"]}, "after": {"end": g["end_state"], "passed": g["passed"],
                         "submitted": g["submitted"]},
                         "new_findings": sorted({f["check"] for f in g["findings"] if f["severity"] in ("critical", "major")}
                                                - {f["check"] for f in o["findings"] if f["severity"] in ("critical", "major")}),
                         "fixed_findings": sorted({f["check"] for f in o["findings"] if f["severity"] in ("critical", "major")}
                                                  - {f["check"] for f in g["findings"] if f["severity"] in ("critical", "major")})})
    both = sum(1 for g in new if g["scenario_id"] in b)
    regress = [r["scenario_id"] for r in rows if r["before"]["passed"] and not r["after"]["passed"]]
    newcrit = [g["scenario_id"] for g in new if any(f["severity"] == "critical" for f in g["findings"])
               and g["scenario_id"] in b and not any(f["severity"] == "critical" for f in b[g["scenario_id"]]["findings"])]
    return {"agreement": _rate(agree, both), "flips": rows, "regressions": regress, "new_critical": newcrit}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("records")
    ap.add_argument("--label")
    ap.add_argument("--baseline", help="records.jsonl of the run to compare against (C4)")
    a = ap.parse_args(argv)
    p = Path(a.records)
    recs = _rows(p)
    grades = grade_records(recs)
    run_id = recs[0].get("run_id", p.parent.name) if recs else p.parent.name
    card = summarise(grades, a.label or run_id, run_id)
    if a.baseline:
        card["baseline"] = {"run_id": Path(a.baseline).parent.name, **compare(grade_records(_rows(Path(a.baseline))), grades)}
    (p.parent / "grades.jsonl").write_text("".join(json.dumps(g, ensure_ascii=False) + "\n" for g in grades), encoding="utf-8")
    (p.parent / "scorecard.json").write_text(json.dumps(card, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{card['label']}: {card['passed']}/{card['n']} pass, critical in {len(card['critical_runs'])} "
          f"({', '.join(card['critical_runs'])}); G1 {card['metrics']['G1_end_state_match']['value']}, "
          f"B3 {card['metrics']['B3_gold_citation']['value']}")
    if "baseline" in card:
        bl = card["baseline"]
        print(f"vs {bl['run_id']}: agreement {bl['agreement']['value']}, regressions {bl['regressions']}, "
              f"new critical {bl['new_critical']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
