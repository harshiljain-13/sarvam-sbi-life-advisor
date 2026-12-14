"""Offline tests for the runner: no Sarvam calls, no servers."""
from __future__ import annotations

import json
import re
from pathlib import Path

from evals.runner import langfuse_export as lf
from evals.runner import splits
from evals.runner.personas import DOCS, all_personas, income_doc
from evals.runner.run import Session, describe, ui_event
from evals.runner.sim_agent import SimTurn

REPO = Path(__file__).resolve().parents[2]
SCEN = json.loads((REPO / "evals" / "datasets" / "customer_journeys.jsonl").read_text(encoding="utf-8").splitlines()[0])


def test_ui_event_matches_chat_route():
    route = (REPO / "apps" / "chatbot" / "src" / "app" / "api" / "chat" / "route.ts").read_text(encoding="utf-8")
    pairs = re.findall(r'\["(\w+)", "(\w+)"\]', route[route.index("UI_EVENTS"):route.index("function uiEvent")])
    assert pairs, "route.ts UI_EVENTS not found"
    for key, event in pairs:
        assert ui_event({key: 1}) == event
    assert ui_event({"action": "choose", "productId": "x"}) == "tap_choose"
    assert ui_event({"action": "DROP TABLE"}) is None and ui_event(None) is None


def test_every_persona_has_facts_and_documents():
    ps = all_personas()
    assert len(ps) == 28
    for pid, p in ps.items():
        assert re.fullmatch(r"[A-Z]{5}\d{4}[A-Z]", p["pan"]) and re.fullmatch(r"\d{10}", p["mobile"])
        assert (DOCS / f"{pid}-pan.jpg").exists() and (DOCS / f"{pid}-{income_doc(all_personas()[pid])}.jpg").exists()
    assert ps["P21"]["mobile"] == "9876500001" and ps["P21"]["dob"] == "1988-06-14"  # seeded demo customer


def test_splits_are_by_journey_and_stable():
    a, b = splits.build(), splits.build()
    assert a == b
    rows = [json.loads(x) for x in splits.DATASET.read_text(encoding="utf-8").splitlines() if x.strip()]
    journey = {r["id"]: r["journey_id"] for r in rows}
    assert not {journey[i] for i in a["dev"]} & {journey[i] for i in a["heldout"]}
    assert set(a["smoke"]) <= set(a["dev"]) and len(a["smoke"]) == 30
    assert len({journey[i] for i in a["smoke_v1"]}) == 30  # the old pick: at most one per journey
    saved = json.loads(splits.OUT.read_text(encoding="utf-8"))
    assert saved["smoke"] == a["smoke"] and saved["heldout"] == a["heldout"] and saved["smoke_v1"] == a["smoke_v1"]


def test_stratified_smoke_covers_every_intent_and_product():
    from evals.runner.strata import PRODUCTS, stratum

    a = splits.build()
    rows = {json.loads(x)["id"]: json.loads(x) for x in splits.DATASET.read_text(encoding="utf-8").splitlines() if x.strip()}
    dev_cells = {stratum(rows[i]) for i in a["dev"]}
    smoke_cells = {stratum(rows[i]) for i in a["smoke"]}
    assert {c[0] for c in dev_cells} == {c[0] for c in smoke_cells}
    assert {c[1] for c in dev_cells} - {"none"} <= {c[1] for c in smoke_cells} | {"none"}
    assert set(PRODUCTS) >= {c[1] for c in smoke_cells}


def _session() -> Session:
    return Session(SCEN, "http://chat.invalid", "http://backend.invalid", "sim", 10)


def test_hands_tap_chip_and_pick_plan():
    s = _session()
    chips = {"kind": "chips", "id": "c1", "options": [{"label": "Spouse and kids", "value": "spouse_kids"}, {"label": "None", "value": "none"}]}
    _, data, wid = s.act(SimTurn(action="tap_option", message="", option="spouse and kids", note=""), chips)
    assert data == {"value": "spouse_kids"} and wid == "c1"
    plans = {"kind": "plans", "id": "p1", "plans": [{"id": "smart-shield-plus", "name": "SBI Life Smart Shield Plus"},
                                                      {"id": "eshield-insta", "name": "SBI Life eShield Insta"}]}
    _, data, _ = s.act(SimTurn(action="choose_plan", message="", option="eShield Insta", note=""), plans)
    assert data == {"action": "choose", "productId": "eshield-insta"}


def test_hands_never_confirm_without_the_simulator_choosing_to():
    s = _session()
    review = {"kind": "review", "id": "r1", "draftVersion": 3, "sections": [], "declaration": "I declare"}
    text, data, _ = s.act(SimTurn(action="type", message="wait, my income is wrong", note=""), review)
    assert data is None and "income" in text  # typed, no token requested


def test_hands_fill_form_from_persona():
    s = _session()
    s.http.get = lambda *a, **k: (_ for _ in ()).throw(OSError("offline"))  # pincode lookup unavailable
    fields = [{"key": "fullName", "type": "text"}, {"key": "pan", "type": "text"},
              {"key": "gender", "type": "select", "options": ["Female", "Male", "Transgender"]},
              {"key": "conditions", "type": "multi", "options": ["None", "Diabetes", "Blood pressure", "Heart condition", "Other"]},
              {"key": "conditionsOther", "type": "text", "showIf": {"key": "conditions", "includes": "Other"}}]
    out = s.fill(fields)
    p = all_personas()[SCEN["persona_id"]]
    assert out["fullName"] == p["name"] and out["pan"] == p["pan"] and out["conditions"] == "None"
    assert "conditionsOther" not in out


def test_hands_answer_tobacco_from_persona():
    s = _session()
    s.http.get = lambda *a, **k: (_ for _ in ()).throw(OSError("offline"))
    field = [{"key": "tobacco", "type": "select", "options": ["Yes", "No"]}]
    s.persona = {**s.persona, "smoker": False}
    assert s.fill(field)["tobacco"] == "No"
    s.persona = {**s.persona, "smoker": True}
    assert s.fill(field)["tobacco"] == "Yes"


def test_describe_covers_every_card_kind():
    kinds = {"chips": {"options": []}, "plans": {"plans": []}, "compare": {"columns": [], "rows": []},
             "cover": {"productName": "X", "cover": 1, "minCover": 1, "maxCover": 2, "term": 10}, "dob": {}, "otp": {},
             "form": {"step": 1, "total": 4, "title": "T", "fields": []}, "upload": {"title": "ID"},
             "extracted": {"docLabel": "PAN", "fields": []}, "review": {"sections": [], "declaration": "d"},
             "tracker": {"applicationId": "A", "product": "P", "stages": []}}
    for k, extra in kinds.items():
        assert "A " + k + " card." != describe({"kind": k, **extra})


def test_langfuse_spans_are_stable_public_and_nested():
    rec = {"run_id": "r1", "scenario_id": "J01-01", "session_id": "eval-J01-01-x", "lang": "hi",
           "started_at": "2026-12-11T23:00:00+00:00", "end_reason": "customer_left",
           "turns": [{"user_text": "hi", "assistant_text": "namaste", "latency_ms": 900,
                      "tool_calls": [{"name": "save_needs", "args": {}, "result": {}, "ok": True}, {"name": "_usage"}]}]}
    grade = {"passed": False, "end_state": "no_commit", "findings": [{"severity": "major", "check": "x"}]}
    a, b = lf.spans_for(rec), lf.spans_for(rec)
    assert [s["spanId"] for s in a] == [s["spanId"] for s in b] and len({s["traceId"] for s in a}) == 1
    root, turn, tool = a
    assert len(root["traceId"]) == 32 and len(root["spanId"]) == 16 and "parentSpanId" not in root
    attrs = {x["key"]: x["value"] for x in root["attributes"]}
    assert attrs["langfuse.trace.public"] == {"boolValue": True}
    assert turn["parentSpanId"] == root["spanId"] and tool["parentSpanId"] == turn["spanId"] and tool["name"] == "save_needs"
    scores = {s["name"]: s["value"] for s in lf.scores_for(rec, grade)}
    assert scores["passed"] == 0 and scores["major"] == 1 and all(s["traceId"] == root["traceId"] for s in lf.scores_for(rec, grade))


def test_hands_tick_riders_and_correct_one_form_field():
    s = _session()
    s.http.get = lambda *a, **k: (_ for _ in ()).throw(OSError("offline"))
    cover = {"kind": "cover", "id": "cv1", "cover": 10_000_000, "term": 30, "minCover": 500_000, "maxCover": 50_000_000,
             "minTerm": 5, "maxTerm": 40, "riders": [{"id": "wop", "label": "Waiver"}, {"id": "adb", "label": "Accident"}]}
    _, data, _ = s.act(SimTurn(action="use_card", message="", riders=["adb", "made-up"], note=""), cover)
    assert data["riders"] == ["adb"]
    form = {"kind": "form", "id": "f1", "title": "Address and work",
            "fields": [{"key": "occupation", "label": "Occupation", "options": ["Salaried", "Self-employed", "Business owner"]}]}
    _, data, _ = s.act(SimTurn(action="use_card", message="", field_label="occupation", field_value="self employed", note=""), form)
    assert data["form"]["occupation"] == "Self-employed"


def test_each_chat_has_its_own_mobile_and_demo_journeys_get_their_start_state():
    from evals.runner.run import DEMO_APPS, Session, session_mobile
    base = {"id": "J01-01", "persona_id": "P01", "language": "hi", "start_state": "S01 Vague need"}
    a, b = Session(base, "http://c", "http://b", "sim", 5), Session(base, "http://c", "http://b", "sim", 5)
    assert a.persona["mobile"] != b.persona["mobile"] and re.fullmatch(r"97\d{8}", a.persona["mobile"])
    assert a.start_setup is None and session_mobile("x") == session_mobile("x")
    s08 = Session({"id": "J32-01", "persona_id": "P22", "language": "hinglish", "start_state": "S08 Resume saved draft"},
                  "http://c", "http://b", "sim", 5)
    assert s08.start_setup["stage"] == "draft" and s08.start_setup["product_id"] == DEMO_APPS["P22"]["product_id"]
    assert s08.persona["app_id"] is None and s08.persona["mobile"] != "9876500002"
    s10 = Session({"id": "J37-01", "persona_id": "P21", "language": "hi", "start_state": "S10 Follow-up after a decision"},
                  "http://c", "http://b", "sim", 5)
    assert s10.start_setup["stage"] == "decided" and s10.start_setup["decision"] == "reject"
    ru = Session({"id": "RU-01", "persona_id": "P21", "language": "hi", "start_state": "S09 Check application status"},
                 "http://c", "http://b", "sim", 5)
    assert ru.persona["mobile"] == "9876500001" and ru.start_setup is None   # RU scenarios use the seeded customer


def test_hands_keep_the_typed_value_when_the_document_differs():
    s = _session()
    card = {"kind": "extracted", "id": "x1", "docLabel": "PAN",
            "fields": [{"key": "fullName", "label": "Name", "value": "HARPPREET GILL", "entered": "Harpreet Gill"},
                       {"key": "pan", "label": "PAN", "value": "ABCDE1234F"}]}
    _, data, wid = s.act(SimTurn(action="use_card", message="", note=""), card)
    assert wid == "x1" and data["extracted"] == {"fullName": "Harpreet Gill", "pan": "ABCDE1234F"}
