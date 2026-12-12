"""Functional check of the staff-decision loop, through the real HTTP APIs (no LLM, no browser).

Covers: submit -> engine verdict -> pick up -> approve / reject / request info / offer lower cover -> customer
side (status, pending chat updates, returning customer in a new chat) -> customer reply -> back in queue ->
approve with the accepted offer. Also roles, overrides, rules draft/simulate/publish/rollback and the audit log.

Run against a LOCAL backend (it creates applications and publishes a rule set, then restores the old one):

    python scripts/functional_check.py --base http://localhost:8000 --service-key dev-service-key

Uses synthetic data only. Exit code 1 if any check fails.
"""

import argparse
import json
import random
import sys
import urllib.error
import urllib.request
from datetime import date

FAILS: list[str] = []
PASSES = 0


def check(cond: bool, what: str, detail: object = "") -> None:
    global PASSES
    if cond:
        PASSES += 1
        print(f"  ok   {what}")
    else:
        FAILS.append(what)
        print(f"  FAIL {what} {detail}")


class Api:
    def __init__(self, base: str, key: str):
        self.base, self.key = base.rstrip("/"), key

    def req(self, method: str, path: str, body: object = None, token: str | None = None, svc: bool = False):
        h = {"Content-Type": "application/json"}
        if token:
            h["Authorization"] = f"Bearer {token}"
        if svc:
            h["X-Service-Key"] = self.key
        data = json.dumps(body).encode() if body is not None else None
        r = urllib.request.Request(self.base + path, data=data, method=method, headers=h)
        try:
            with urllib.request.urlopen(r, timeout=60) as resp:
                raw = resp.read()
                ct = resp.headers.get("content-type", "")
                return resp.status, (json.loads(raw) if "json" in ct else raw)
        except urllib.error.HTTPError as e:
            raw = e.read()
            try:
                return e.code, json.loads(raw)
            except Exception:
                return e.code, raw


def mobile() -> str:
    return "9" + "".join(random.choice("0123456789") for _ in range(9))


def fields(name: str, income: int, **extra) -> dict:
    f = {"fullName": name, "dob": "1992-04-15", "gender": "Female", "annualIncome": str(income), "height": "165",
         "weight": "60", "occupation": "Salaried - IT", "conditions": "None", "tobacco": "No", "city": "Pune"}
    f.update(extra)
    return f


def income_doc(income: int) -> dict:
    period = date.today().strftime("%b %Y")
    return {"doc_type": "income", "label": "Salary slip (synthetic)", "filename": "slip.jpg", "extracted": [
        {"key": "annualIncome", "label": "Annual income", "value": str(income), "confidence": 0.95},
        {"key": "documentPeriod", "label": "Pay period", "value": period, "confidence": 0.95}]}


def submit(api: Api, mob: str, name: str, *, cover: int, income: int, premium: int, product: str = "smart-shield-plus",
           lang: str = "hi", session: str | None = None, **extra) -> dict:
    st, a = api.req("POST", "/v1/applications", {"mobile": mob, "lang": lang, "session_id": session, "product_id": product,
                    "sum_assured": cover, "term": 30, "premium": premium, "fields": fields(name, income, **extra)}, svc=True)
    assert st == 200, (st, a)
    api.req("POST", f"/v1/applications/{a['id']}/documents", {"mobile": mob, **income_doc(income)}, svc=True)
    st, c = api.req("POST", f"/v1/applications/{a['id']}/confirm", {"version": a["version"], "mobile": mob}, svc=True)
    assert st == 200, (st, c)
    st, s = api.req("POST", f"/v1/applications/{a['id']}/submit", {"mobile": mob}, svc=True)
    assert st == 200, (st, s)
    return s


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8000")
    ap.add_argument("--service-key", default="dev-service-key")
    args = ap.parse_args()
    api = Api(args.base, args.service_key)

    users = {u["name"]: u for u in api.req("GET", "/v1/staff/users")[1]}
    tok = {n: api.req("POST", "/v1/staff/session", {"staff_id": u["id"]})[1]["token"] for n, u in users.items()}
    priya, arjun, kavya = tok["Priya Nair"], tok["Arjun Mehta"], tok["Kavya Rao"]

    def detail(app_id: str, t: str = priya) -> dict:
        return api.req("GET", f"/v1/staff/applications/{app_id}", token=t)[1]

    def decide(app_id: str, t: str = priya, **body):
        return api.req("POST", f"/v1/staff/applications/{app_id}/decision", {"note": "functional check", **body}, token=t)

    print("1. Submit a clean application: engine approves, case waits in the queue")
    m1 = mobile()
    a1 = submit(api, m1, "Test Asha Rao", cover=5_000_000, income=1_200_000, premium=9_000, session="fc-chat-1")
    check(a1["status"] == "UNDER_REVIEW", "customer sees UNDER_REVIEW after submit", a1["status"])
    d1 = detail(a1["id"])
    check(d1["engine_verdict"] == "approve", "engine verdict approve", d1["engine_verdict"])
    check(d1["status"] == "underwriting_done", "status underwriting_done", d1["status"])
    q = api.req("GET", "/v1/staff/queue?tab=unassigned", token=priya)[1]
    check(any(r["id"] == a1["id"] for r in q["rows"]), "case is in the Unassigned queue")

    print("2. Roles: only the assignee decides; others cannot steal; admin can reassign")
    st, _ = decide(a1["id"], action="approve")
    check(st == 403, "deciding before pick-up is refused (403)", st)
    st, _ = api.req("POST", f"/v1/staff/applications/{a1['id']}/pick-up", {}, token=priya)
    check(st == 200 and detail(a1["id"])["status"] == "in_review", "pick-up moves case to in_review")
    st, _ = api.req("POST", f"/v1/staff/applications/{a1['id']}/pick-up", {}, token=arjun)
    check(st == 409, "second underwriter cannot pick up an assigned case (409)", st)
    st, _ = api.req("POST", f"/v1/staff/applications/{a1['id']}/pick-up", {"staff_id": users["Arjun Mehta"]["id"]}, token=priya)
    check(st == 403, "underwriter cannot reassign (403)", st)
    st, _ = api.req("POST", f"/v1/staff/applications/{a1['id']}/pick-up", {"staff_id": users["Arjun Mehta"]["id"]}, token=kavya)
    check(st == 200 and detail(a1["id"])["assignee"]["name"] == "Arjun Mehta", "admin reassigns to Arjun")
    st, _ = decide(a1["id"], action="approve", note=" ", t=arjun)
    check(st == 422, "empty note is refused (422)", st)

    print("3. Approve: DB, customer status, chat update and SMS/WhatsApp previews")
    st, r = decide(a1["id"], t=arjun, action="approve")
    check(st == 200 and r["status"] == "approved", "approve -> approved", (st, r))
    d1 = detail(a1["id"], arjun)
    check(d1["decided_at"] is not None and d1["decisions"][-1]["action"] == "approve", "decision row + decided_at stored")
    check({x["channel"] for x in d1["messages"]} == {"chat", "sms_preview", "whatsapp_preview"}, "chat + SMS + WhatsApp messages stored")
    check(any(e["event_type"] == "decision.approved" for e in d1["audit"]), "audit has decision.approved")
    st, s = api.req("GET", f"/v1/applications/{a1['id']}/status?mobile={m1}", svc=True)
    check(s["status"] == "APPROVED" and s["history"][-1]["status"] == "APPROVED", "customer status APPROVED with history", s.get("history"))
    check(bool(s["lastMessage"]) and a1["id"] in s["lastMessage"], "customer sees the staff message in Hindi")
    st, again = decide(a1["id"], t=arjun, action="reject", reason_code="other")
    check(st == 409, "a decided case cannot be decided again (409)", st)

    print("4. Returning customer: new chat, verified mobile, gets the pending decision once")
    st, ups = api.req("GET", f"/v1/chat/sessions/fc-new-chat-{m1}/updates?mobile={m1}", svc=True)
    check(st == 200 and len(ups) == 1 and ups[0]["kind"] == "approved", "new chat gets the approval via mobile", ups)
    st, ups2 = api.req("GET", f"/v1/chat/sessions/fc-new-chat-{m1}/updates?mobile={m1}", svc=True)
    check(ups2 == [], "update is delivered only once")
    st, lst = api.req("GET", f"/v1/customers/{m1}/applications", svc=True)
    check(len(lst) == 1 and lst[0]["status"] == "APPROVED", "status by mobile lists the decided application")
    st, _ = api.req("GET", f"/v1/applications/{a1['id']}/status?mobile=9000000000", svc=True)
    check(st == 404, "status with the wrong mobile is refused (404)", st)
    st, _ = api.req("GET", f"/v1/applications/{a1['id']}/status?dob=1992-04-15", svc=True)
    check(st == 200, "status by application ID + DOB works", st)

    print("5. Reject with a reason")
    m2 = mobile()
    a2 = submit(api, m2, "Test Kiran Shah", cover=5_000_000, income=1_200_000, premium=9_000, lang="en")
    api.req("POST", f"/v1/staff/applications/{a2['id']}/pick-up", {}, token=priya)
    st, _ = decide(a2["id"], action="reject")
    check(st == 422, "reject without reason is refused (422)", st)
    st, _ = decide(a2["id"], action="reject", reason_code="cover_vs_income")
    check(st == 422, "rejecting an engine-approve without override reason is refused (422)", st)
    st, r = decide(a2["id"], action="reject", reason_code="cover_vs_income", override_reason="functional check override")
    check(st == 200 and r["override"] is True, "reject with override reason stored as override", (st, r))
    s = api.req("GET", f"/v1/applications/{a2['id']}/status?mobile={m2}", svc=True)[1]
    check(s["status"] == "REJECTED" and "could not be approved" in (s["lastMessage"] or ""), "customer sees REJECTED + reason")

    print("6. Request more info -> customer replies -> back in queue -> approve")
    m3 = mobile()
    a3 = submit(api, m3, "Test Meera Iyer", cover=5_000_000, income=1_200_000, premium=9_000, lang="hinglish", session="fc-chat-3")
    api.req("POST", f"/v1/staff/applications/{a3['id']}/pick-up", {}, token=priya)
    st, _ = decide(a3["id"], action="request_info")
    check(st == 422, "request info without items is refused (422)", st)
    st, r = decide(a3["id"], action="request_info", items=["income_proof"])
    check(st == 200 and r["status"] == "awaiting_customer", "request info -> awaiting_customer", (st, r))
    s = api.req("GET", f"/v1/applications/{a3['id']}/status?mobile={m3}", svc=True)[1]
    check(s["status"] == "NEEDS_INFO" and s["infoRequest"]["items"] == ["income_proof"], "customer sees NEEDS_INFO with the item")
    ups = api.req("GET", "/v1/chat/sessions/fc-chat-3/updates", svc=True)[1]
    check(len(ups) == 1 and ups[0]["kind"] == "info_requested", "open chat gets the info request")
    q = api.req("GET", "/v1/staff/queue?tab=awaiting", token=priya)[1]
    check(any(r["id"] == a3["id"] for r in q["rows"]), "case is in the Awaiting customer tab")
    api.req("POST", f"/v1/applications/{a3['id']}/documents", {"mobile": m3, **income_doc(1_200_000)}, svc=True)
    st, s = api.req("POST", f"/v1/applications/{a3['id']}/reply", {"mobile": m3, "text": "Uploaded"}, svc=True)
    check(st == 200 and s["status"] == "UNDER_REVIEW", "customer reply -> UNDER_REVIEW", (st, s))
    d3 = detail(a3["id"])
    check(d3["status"] == "underwriting_done" and d3["info_answered"], "case back in queue, marked answered")
    check(len(d3["assessments"]) == 2, "underwriting re-ran after the reply", len(d3["assessments"]))
    check(d3["assignee"] and d3["assignee"]["name"] == "Priya Nair", "assignee kept after reply")
    st, r = decide(a3["id"], action="approve")
    check(st == 200 and r["status"] == "approved", "assignee can approve straight from the queue", (st, r))

    print("7. Offer a lower cover -> customer accepts -> approve with the offer applied")
    m4 = mobile()
    a4 = submit(api, m4, "Test Rohan Das", cover=10_000_000, income=300_000, premium=14_000, lang="hi")
    d4 = detail(a4["id"])
    check(d4["engine_verdict"] == "refer" and d4["top_rule"] == "UW-FIN-01A", "engine refers on cover-to-income", (d4["engine_verdict"], d4["top_rule"]))
    check(d4["offer"] and d4["offer"]["sum_assured"] == 7_500_000, "offer = 25 x 3 L = 75 L", d4["offer"])
    api.req("POST", f"/v1/staff/applications/{a4['id']}/pick-up", {}, token=priya)
    st, prev = api.req("POST", f"/v1/staff/applications/{a4['id']}/message-preview", {"action": "counter_offer"}, token=priya)
    check(st == 200 and prev["text"] and prev["english"], "offer message preview in Hindi and English")
    st, r = decide(a4["id"], action="counter_offer")
    check(st == 200 and r["status"] == "awaiting_customer", "counter offer -> awaiting_customer", (st, r))
    s = api.req("GET", f"/v1/applications/{a4['id']}/status?mobile={m4}", svc=True)[1]
    check(s["status"] == "NEEDS_INFO" and (s["infoRequest"] or {}).get("offer", {}).get("sumAssured") == 7_500_000,
          "customer view carries the offer", s.get("infoRequest"))
    st, _ = api.req("POST", f"/v1/applications/{a4['id']}/reply", {"mobile": m4, "text": "haan"}, svc=True)
    check(st == 409, "a free-text reply cannot answer an offer (409)", st)
    st, s = api.req("POST", f"/v1/applications/{a4['id']}/offer-response", {"mobile": m4, "accept": True}, svc=True)
    check(st == 200, "customer accepts", st)
    st, r = decide(a4["id"], action="approve", apply_offer=True)
    check(st == 200 and r["status"] == "approved", "approve with apply_offer", (st, r))
    d4 = detail(a4["id"])
    check(d4["sum_assured"] == 7_500_000 and d4["engine_verdict"] == "approve", "cover changed to 75 L and re-assessed approve",
          (d4["sum_assured"], d4["engine_verdict"]))
    s = api.req("GET", f"/v1/applications/{a4['id']}/status?mobile={m4}", svc=True)[1]
    check(s["status"] == "APPROVED" and s["cover"] == 7_500_000, "customer sees APPROVED at 75 L")

    print("8. Override an engine decline")
    m5 = mobile()
    a5 = submit(api, m5, "Test Vijay Kumar", cover=5_000_000, income=1_200_000, premium=9_000, lang="en", conditions="Heart condition")
    d5 = detail(a5["id"])
    check(d5["engine_verdict"] == "decline", "heart condition -> decline", d5["engine_verdict"])
    api.req("POST", f"/v1/staff/applications/{a5['id']}/pick-up", {}, token=priya)
    st, _ = decide(a5["id"], action="approve")
    check(st == 422, "approving a decline needs an override reason (422)", st)
    st, r = decide(a5["id"], action="approve", override_reason="Cardiologist report shows full recovery")
    check(st == 200 and r["override"], "override approve stored")
    d5 = detail(a5["id"])
    check(any(e["event_type"] == "decision.override" for e in d5["audit"]), "audit has decision.override")

    print("9. Rules: underwriter read-only; admin drafts, simulates, publishes; re-assess; roll back")
    st, live = api.req("GET", "/v1/staff/rulesets/live", token=priya)
    check(st == 200, "underwriter can read live rules")
    st, _ = api.req("POST", "/v1/staff/rulesets", {"yaml": live["yaml"], "note": "x"}, token=priya)
    check(st == 403, "underwriter cannot save rules (403)", st)
    st, bad = api.req("POST", "/v1/staff/rulesets/validate", {"yaml": "rules: [ {id: X} ]"}, token=kavya)
    check(st == 200 and bad["ok"] is False, "validator rejects a broken rule set", bad)
    m6 = mobile()
    a6 = submit(api, m6, "Test Neel Shah", cover=8_400_000, income=300_000, premium=12_000, lang="en")  # 28x, under 35
    check(detail(a6["id"])["engine_verdict"] == "refer", "28x income refers on v-live")
    new_yaml = live["yaml"].replace('{field: cover_to_income, op: ">", value: 25}', '{field: cover_to_income, op: ">", value: 30}')
    check(new_yaml != live["yaml"], "edited UW-FIN-01A 25 -> 30")
    st, draft = api.req("POST", "/v1/staff/rulesets", {"yaml": new_yaml, "note": "functional check", "based_on": live["version"]}, token=kavya)
    check(st == 200 and draft["status"] == "draft", "draft saved", (st, draft.get("status") if isinstance(draft, dict) else draft))
    st, sim = api.req("POST", f"/v1/staff/rulesets/{draft['version']}/simulate", {"days": 30}, token=kavya)
    changed = [c for c in sim.get("changed", []) if c.get("id") == a6["id"] or c.get("application_id") == a6["id"]]
    check(st == 200 and changed, "simulator lists the 28x case as changed", sim.get("summary"))
    st, pub = api.req("POST", f"/v1/staff/rulesets/{draft['version']}/publish", {"note": "functional check"}, token=kavya)
    check(st == 200 and pub["status"] == "live", "draft published", pub.get("status"))
    d6 = detail(a6["id"])
    check(d6["live_preview"] and d6["live_preview"]["verdict"] == "approve", "case shows re-assess banner (live would approve)", d6["live_preview"])
    st, ra = api.req("POST", f"/v1/staff/applications/{a6['id']}/reassess", token=priya)
    check(st == 200 and ra["verdict"] == "approve" and ra["ruleset_version"] == draft["version"], "re-assess -> approve on new version", ra)
    st, back = api.req("POST", f"/v1/staff/rulesets/{live['version']}/publish", {"note": "functional check rollback"}, token=kavya)
    st2, now_live = api.req("GET", "/v1/staff/rulesets/live", token=priya)
    check(now_live["version"] == live["version"], "rolled back by republishing the old version", (st, now_live.get("version")))

    print("10. Audit log")
    st, al = api.req("GET", f"/v1/staff/audit?entity_id={a4['id']}", token=kavya)
    types = [r["event_type"] for r in al["rows"]]
    for t in ("application.submitted", "underwriting.assessed", "application.picked_up", "decision.offer_made",
              "customer.offer_accepted", "application.terms_changed", "decision.approved", "customer.notified"):
        check(t in types, f"audit has {t}")
    st, _ = api.req("GET", "/v1/staff/audit", token=priya)
    check(st == 403, "underwriter cannot open the audit log (403)", st)
    st, csv_ = api.req("GET", "/v1/staff/audit?format=csv&limit=5", token=kavya)
    check(st == 200 and isinstance(csv_, bytes) and csv_.startswith(b"id,at"), "CSV export works")

    print(f"\n{PASSES} passed, {len(FAILS)} failed")
    for f in FAILS:
        print("  -", f)
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
