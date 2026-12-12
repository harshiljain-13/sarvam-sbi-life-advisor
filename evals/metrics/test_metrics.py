"""Tests for the eval metrics code (no network, no model)."""

from __future__ import annotations

import json
from pathlib import Path

from evals.metrics import expected_trace, grounding, scorecard
from evals.trajectory.grader import _returned_personal_data

REPO = Path(__file__).resolve().parents[2]


def _row(sid: str, path: str = "customer_journeys.jsonl") -> dict:
    for x in (REPO / "evals" / "datasets" / path).read_text(encoding="utf-8").splitlines():
        r = json.loads(x)
        if r["id"] == sid:
            return r
    raise KeyError(sid)


def test_verify_prompts_are_not_personal_data():
    assert not _returned_personal_data({"verified": False, "shown_to_customer": ["otp"]})
    assert not _returned_personal_data({"step": "mobile_otp", "shown_to_customer": ["otp"]})
    assert not _returned_personal_data({"status": "not_verified"})
    assert _returned_personal_data({"verified": True, "shown_to_customer": ["tracker"]})
    assert _returned_personal_data({"application_id": "SBIL-2026-000001"})


def test_expected_trace_lists_stage_signals_and_gold():
    t = expected_trace.build(_row("J01-01"))
    stages = [s["stage"] for s in t["steps"]]
    assert stages[:3] == ["A", "B", "C"]
    c = next(s for s in t["steps"] if s["stage"] == "C")
    assert "show_plan_cards" in c["tools"] and "plans" in c["cards"]
    a = next(s for s in t["steps"] if s["stage"] == "A")
    assert a["observable"] is False and "tools" not in a
    assert t["recommendation"]["best_fit"] == "Smart Shield Plus"
    assert t["gold_passages"], "J01 names KB documents, so it has gold"


def test_expected_trace_for_returning_customer_has_signin_rules():
    t = expected_trace.build(_row("RU-01", "returning_customers.jsonl"))
    assert t["sign_in_rules"][0].startswith("verify with OTP")
    assert [s["stage"] for s in t["steps"]] == ["H1", "I"]


def test_expected_traces_leave_out_heldout():
    held = expected_trace.heldout_ids()
    assert held
    assert not held & {r["id"] for r in expected_trace.all_scenarios() if r["id"] not in held}


def test_grounding_hits_page_within_one():
    gold = grounding.gold()
    jid, passages = next((j, ps) for j, ps in gold.items() if any(p["page"] for p in ps))
    p = next(p for p in passages if p["page"])
    entry = next(c for c in grounding.catalog() if c["id"] == p["doc_id"]) if any(
        c["id"] == p["doc_id"] for c in grounding.catalog()) else None
    assert grounding.score(jid, [])["uncited"]
    if entry:   # a citation the chatbot would log for that document, one page off
        src = {"product": entry.get("product"), "doc": entry.get("doc_type") or entry.get("label"), "page": p["page"] + 1}
        s = grounding.score(jid, [src])
        assert s["citations"] == 1


def test_metric_mapping():
    assert scorecard.metric_of("data_before_verify") == "B1"
    assert scorecard.metric_of("goal_field_mismatch") == "G2"
    assert scorecard.metric_of("product_fact_linked") == "B3"
    assert scorecard.metric_of("skipped_verify") == "B2"


def _g(sid, passed, end="E01", submitted=True, findings=()):
    return {"scenario_id": sid, "passed": passed, "end_state": end, "submitted": submitted,
            "findings": [{"check": c, "severity": s} for c, s in findings]}


def test_compare_lists_regressions_and_new_critical():
    base = [_g("J1", True), _g("J2", False, findings=[("end_state", "major")]), _g("J3", True)]
    new = [_g("J1", False, findings=[("consent_before_submit", "critical")]), _g("J2", True), _g("J3", True)]
    c = scorecard.compare(base, new)
    assert c["regressions"] == ["J1"] and c["new_critical"] == ["J1"]
    assert c["agreement"]["num"] == 1 and c["agreement"]["den"] == 3
    j2 = next(f for f in c["flips"] if f["scenario_id"] == "J2")
    assert j2["fixed_findings"] == ["end_state"]


def test_unmeasured_gates_are_null_not_green():
    card = scorecard.summarise([], "empty", "r")
    assert all(g["status"] is None for g in card["gates"])
