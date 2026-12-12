"""End-to-end underwriting journeys (evals/underwriting/journeys.yaml): each one goes draft -> documents -> confirm ->
submit -> engine -> staff queue, and the staff flows go on to the underwriter's action and what the customer sees."""
from datetime import date
from pathlib import Path

import pytest
import yaml

from .conftest import SVC, consent

SPEC = yaml.safe_load((Path(__file__).resolve().parents[2] / "evals" / "underwriting" / "journeys.yaml").read_text())
DEFAULTS = SPEC["defaults"]
JOURNEYS = {j["id"]: {**DEFAULTS, **j} for j in SPEC["journeys"]}


def _dob(age: int) -> str:
    t = date.today()
    return date(t.year - age, 1, 1).isoformat() if (t.month, t.day) > (1, 1) else date(t.year - age - 1, 1, 1).isoformat()


def _month(months_old: int) -> str:
    t = date.today()
    i = t.year * 12 + t.month - 1 - months_old
    return f"{i // 12}-{i % 12 + 1:02d}"


def _latest_ay() -> int:
    t = date.today()
    return t.year if (t.month, t.day) >= (6, 15) else t.year - 1


def create(client, j: dict, n: int) -> str:
    mobile = f"95{n:08d}"
    fields = {"fullName": j["name"], "dob": _dob(j["age"]), "annualIncome": str(j["income"]),
              "height": str(j["height"]), "weight": "" if j["weight"] is None else str(j["weight"]),
              "conditions": j["conditions"], "occupation": j["occupation"]}
    if j.get("conditions_other"):
        fields["conditionsOther"] = j["conditions_other"]
    if j.get("occupation_other"):
        fields["occupationOther"] = j["occupation_other"]
    r = client.post("/v1/applications", headers=SVC, json={
        "mobile": mobile, "lang": j["lang"], "session_id": f"sess-{j['id']}-{n}", "product_id": j["product"],
        "sum_assured": j["cover"], "term": 20, "premium": j["premium"], "riders": [], "fields": fields})
    assert r.status_code == 200, r.text
    app_id, version = r.json()["id"], r.json()["version"]
    if j.get("typed_age"):
        # The PAN's date of birth is on the form; the customer typed a different age in the chat.
        client.post(f"/v1/applications/{app_id}/documents", headers=SVC, json={
            "mobile": mobile, "doc_type": "id", "label": "PAN card", "extracted": [
                {"key": "dob", "label": "Date of birth", "value": _dob(j["age"]), "confidence": 0.95,
                 "customer_value": _dob(j["typed_age"])}]})
    if not j.get("no_income_proof"):
        doc_income = j.get("slip_income") or j["income"]
        extracted = [{"key": "annualIncome", "label": "Annual income", "value": str(doc_income), "confidence": 0.92,
                      "customer_value": str(j["income"])}]
        if j.get("slip_months_old") is not None:
            extracted.append({"key": "documentPeriod", "label": "Pay month", "value": _month(j["slip_months_old"]), "confidence": 0.9})
        if j.get("form16_ay_behind") is not None:
            ay = _latest_ay() - j["form16_ay_behind"]
            extracted.append({"key": "assessmentYear", "label": "Assessment year", "value": f"{ay}-{(ay + 1) % 100:02d}", "confidence": 0.9})
        label = "Form 16" if j.get("form16_ay_behind") is not None else "Salary slip"
        client.post(f"/v1/applications/{app_id}/documents", headers=SVC,
                    json={"mobile": mobile, "doc_type": "income", "label": label, "extracted": extracted})
    assert client.post(f"/v1/applications/{app_id}/confirm", headers=SVC, json={"version": version, "mobile": mobile, "consent": consent(version)}).status_code == 200
    r = client.post(f"/v1/applications/{app_id}/submit", headers=SVC, json={"mobile": mobile})
    assert r.status_code == 200, r.text
    return app_id


@pytest.mark.parametrize("jid", list(JOURNEYS))
def test_journey(client, uw, jid):
    j = JOURNEYS[jid]
    app_id = create(client, j, list(JOURNEYS).index(jid) + 1)
    d = client.get(f"/v1/staff/applications/{app_id}", headers=uw).json()
    fired = sorted(t["id"] for t in d["assessment"]["trace"] if t["fired"])
    assert (d["engine_verdict"], fired) == (j["expect"], sorted(j["rules"])), f"{jid}: {j.get('note', '')}"
    # Every application waits for a person: the engine only recommends. The customer sees "under review".
    assert d["status"] == "underwriting_done"
    view = client.get(f"/v1/customers/{_mobile(jid)}/applications", headers=SVC).json()
    assert view[0]["status"] == "UNDER_REVIEW" and "engine_verdict" not in view[0]


def _mobile(jid: str) -> str:
    return f"95{list(JOURNEYS).index(jid) + 1:08d}"


FLOWS = {f["id"]: f for f in SPEC["staff_flows"]}


@pytest.mark.parametrize("fid", list(FLOWS))
def test_staff_flow(client, uw, fid):
    f = FLOWS[fid]
    j = JOURNEYS[f["from"]]
    n = 100 + list(FLOWS).index(fid)
    app_id = create(client, j, n)
    mobile = f"95{n:08d}"
    assert client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw).status_code == 200
    url = f"/v1/staff/applications/{app_id}/decision"
    if f["action"] == "request_info":
        assert client.post(url, headers=uw, json={"action": "request_info", "note": "need income proof",
                                                  "items": ["income_proof"]}).status_code == 200
        v = client.get(f"/v1/customers/{mobile}/applications", headers=SVC).json()[0]
        assert v["status"] == "NEEDS_INFO" and v["infoRequest"]["items"] == ["income_proof"]
        client.post(f"/v1/applications/{app_id}/documents", headers=SVC, json={
            "mobile": mobile, "doc_type": "income", "label": "Salary slip", "extracted": [
                {"key": "annualIncome", "label": "Annual income", "value": str(j["income"]), "confidence": 0.93},
                {"key": "documentPeriod", "label": "Pay month", "value": _month(1), "confidence": 0.9}]})
        assert client.post(f"/v1/applications/{app_id}/reply", headers=SVC, json={"mobile": mobile, "text": "Uploaded"}).status_code == 200
        client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw)
        d = client.get(f"/v1/staff/applications/{app_id}", headers=uw).json()
        assert d["engine_verdict"] == "approve"  # the new proof cleared UW-DOC-02
        assert client.post(url, headers=uw, json={"action": "approve", "note": "Proof received"}).status_code == 200
    elif f["action"] == "counter_offer":
        assert client.post(url, headers=uw, json={"action": "counter_offer", "note": "25x is the limit"}).status_code == 200
        v = client.get(f"/v1/customers/{mobile}/applications", headers=SVC).json()[0]
        offer = v["infoRequest"]["offer"]
        assert v["infoRequest"]["kind"] == "counter_offer" and offer["sumAssured"] < j["cover"]
        assert client.post(f"/v1/applications/{app_id}/offer-response", headers=SVC,
                           json={"mobile": mobile, "accept": True}).status_code == 200
        client.post(f"/v1/staff/applications/{app_id}/pick-up", headers=uw)
        assert client.post(url, headers=uw, json={"action": "approve", "note": "Accepted", "apply_offer": True}).status_code == 200
        assert client.get(f"/v1/staff/applications/{app_id}", headers=uw).json()["sum_assured"] == offer["sumAssured"]
    else:
        body = {"action": f["action"], "note": "Reviewed", "reason_code": f.get("reason_code")}
        if f.get("override"):
            assert client.post(url, headers=uw, json=body).status_code == 422  # no override reason
            body["override_reason"] = "Reviewed the evidence; documented exception for the demo"
        r = client.post(url, headers=uw, json=body)
        assert r.status_code == 200 and r.json()["override"] is bool(f.get("override"))
    v = client.get(f"/v1/customers/{mobile}/applications", headers=SVC).json()[0]
    assert v["status"] == f["customer_sees"] and v["lastMessage"]
