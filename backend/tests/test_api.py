import pytest
from sqlalchemy import text

from app.db import SessionLocal
from app.models import AuditEvent, AuditImmutableError

from .conftest import SVC, consent, new_application, submit


def test_customer_api_needs_service_key(client):
    assert client.get("/v1/customers/9876500001/applications").status_code == 401
    assert client.get("/v1/customers/9876500001/applications", headers=SVC).status_code == 200


def test_submit_without_confirm_is_409(client):
    app_id, version = new_application(client, mobile="9000000001")
    r = client.post(f"/v1/applications/{app_id}/submit", headers=SVC, json={"mobile": "9000000001"})
    assert r.status_code == 409


def test_confirm_stale_version_is_409_and_edit_resets_consent(client):
    app_id, version = new_application(client, mobile="9000000002")
    assert client.post(f"/v1/applications/{app_id}/confirm", headers=SVC, json={"version": version + 1, "mobile": "9000000002", "consent": consent(version + 1)}).status_code == 409
    assert client.post(f"/v1/applications/{app_id}/confirm", headers=SVC, json={"version": version, "mobile": "9000000002", "consent": consent(version)}).status_code == 200
    r = client.patch(f"/v1/applications/{app_id}", headers=SVC, json={"sum_assured": 6000000})
    assert r.json()["status"] == "draft" and r.json()["version"] == version + 1
    assert client.post(f"/v1/applications/{app_id}/submit", headers=SVC, json={"mobile": "9000000002"}).status_code == 409


def test_underwriter_approves_and_customer_sees_hindi_message(client, uw):
    app_id, version = new_application(client, mobile="9000000003", session_id="sess-approve")
    view = submit(client, app_id, version, "9000000003")
    assert view["status"] == "UNDER_REVIEW"
    rows = client.get("/v1/staff/queue?tab=unassigned", headers=uw).json()["rows"]
    assert any(r["id"] == app_id for r in rows)
    # Deciding before picking up is refused.
    assert client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw, json={"action": "approve", "note": "ok"}).status_code == 403
    assert client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw).status_code == 200
    r = client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw, json={"action": "approve", "note": "All good"})
    assert r.status_code == 200 and r.json()["status"] == "approved"
    updates = client.get("/v1/chat/sessions/sess-approve/updates", headers=SVC).json()
    assert updates and updates[0]["kind"] == "approved" and "स्वीकृत" in updates[0]["text"]
    assert {p["channel"] for p in updates[0]["previews"]} == {"sms_preview", "whatsapp_preview"}
    # Delivered once only.
    assert client.get("/v1/chat/sessions/sess-approve/updates", headers=SVC).json() == []
    assert client.get(f"/v1/applications/{app_id}/status?mobile=9000000003", headers=SVC).json()["status"] == "APPROVED"


def test_request_info_round_trip(client, uw):
    app_id, version = new_application(client, mobile="9000000004", fields={"conditions": "Diabetes"}, session_id="sess-info")
    submit(client, app_id, version, "9000000004")
    client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw)
    assert client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw,
                       json={"action": "request_info", "note": "need report", "items": []}).status_code == 422
    r = client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw,
                    json={"action": "request_info", "note": "need report", "items": ["medical_report"]})
    assert r.json()["status"] == "awaiting_customer"
    view = client.get(f"/v1/applications/{app_id}/status?mobile=9000000004", headers=SVC).json()
    assert view["status"] == "NEEDS_INFO" and view["infoRequest"]["items"] == ["medical_report"]
    client.post(f"/v1/applications/{app_id}/documents", headers=SVC, json={"mobile": "9000000004", "doc_type": "medical",
                "label": "HbA1c report", "extracted": [{"key": "hba1c", "label": "HbA1c", "value": "6.1", "confidence": 0.9}]})
    back = client.post(f"/v1/applications/{app_id}/reply", headers=SVC, json={"mobile": "9000000004", "text": "Report attached"})
    assert back.json()["status"] == "UNDER_REVIEW"
    d = client.get(f"/v1/staff/applications/{app_id}", headers=uw).json()
    assert d["status"] == "underwriting_done" and len(d["assessments"]) == 2 and d["info_answered"]
    assert any(r["id"] == app_id for r in client.get("/v1/staff/queue?tab=mine", headers=uw).json()["rows"])


def test_override_needs_reason_and_is_flagged(client, uw, admin):
    app_id, version = new_application(client, mobile="9000000005")
    submit(client, app_id, version, "9000000005")
    client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw)
    body = {"action": "reject", "note": "Not comfortable", "reason_code": "other"}
    assert client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw, json=body).status_code == 422
    r = client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw, json={**body, "override_reason": "Field visit found issues"})
    assert r.json()["override"] is True
    events = client.get(f"/v1/staff/audit?entity_id={app_id}", headers=admin).json()["rows"]
    assert "decision.override" in {e["event_type"] for e in events}


def test_only_assignee_can_decide(client, uw, uw2):
    app_id, version = new_application(client, mobile="9000000006")
    submit(client, app_id, version, "9000000006")
    client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw)
    assert client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw2).status_code == 409
    assert client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw2, json={"action": "approve", "note": "x"}).status_code == 403


@pytest.mark.parametrize("method,path", [
    ("post", "/v1/staff/rulesets"), ("get", "/v1/staff/audit"), ("get", "/v1/staff/conversations"),
    ("get", "/v1/staff/admin/users"), ("get", "/v1/staff/evals"),
])
def test_underwriter_cannot_use_admin_routes(client, uw, method, path):
    r = getattr(client, method)(path, headers=uw, **({"json": {"yaml": "rules: []"}} if method == "post" else {}))
    assert r.status_code == 403


def test_staff_routes_need_sign_in(client):
    assert client.get("/v1/staff/queue").status_code == 401
    assert client.get("/v1/staff/queue", headers={"Authorization": "Bearer forged"}).status_code == 401


def test_audit_log_is_append_only(client):
    with SessionLocal() as db:
        ev = db.query(AuditEvent).first()
        ev.event_type = "tampered"
        with pytest.raises(AuditImmutableError):
            db.flush()
        db.rollback()
        with pytest.raises(Exception, match="append-only"):
            db.execute(text("DELETE FROM audit_events"))
        db.rollback()


def test_simulate_then_publish_changes_new_submissions(client, admin):
    live = client.get("/v1/staff/rulesets/live", headers=admin).json()
    new_yaml = live["yaml"].replace("{field: cover_to_income, op: \">\", value: 25}", "{field: cover_to_income, op: \">\", value: 30}")
    assert new_yaml != live["yaml"]
    bad = client.post("/v1/staff/rulesets/validate", headers=admin, json={"yaml": "rules: [{id: X}]"}).json()
    assert bad["ok"] is False
    draft = client.post("/v1/staff/rulesets", headers=admin, json={"yaml": new_yaml, "note": "FIN-01A to 30x"}).json()
    sim = client.post(f"/v1/staff/rulesets/{draft['version']}/simulate", headers=admin, json={"days": 30}).json()
    assert sim["summary"]["changed"] >= 2
    assert all(c["before"] == "refer" and c["after"] == "approve" for c in sim["changed"])
    assert all("UW-FIN-01A" in c["rules_stopped"] for c in sim["changed"])
    client.post(f"/v1/staff/rulesets/{draft['version']}/publish", headers=admin, json={"note": "demo"})
    app_id, version = new_application(client, mobile="9000000007", sum_assured=33600000, fields={"annualIncome": "1200000"})
    submit(client, app_id, version, "9000000007")
    d = client.get(f"/v1/staff/applications/{app_id}", headers=admin).json()
    assert d["assessment"]["ruleset_version"] == draft["version"]
    assert "UW-FIN-01A" not in {t["id"] for t in d["assessment"]["trace"] if t["fired"]}
    # Roll back so other tests see the original rules.
    client.post(f"/v1/staff/rulesets/{live['version']}/publish", headers=admin, json={"note": "rollback"})


def test_queue_kpis_and_detail_shape(client, uw):
    k = client.get("/v1/staff/kpis", headers=uw).json()
    assert k["waiting"] > 0 and "agreement_rate" in k
    rows = client.get("/v1/staff/queue", headers=uw).json()["rows"]
    assert rows and rows[0]["engine_verdict"] in ("approve", "refer", "decline")
    # Cases that arrived in the last hour and are unassigned come first, newest first.
    flags = [r["just_arrived"] for r in rows]
    assert flags == sorted(flags, reverse=True)
    seeded = next(r for r in rows if not r["just_arrived"])
    d = client.get(f"/v1/staff/applications/{seeded['id']}", headers=uw).json()
    assert d["assessment"]["trace"] and d["transcript"] and d["documents"]
    pdf = client.get(f"/v1/staff/applications/{seeded['id']}/pdf", headers=uw)
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"


def test_ai_assist_is_logged(client, uw, admin):
    rows = client.get("/v1/staff/queue", headers=uw).json()["rows"]
    s = client.post(f"/v1/staff/applications/{rows[0]['id']}/ai/summary", headers=uw).json()
    assert s["output"]["bullets"] and s["agent_version"].startswith("uw-assistant")
    dn = client.post(f"/v1/staff/applications/{rows[0]['id']}/ai/draft-note", headers=uw, json={"action": "approve"}).json()
    assert dn["output"]["text"] and dn["output"]["english"]


def test_chat_log_feeds_conversations(client, admin):
    client.post("/v1/chat/log", headers=SVC, json={"session_id": "sess-log", "lang": "hinglish", "user_text": "Term plan chahiye",
                "assistant_text": "Zaroor", "latency_ms": 900, "tool_calls": [{"name": "get_quote", "duration_ms": 120}]})
    conv = client.get("/v1/staff/conversations/sess-log", headers=admin).json()
    assert [i["type"] for i in conv["items"]].count("tool") == 1


def test_chat_log_records_agent_version(client, admin):
    base = {"session_id": "sess-ver", "lang": "hi", "user_text": "नमस्ते", "assistant_text": "नमस्ते"}
    client.post("/v1/chat/log", headers=SVC, json=base)
    assert client.get("/v1/staff/conversations/sess-ver", headers=admin).json()["agent_version"] == "mock-0.1"
    client.post("/v1/chat/log", headers=SVC, json={**base, "agent_version": "disha-advisor v7"})
    assert client.get("/v1/staff/conversations/sess-ver", headers=admin).json()["agent_version"] == "disha-advisor v7"
    rows = client.get("/v1/staff/conversations", headers=admin).json()
    rows = rows["rows"] if isinstance(rows, dict) else rows
    assert any(r["id"] == "sess-ver" and r["agent_version"] == "disha-advisor v7" for r in rows)


def test_chat_state_round_trip_and_key_rules(client):
    assert client.get("/v1/state/session:abc").status_code in (401, 403)
    assert client.get("/v1/state/session:abc", headers=SVC).status_code == 404
    assert client.put("/v1/state/session:abc", headers=SVC, json={"value": {"state": "discover"}}).status_code == 200
    assert client.put("/v1/state/session:abc", headers=SVC, json={"value": {"state": "review"}}).status_code == 200
    assert client.get("/v1/state/session:abc", headers=SVC).json()["value"] == {"state": "review"}
    assert client.put("/v1/state/applications:x", headers=SVC, json={"value": {}}).status_code == 422


def test_retried_create_with_the_same_client_ref_returns_the_same_application(client):
    # Review item M1: the response to a create was lost and the chat server retried with the same key.
    body = {"mobile": "9000000031", "lang": "en", "product_id": "smart-shield-plus", "sum_assured": 10_000_000,
            "term": 30, "premium": 12000, "fields": {"fullName": "Retry Test", "dob": "1992-01-01"},
            "client_ref": "chat-abc:v7"}
    a = client.post("/v1/applications", headers=SVC, json=body).json()
    b = client.post("/v1/applications", headers=SVC, json=body).json()
    assert a["id"] == b["id"] and a["existing"] is False and b["existing"] is True
    other = client.post("/v1/applications", headers=SVC, json={**body, "mobile": "9000000032"})
    assert other.status_code == 409


def test_confirm_needs_tap_evidence_and_records_it_in_the_audit_log(client):
    # Review item H6: consent is evidenced by the customer's tap, stored with the confirmation.
    app_id, version = new_application(client, mobile="9000000033")
    no_tap = client.post(f"/v1/applications/{app_id}/confirm", headers=SVC, json={"version": version, "mobile": "9000000033"})
    assert no_tap.status_code == 422
    wrong = client.post(f"/v1/applications/{app_id}/confirm", headers=SVC,
                        json={"version": version, "mobile": "9000000033", "consent": consent(version + 1)})
    assert wrong.status_code == 409
    ok = client.post(f"/v1/applications/{app_id}/confirm", headers=SVC,
                     json={"version": version, "mobile": "9000000033", "consent": consent(version)})
    assert ok.status_code == 200
    with SessionLocal() as db:
        ev = db.query(AuditEvent).filter_by(entity_id=app_id, event_type="application.confirmed").one()
        assert ev.meta["consent"]["token_hash"] == "a1b2c3d4e5f60718"
        assert ev.meta["consent"]["draft_version"] == version


def test_a_new_case_is_at_the_top_of_the_queue(client, uw):
    # Seeded past-SLA cases used to sort above a case submitted a minute ago (demo rehearsal, 14 Dec).
    from .conftest import new_application, submit
    app_id, version = new_application(client, mobile="9000000301", session_id="sess-new-top")
    submit(client, app_id, version, "9000000301")
    rows = client.get("/v1/staff/queue", headers=uw).json()["rows"]
    assert rows[0]["id"] == app_id and rows[0]["just_arrived"] is True
    assert any(r["sla_breached"] for r in rows[1:])
