from .conftest import SVC, new_application, submit


def _refer_case(client, uw, mobile, session):
    app_id, version = new_application(client, mobile=mobile, fields={"annualIncome": "380000"}, sum_assured=10_000_000,
                                      premium=11800, session_id=session)
    submit(client, app_id, version, mobile)
    client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw)
    return app_id


def test_detail_offers_the_largest_cover_the_rule_allows(client, uw):
    app_id = _refer_case(client, uw, "9000000101", "sess-offer-1")
    d = client.get(f"/v1/staff/applications/{app_id}", headers=uw).json()
    assert d["engine_verdict"] == "refer"
    assert d["offer"] == {"sum_assured": 9_500_000, "premium": 11210, "multiple": 25.0, "rule": "UW-FIN-01A"}
    p = client.post(f"/v1/staff/applications/{app_id}/message-preview", headers=uw, json={"action": "counter_offer"}).json()
    assert "95 lakh" in p["english"] and "स्वीकार" in p["text"]


def test_offer_round_trip_then_approve_at_offered_cover(client, uw):
    app_id = _refer_case(client, uw, "9000000102", "sess-offer-2")
    r = client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw,
                    json={"action": "counter_offer", "note": "Income verified; 25x is the limit"})
    assert r.status_code == 200 and r.json()["status"] == "awaiting_customer"
    view = client.get(f"/v1/applications/{app_id}/status?mobile=9000000102", headers=SVC).json()
    assert view["status"] == "NEEDS_INFO" and view["infoRequest"]["offer"] == {"sumAssured": 9_500_000, "premium": 11210, "previousCover": 10_000_000}
    assert view["infoRequest"]["kind"] == "counter_offer" and "rule" not in str(view["infoRequest"])
    # A free-text reply can't answer an offer; neither can approving it before the customer says yes.
    assert client.post(f"/v1/applications/{app_id}/reply", headers=SVC, json={"mobile": "9000000102", "text": "ok"}).status_code == 409
    r = client.post(f"/v1/applications/{app_id}/offer-response", headers=SVC, json={"mobile": "9000000999", "accept": True})
    assert r.status_code in (403, 404)
    r = client.post(f"/v1/applications/{app_id}/offer-response", headers=SVC, json={"mobile": "9000000102", "accept": True})
    assert r.status_code == 200 and r.json()["status"] == "UNDER_REVIEW"
    # Answered once: a second answer is refused.
    assert client.post(f"/v1/applications/{app_id}/offer-response", headers=SVC,
                       json={"mobile": "9000000102", "accept": False}).status_code == 409
    client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw)
    # Applying an offer to anything but an approval is refused.
    assert client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw,
                       json={"action": "reject", "reason_code": "other", "note": "x", "apply_offer": True}).status_code == 409
    r = client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw,
                    json={"action": "approve", "note": "Customer accepted 95 L", "apply_offer": True})
    assert r.status_code == 200 and r.json()["status"] == "approved"
    d = client.get(f"/v1/staff/applications/{app_id}", headers=uw).json()
    assert d["sum_assured"] == 9_500_000 and d["premium"] == 11210 and d["engine_verdict"] == "approve"
    events = {e["event_type"] for e in d["audit"]}
    assert {"decision.offer_made", "customer.offer_accepted", "application.terms_changed", "decision.approved"} <= events


def test_declined_offer_returns_to_queue_and_cannot_be_applied(client, uw):
    app_id = _refer_case(client, uw, "9000000105", "sess-offer-5")
    client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw, json={"action": "counter_offer", "note": "25x limit"})
    r = client.post(f"/v1/applications/{app_id}/offer-response", headers=SVC, json={"mobile": "9000000105", "accept": False})
    assert r.status_code == 200 and r.json()["infoRequest"] is None
    client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw)
    d = client.get(f"/v1/staff/applications/{app_id}", headers=uw).json()
    assert d["info_request"]["offer_response"] == "declined" and d["info_request"]["answered_at"]
    assert d["sum_assured"] == 10_000_000
    assert client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw,
                       json={"action": "approve", "note": "x", "apply_offer": True}).status_code == 409
    assert "customer.offer_declined" in {e["event_type"] for e in d["audit"]}


def test_offer_response_needs_an_open_offer(client, uw):
    app_id = _refer_case(client, uw, "9000000106", "sess-offer-6")
    client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw,
                json={"action": "request_info", "note": "need ITR", "items": ["income_proof"]})
    assert client.post(f"/v1/applications/{app_id}/offer-response", headers=SVC,
                       json={"mobile": "9000000106", "accept": True}).status_code == 409


def test_no_offer_when_the_flag_is_not_about_cover(client, uw):
    app_id, version = new_application(client, mobile="9000000103", fields={"conditions": "Diabetes"}, session_id="sess-offer-3")
    submit(client, app_id, version, "9000000103")
    client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw)
    assert client.get(f"/v1/staff/applications/{app_id}", headers=uw).json()["offer"] is None
    assert client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw,
                       json={"action": "counter_offer", "note": "x"}).status_code == 409


def test_reassess_on_live_rules(client, uw):
    app_id = _refer_case(client, uw, "9000000104", "sess-offer-4")
    r = client.post(f"/v1/staff/applications/{app_id}/reassess", headers=uw)
    assert r.status_code == 200 and r.json()["verdict"] == "refer"
    d = client.get(f"/v1/staff/applications/{app_id}", headers=uw).json()
    assert d["live_preview"] is None and "assessment.rerun" in {e["event_type"] for e in d["audit"]}


def test_approval_message_names_the_final_cover(client, uw):
    app_id, version = new_application(client, mobile="9000000199", session_id="sess-offer-99")
    submit(client, app_id, version, "9000000199")
    client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw)
    p = client.post(f"/v1/staff/applications/{app_id}/message-preview", headers=uw, json={"action": "approve"}).json()
    assert "lakh)" in p["english"] or "crore)" in p["english"]
