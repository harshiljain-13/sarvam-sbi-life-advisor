"""Returning-customer policy (approved 2026-12-12): change requests are recorded for the underwriter and never edit
the submitted form; the application ID + date of birth lookup locks after 3 wrong tries."""
from .conftest import SVC, new_application, submit


def _submitted(client, mobile, session, **kw):
    app_id, version = new_application(client, mobile=mobile, session_id=session, **kw)
    submit(client, app_id, version, mobile)
    return app_id


def test_change_request_is_recorded_not_applied(client, uw):
    app_id = _submitted(client, "9000000201", "sess-ret-1")
    before = client.get(f"/v1/staff/applications/{app_id}", headers=uw).json()
    r = client.post(f"/v1/applications/{app_id}/change-requests", headers=SVC,
                    json={"mobile": "9000000201", "kind": "cover_or_term", "details": "Raise cover to 75 lakh"})
    assert r.status_code == 200 and r.json()["material"] is True and r.json()["status"] == "open"
    d = client.get(f"/v1/staff/applications/{app_id}", headers=uw).json()
    assert d["sum_assured"] == before["sum_assured"] and d["fields"] == before["fields"]
    assert d["open_change_requests"] == 1 and d["change_requests"][0]["details"] == "Raise cover to 75 lakh"
    assert "customer.change_requested" in {e["event_type"] for e in d["audit"]}
    view = client.get("/v1/customers/9000000201/applications", headers=SVC).json()[0]
    assert view["changeRequests"] == [{"kind": "cover_or_term", "status": "open"}]


def test_change_request_needs_the_owner_and_a_known_kind(client):
    app_id = _submitted(client, "9000000202", "sess-ret-2")
    assert client.post(f"/v1/applications/{app_id}/change-requests", headers=SVC,
                       json={"mobile": "9000000299", "kind": "nominee"}).status_code == 404
    for kind in ("registered_mobile", "withdraw", "anything"):
        assert client.post(f"/v1/applications/{app_id}/change-requests", headers=SVC,
                           json={"mobile": "9000000202", "kind": kind}).status_code == 422


def test_only_the_assignee_or_admin_resolves(client, uw, uw2, admin):
    app_id = _submitted(client, "9000000203", "sess-ret-3")
    cr = client.post(f"/v1/applications/{app_id}/change-requests", headers=SVC,
                     json={"mobile": "9000000203", "kind": "nominee", "details": "Wife instead of father"}).json()
    client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw)
    url = f"/v1/staff/applications/{app_id}/change-requests/{cr['id']}/resolve"
    assert client.post(url, headers=uw2, json={"resolution": "x"}).status_code == 403
    assert client.post(url, headers=uw, json={"resolution": " "}).status_code == 422
    r = client.post(url, headers=uw, json={"resolution": "Nominee updated after KYC call"})
    assert r.status_code == 200 and r.json()["status"] == "resolved" and r.json()["resolved_by"] == "Priya Nair"
    assert client.post(url, headers=admin, json={"resolution": "again"}).status_code == 409


def test_rejected_application_takes_no_change_request(client, uw):
    app_id = _submitted(client, "9000000204", "sess-ret-4", fields={"conditions": "Diabetes"})
    client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw)
    assert client.post(f"/v1/staff/applications/{app_id}/decision", headers=uw,
                       json={"action": "reject", "reason_code": "medical_history", "note": "x"}).status_code == 200
    assert client.post(f"/v1/applications/{app_id}/change-requests", headers=SVC,
                       json={"mobile": "9000000204", "kind": "nominee"}).status_code == 409


def test_id_and_dob_lookup_locks_after_three_wrong_tries(client):
    app_id = _submitted(client, "9000000205", "sess-ret-5")
    url = f"/v1/applications/{app_id}/status"
    assert client.get(url, headers=SVC, params={"dob": "1992-04-10"}).status_code == 200
    assert client.get(url, headers=SVC, params={"dob": "1990-01-01"}).status_code == 404
    assert client.get(url, headers=SVC, params={"dob": "1990-01-02"}).status_code == 404
    assert client.get(url, headers=SVC, params={"dob": "1990-01-03"}).status_code == 423
    # Locked: even the right date of birth is refused for now.
    assert client.get(url, headers=SVC, params={"dob": "1992-04-10"}).status_code == 423


def test_a_right_answer_resets_the_count(client):
    app_id = _submitted(client, "9000000206", "sess-ret-6")
    url = f"/v1/applications/{app_id}/status"
    for _ in range(2):
        assert client.get(url, headers=SVC, params={"dob": "1990-01-01"}).status_code == 404
    assert client.get(url, headers=SVC, params={"dob": "1992-04-10"}).status_code == 200
    assert client.get(url, headers=SVC, params={"dob": "1990-01-01"}).status_code == 404
    assert client.get(url, headers=SVC, params={"dob": "1992-04-10"}).status_code == 200


def test_unknown_ids_count_too(client):
    url = "/v1/applications/SBIL-2026-99999/status"
    codes = [client.get(url, headers=SVC, params={"dob": "1990-01-01"}).status_code for _ in range(3)]
    assert codes == [404, 404, 423]
