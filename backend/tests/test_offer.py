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
    assert view["status"] == "NEEDS_INFO" and view["infoRequest"]["offer"]["sum_assured"] == 9_500_000
    # A plain reply is not an answer to an offer: the customer must accept or decline.
    assert client.post(f"/v1/applications/{app_id}/reply", headers=SVC,
                       json={"mobile": "9000000102", "text": "Haan"}).status_code == 422
    r = client.post(f"/v1/applications/{app_id}/reply", headers=SVC,
                    json={"mobile": "9000000102", "text": "Haan, 95 lakh theek hai", "offer_decision": "accept"})
    assert r.status_code == 200 and r.json()["status"] == "UNDER_REVIEW"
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


def test_declined_offer_returns_case_without_changing_cover(client, uw):
    app_id = _refer_case(client, uw, "9000000105", "sess-offer-5")
    client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw, json={"action": "counter_offer", "note": "25x limit"})
    r = client.post(f"/v1/applications/{app_id}/reply", headers=SVC, json={"mobile": "9000000105", "offer_decision": "decline"})
    assert r.status_code == 200 and r.json()["status"] == "UNDER_REVIEW"
    d = client.get(f"/v1/staff/applications/{app_id}", headers=uw).json()
    assert d["status"] == "underwriting_done" and d["info_request"]["offer_accepted"] is False
    assert "customer.offer_declined" in {e["event_type"] for e in d["audit"]}
    # A declined offer cannot be applied; the original cover stands.
    assert client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw,
                       json={"action": "approve", "note": "x", "apply_offer": True}).status_code == 409
    assert client.get(f"/v1/staff/applications/{app_id}", headers=uw).json()["sum_assured"] == 10_000_000


def test_offer_decision_on_an_info_request_is_refused(client, uw):
    app_id = _refer_case(client, uw, "9000000106", "sess-offer-6")
    client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw,
                json={"action": "request_info", "items": ["income_proof"], "note": "need slip"})
    assert client.post(f"/v1/applications/{app_id}/reply", headers=SVC,
                       json={"mobile": "9000000106", "offer_decision": "accept"}).status_code == 409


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
