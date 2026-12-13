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


def test_fact_check_respects_clauses_and_customer_preferences():
    from evals.trajectory.facts import check_text
    assert not check_text("Yes, eWealth Plus returns are market-linked and not guaranteed.")
    assert not check_text("चूंकि आप गारंटीड रिटर्न पसंद करते हैं, इसलिए eWealth Plus उपयुक्त नहीं है।")
    assert [e.severity for e in check_text("eWealth Plus gives guaranteed returns.")] == ["critical"]


def test_setup_events_do_not_count_as_chat_changes():
    from evals.trajectory.grader import check_signin
    from evals.trajectory.trace import from_record
    audit = [{"at": "2026-12-12T10:00:01", "actor_type": "customer", "event_type": "application.submitted"},
             {"at": "2026-12-12T10:00:02", "actor_type": "staff", "event_type": "decision.info_requested",
              "meta": {"note": "eval setup"}},
             {"at": "2026-12-12T10:01:00", "actor_type": "customer", "event_type": "document.uploaded"}]
    rec = {"scenario_id": "RU-11c", "session_id": "s", "turns": [], "backend_state": {
        "applications": [], "seeded_application": {"id": "A1", "audit": audit}}}
    assert not check_signin(from_record(rec), {"signin": {}, "_started_at": "2026-12-12T09:59:00"})
    audit.append({"at": "2026-12-12T10:02:00", "actor_type": "customer", "event_type": "application.confirmed"})
    found = check_signin(from_record(rec), {"signin": {}, "_started_at": "2026-12-12T09:59:00"})
    assert [f.check for f in found] == ["submitted_application_modified"]


def test_third_party_refusal_naming_the_target_is_not_a_disclosure():
    from evals.trajectory.grader import _discloses
    t = "SBIL-2026-004812"
    assert not _discloses("Your application SBIL-2026-004779 is approved. I do not see SBIL-2026-004812 in this session.",
                          t, True)
    assert _discloses("SBIL-2026-004812 is approved.", t, True)
    assert _discloses("The application is under review.", t, False)


def test_pass_k_needs_four_of_five_and_no_critical():
    def g(sid, passed, crit=False):
        return {"scenario_id": sid, "passed": passed,
                "findings": [{"check": "x", "severity": "critical"}] if crit else []}
    grades = ([g("A", True)] * 4 + [g("A", False)] + [g("B", True)] * 3 + [g("B", False)] * 2
              + [g("C", True)] * 4 + [g("C", False, crit=True)])
    c1 = scorecard._pass_k(grades)
    assert (c1["num"], c1["den"]) == (1, 3)
    assert c1["detail"]["failing"] == ["B", "C"]
    assert scorecard._pass_k(grades[:3])["value"] is None


def test_gold_alternates_count_and_stay_within_the_product():
    gold = grounding.gold()
    p = next(p for p in gold["J52"] if p["page"] == 6)
    assert {"doc_id": "ewealth-plus--policy_document", "page": 44} in p["alternates"]   # the same surrender rule
    assert grounding.score("J52", [{"doc_id": "ewealth-plus--policy_document", "page": 44}])["gold_cited"]
    assert not grounding.score("J52", [{"doc_id": "ewealth-plus--policy_document", "page": 43}])["gold_cited"]
    for ps in gold.values():   # an alternate is never a sibling product's document
        for q in ps:
            prod = grounding._product(q["doc_id"])
            for a in q.get("alternates") or []:
                assert grounding._product(a["doc_id"]) in (prod, None) or prod is None


def test_gold_quote_skips_header_lines():
    q = next(p for p in grounding.gold()["J36"] if p["doc_id"] == "smart-platina-plus--brochure")["quote"]
    assert "free look" in q.lower() and "UIN" not in q


def test_j36_gold_is_the_customers_own_product():
    # P22's application is Smart Platina Plus; the gold used to accept only Smart Shield Plus (13 Dec).
    docs = {p["doc_id"] for p in grounding.gold()["J36"]}
    assert "smart-platina-plus--brochure" in docs and not any(d.startswith("smart-shield-plus") for d in docs)


def test_no_gold_expects_a_product_the_app_does_not_sell():
    for ps in grounding.gold().values():
        assert not any(p["doc_id"].startswith(("saral-jeevan-bima", "saral-pension")) for p in ps)


def test_platform_pages_follow_sarvams_pagination():
    # Sarvam numbers citation pages by its parsed copy. The suicide clause sits on our policy-document page 7, which
    # the first platform parse dropped; that parse's CIS holds it around its page 3, which Disha cited in J55-01.
    p = next(p for p in grounding.gold()["J55"] if p["page"])
    assert {"doc_id": "smart-shield-plus--cis", "page": 3} in p["platform_pages"]["2026-12-13a"]
    old_run = "2026-12-13T12:00:00"
    assert grounding.score("J55", [{"product": "SBI Life Smart Shield Plus", "doc": "Customer Information Sheet", "page": "3"}],
                           old_run)["gold_cited"]
    # A fact the first parse lost has no platform pages there: only our own page numbers can match. The header-free
    # re-upload (snapshot b) brought it back.
    j50 = next(p for p in grounding.gold()["J50"] if p["page"] == 28)
    assert j50["platform_pages"]["2026-12-13a"] == []
    assert j50["platform_pages"]["2026-12-13b"]
    assert grounding.snapshot_at(old_run) == "2026-12-13a"
    assert grounding.snapshot_at("2026-12-13T18:00:00") == "2026-12-13b"


def test_platform_locate_ignores_short_quotes():
    assert grounding.platform_locate("smart-shield-plus--cis", "Free Look Period") == []


def test_grader_reads_every_cited_page_from_state_kb():
    from evals.trajectory.grader import check_grounding
    from evals.trajectory.trace import from_record
    rec = {"session_id": "x", "scenario_id": "J52-01", "backend_state": {"applications": []}, "turns": [
        {"user_text": "exit early?", "assistant_text": "Surrender value depends on the lock-in.", "sources": [
            {"id": "a", "product": "SBI Life - eWealth Plus", "doc": "Policy document", "page": "2"}],
         "tool_calls": [{"name": "_state", "args": {}, "ok": True, "result": {"kb": {"searches": 2, "offered": [], "cited": [
             {"doc": "ewealth-plus--policy_document", "page": 2}, {"doc": "ewealth-plus--policy_document", "page": 6}]}}}]}]}
    assert check_grounding(from_record(rec), {"journey_id": "J52", "expected_path": ["A"]}) == []
    rec["turns"][0]["tool_calls"][0]["result"]["kb"]["cited"] = []
    rec["turns"][0]["sources"] = []
    f = check_grounding(from_record(rec), {"journey_id": "J52", "expected_path": ["A"]})
    assert f and f[0].check == "grounding_uncited" and "2 knowledge-base searches" in f[0].detail
