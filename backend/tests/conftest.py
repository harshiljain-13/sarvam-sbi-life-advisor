import os
import tempfile

_tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["CHATBOT_SERVICE_KEY"] = "test-key"
os.environ["SESSION_SECRET"] = "test-secret"
os.environ["SEED_ON_START"] = "true"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

SVC = {"X-Service-Key": "test-key"}


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


def sign_in(client, role: str, name: str | None = None) -> dict:
    users = client.get("/v1/staff/users").json()
    u = next(x for x in users if x["role"] == role and (name is None or x["name"] == name))
    tok = client.post("/v1/staff/session", json={"staff_id": u["id"]}).json()["token"]
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="session")
def uw(client):
    return sign_in(client, "underwriter", "Priya Nair")


@pytest.fixture(scope="session")
def uw2(client):
    return sign_in(client, "underwriter", "Arjun Mehta")


@pytest.fixture(scope="session")
def admin(client):
    return sign_in(client, "admin")


def new_application(client, *, mobile="9876543210", lang="hi", fields=None, sum_assured=5000000, premium=9000,
                    product_id="smart-shield-plus", docs=True, session_id="sess-test"):
    base = {"fullName": "Test Kumar", "dob": "1992-04-10", "annualIncome": "1200000", "height": "170", "weight": "68",
            "conditions": "None", "occupation": "Salaried"}
    base.update(fields or {})
    r = client.post("/v1/applications", headers=SVC, json={
        "mobile": mobile, "lang": lang, "session_id": session_id, "product_id": product_id, "sum_assured": sum_assured,
        "term": 30, "premium": premium, "riders": [], "fields": base})
    assert r.status_code == 200, r.text
    app_id = r.json()["id"]
    if docs:
        client.post(f"/v1/applications/{app_id}/documents", headers=SVC, json={
            "mobile": mobile, "doc_type": "income", "label": "Salary slip", "extracted": [
                {"key": "annualIncome", "label": "Annual income", "value": base["annualIncome"], "confidence": 0.9,
                 "customer_value": base["annualIncome"]}]})
    return app_id, r.json()["version"]


def consent(version):
    """Review-card tap evidence, as the chat server sends it with a confirm."""
    return {"tapped_at": "2026-12-12T10:00:00+00:00", "token_hash": "a1b2c3d4e5f60718", "draft_version": version}


def submit(client, app_id, version, mobile="9876543210"):
    assert client.post(f"/v1/applications/{app_id}/confirm", headers=SVC, json={"version": version, "mobile": mobile, "consent": consent(version)}).status_code == 200
    r = client.post(f"/v1/applications/{app_id}/submit", headers=SVC, json={"mobile": mobile})
    assert r.status_code == 200, r.text
    return r.json()
