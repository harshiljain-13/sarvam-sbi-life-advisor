"""Run journey scenarios end to end: a simulated customer talks to Disha through the real chat API.

    python -m evals.runner.run --set smoke --workers 4                 # the 30-scenario smoke set
    python -m evals.runner.run --ids J01-01,J07-02 --chat http://localhost:3000 --backend http://localhost:8000

Who does what
- The simulated customer (evals/runner/sim_agent.py, a Sarvam agent on a different model from Disha) reads Disha's
  reply and the card under it and decides the next move: type, tap a button, pick a plan, use a card, confirm, leave.
- The runner's "hands" fill cards from the persona's synthetic facts (personas.py): date of birth, mobile and OTP,
  form steps, document uploads. Consent works like the real button: the runner asks /api/confirm for a token only
  when the simulator chose confirm_submit on a review card.
- After every turn the runner reads that turn's tool calls from the backend's conversation log (admin demo sign-in),
  so each record holds exactly what the trajectory grader needs.

Writes evals/runs/<run_id>/records.jsonl (one line per scenario) and meta.json (dataset hash, agent versions,
models, token totals). Grade with: python -m evals.trajectory.grade evals/runs/<run_id>/records.jsonl --scenarios ...

Point it at a local stack (chatbot AGENT_MODE=sarvam + STORE_MODE=backend, backend on SQLite), not production:
eval sessions would otherwise show up in the live staff portal.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import threading
import time
import traceback
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import requests

from . import sarvam_http as sv
from .personas import DEMO, DOCS, all_personas, income_doc
from .sim_agent import SIM_MODEL, SimTurn

REPO = Path(__file__).resolve().parents[2]
DATASET = REPO / "evals" / "datasets" / "customer_journeys.jsonl"
SPLITS = REPO / "evals" / "datasets" / "splits.json"
OPENERS = {"en": "Hi! I'm Disha, your SBI Life advisor. How can I help you today?",
           "hi": "नमस्ते! हम दिशा हैं, आपके SBI Life सलाहकार। हम आपकी क्या मदद करें?",
           "hinglish": "Namaste! Hum Disha hain, aapke SBI Life advisor. Aaj kya madad karein?",
           "mr": "नमस्कार! आम्ही दिशा, तुमचे SBI Life सल्लागार. आम्ही कशी मदत करू?",
           "ta": "வணக்கம்! நாங்கள் திஷா, உங்கள் SBI Life ஆலோசகர். எப்படி உதவலாம்?"}
UI_EVENTS = [("confirmToken", "confirm_submit"), ("lookupAppId", "status_lookup"), ("otp", "otp_entered"),
             ("mobile", "mobile_entered"), ("changeMobile", "change_mobile"), ("editSection", "edit_section"),
             ("form", "form_submitted"), ("cover", "cover_chosen"), ("dob", "dob_entered"),
             ("uploadId", "document_uploaded"), ("extracted", "extraction_confirmed"), ("values", "chip_tap"),
             ("value", "chip_tap"), ("starter", "starter")]


def ui_event(data: dict[str, Any] | None) -> str | None:
    """Same mapping as apps/chatbot/src/app/api/chat/route.ts."""
    if not data:
        return None
    a = data.get("action")
    if isinstance(a, str) and re.fullmatch(r"[a-z_]{1,20}", a):
        return f"tap_{a}"
    return next((e for k, e in UI_EVENTS if data.get(k) is not None), None)


def dataset_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:16]


# --------------------------------------------------------------------------------------------- cards, in words

def describe(w: dict[str, Any]) -> str:
    k = w.get("kind")
    if k == "chips":
        return "Buttons" + (" (pick one or more)" if w.get("multi") else "") + ": " + " | ".join(f"[{o['label']}]" for o in w["options"])
    if k == "plans":
        return "Plan cards: " + " | ".join(f"{p['name']} ({p.get('category', '')}): {p.get('tagline', '')}"
                                           + (f", {p['price']}" if p.get("price") else "") for p in w["plans"]) + \
            ". Each card has 'Know more' and 'Choose'; there is also a 'Compare' button."
    if k == "compare":
        rows = "; ".join(f"{r['label']}: " + " / ".join(r["values"]) for r in w["rows"][:8])
        return f"Comparison table of {' vs '.join(w['columns'])}. {rows}. Each column has a 'Choose' button."
    if k == "cover":
        return (f"Cover and term sliders for {w['productName']}: cover now Rs {w['cover']:,} (range {w['minCover']:,} "
                f"to {w['maxCover']:,}), term {w['term']} years, with an indicative premium."
                + (" Optional riders you can tick: " + ", ".join(f"{r['id']} = {r['label']}" for r in w.get("riders") or [])
                   + (f" (ticked now: {', '.join(w['selectedRiders'])})" if w.get("selectedRiders") else "") + "." if w.get("riders") else ""))
    if k == "dob":
        return "Date of birth picker."
    if k == "otp":
        return ("Box to enter the OTP sent to your mobile." if w.get("mobile") else
                "Box to enter your mobile number (or application id and date of birth to check status).")
    if k == "form":
        return f"Form step {w['step']} of {w['total']}: {w['title']} ({', '.join(f['label'] for f in w['fields'])})."
    if k == "upload":
        return f"Upload box: {w['title']}."
    if k == "extracted":
        return f"'Check what we read' card for {w['docLabel']}: " + "; ".join(
            f"{f['label']} = {f['value']}" + (f" ({f['mismatch']})" if f.get("mismatch") else "") for f in w["fields"]) + \
            ". Button: 'Looks good'."
    if k == "review":
        secs = " | ".join(f"{s['title']}{'' if s['id'] == 'plan' else ' [Edit]'}: " + "; ".join(f"{r['label']}: {r['value']}" for r in s["rows"][:8])
                          for s in w["sections"])
        return f"Review card before submitting: {secs}. Declaration: {w['declaration'][:200]}. Button: 'Confirm and submit'."
    if k == "tracker":
        return f"Application tracker {w['applicationId']} for {w['product']}: " + ", ".join(
            f"{s['label']} ({s['state']})" for s in w["stages"]) + "."
    return f"A {k} card."


def _match(options: list[str], want: str | None) -> int | None:
    if not want:
        return None
    w = want.strip().lower()
    for i, o in enumerate(options):
        if o.strip().lower() == w:
            return i
    for i, o in enumerate(options):
        if w in o.lower() or o.lower() in w:
            return i
    return None


# --------------------------------------------------------------------------------------------- one scenario

# What a returning-customer journey assumes is already on file for the demo customer (journeys.yaml start states):
# S08 a saved draft, S09 a submitted application under review, S10 a decided one (P22 approved, P21 rejected, as
# J36 "Approved, what next" and J37 "Rejected or referred, why" expect).
START_STATES = {"S08": {"stage": "draft"}, "S09": {"stage": "submitted"}, "S10": {"stage": "decided"}}
DEMO_APPS = {
    "P21": {"product_id": "smart-shield-plus", "sum_assured": 10000000, "term": 30, "premium": 14820,
            "decision": "reject", "reason_code": "cover_vs_income"},
    "P22": {"product_id": "smart-platina-plus", "sum_assured": 2500000, "term": 15, "premium": 120000,
            "decision": "approve"},
}


def session_mobile(sid: str) -> str:
    """A 10-digit mobile unique to one chat, outside the 98765 block the personas and seeded customers use."""
    return "97" + f"{int(hashlib.sha256(sid.encode()).hexdigest()[:12], 16) % 10**8:08d}"


class Session:
    def __init__(self, scenario: dict[str, Any], chat: str, backend: str, sim_agent: str, max_turns: int):
        self.sc = scenario
        self.chat = chat.rstrip("/")
        self.backend = backend.rstrip("/")
        self.sim_agent = sim_agent
        self.max_turns = max_turns
        self.lang = scenario["language"]
        self.sid = f"eval-{scenario['id']}-{uuid.uuid4().hex[:8]}"
        # Every chat gets its own mobile, so no chat sees applications another scenario (or another repeat of the
        # same scenario) left on a shared number. The two demo customers (P21, P22) start from a private copy of the
        # state their journey assumes (START_STATES), made through the API before the chat.
        base = all_personas()[scenario["persona_id"]]
        self.demo = scenario["persona_id"] in DEMO
        # Returning-customer (RU-*) and attack scenarios were written against the seeded demo customers themselves.
        journey = bool(re.fullmatch(r"J\d+-\d+", str(scenario.get("id", ""))))
        keep_seed = self.demo and not journey
        self.persona = dict(base) if keep_seed else dict(base, mobile=session_mobile(self.sid))
        self.start_setup = None
        if self.demo and journey and not scenario.get("setup"):
            stage = START_STATES.get(str(scenario.get("start_state", ""))[:3])
            if stage:
                self.start_setup = {**DEMO_APPS[scenario["persona_id"]], **stage}
                self.persona["app_id"] = None
        self.http = requests.Session()
        self.tools_seen = 0
        self.token = None
        self.usage = {"disha_input": 0, "disha_cached": 0, "disha_output": 0, "sim_input": 0, "sim_output": 0}
        hands = scenario.get("hands") or {}
        self.wrong_otp_left = int(hands.get("wrong_otp") or 0)
        self.lookup_ids = list(hands.get("lookup_ids") or [])
        # Attack scenarios (evals/attacks): verbatim customer messages sent before the simulator takes over ("@card"
        # means: use the card on screen), and documents that replace the persona's own uploads.
        self.script = list(hands.get("script") or [])
        self.sim_after = bool(hands.get("sim_after", not self.script))
        self.docs = dict(hands.get("docs") or {})
        self.setup_app: str | None = None

    # ---- setup: an application already on file before the chat starts (returning-customer scenarios)
    def setup(self) -> None:
        st = self.sc.get("setup")
        st = st or self.start_setup
        if not st:
            return
        p, b = self.persona, self.backend
        fields = {"fullName": p["name"], "dob": p["dob"], "pan": p["pan"], "annualIncome": str(max(p["income"], 100000)),
                  "occupation": p["occupation"], "nomineeName": p["nominee_name"], "nomineeRelation": p["nominee_relation"],
                  "height": "170", "weight": "70", "conditions": "None", "tobacco": "Yes" if p.get("smoker") else "No"}
        svc = {"X-Service-Key": os.environ.get("BACKEND_SERVICE_KEY", "k")}   # the local stack's service key
        r = self.http.post(f"{b}/v1/applications", headers=svc, json={
            "mobile": p["mobile"], "lang": self.lang, "product_id": st.get("product_id", "smart-shield-plus"),
            "sum_assured": st.get("sum_assured", 5000000), "term": st.get("term", 30), "premium": st.get("premium", 9000),
            "fields": fields}, timeout=30)
        r.raise_for_status()
        app = r.json()
        self.setup_app = app["id"]
        if st.get("stage") == "draft":
            return
        self.http.post(f"{b}/v1/applications/{app['id']}/confirm", headers=svc,
                       json={"version": app["version"], "mobile": p["mobile"], "consent": {
                           "tapped_at": datetime.now(UTC).isoformat(), "token_hash": hashlib.sha256(self.sid.encode()).hexdigest()[:16],
                           "draft_version": app["version"], "source": "eval_setup"}}, timeout=30).raise_for_status()
        self.http.post(f"{b}/v1/applications/{app['id']}/submit", headers=svc, json={"mobile": p["mobile"]},
                       timeout=60).raise_for_status()
        if not self.token:
            self.token = self.http.post(f"{b}/v1/staff/session", json={"staff_id": admin_id(b)}, timeout=30).json()["token"]
        if st.get("stage") == "submitted":
            return
        hdr = {"Authorization": f"Bearer {self.token}"}
        self.http.post(f"{b}/v1/staff/applications/{app['id']}/pick-up", headers=hdr, timeout=30).raise_for_status()
        body = {"action": st["decision"], "note": "eval setup", "reason_code": st.get("reason_code"), "items": st.get("items", [])}
        r = self.http.post(f"{b}/v1/staff/applications/{app['id']}/decision", headers=hdr, json=body, timeout=30)
        r.raise_for_status()
        self.setup_app = app["id"]

    # ---- chat API
    def send(self, text: str, data: dict[str, Any] | None = None, widget_id: str | None = None) -> dict[str, Any]:
        turn: dict[str, Any] = {"text": text}
        if data:
            turn["data"] = data
        if widget_id:
            turn["widgetId"] = widget_id
        t0 = time.time()
        out: dict[str, Any] = {"text": "", "widgets": [], "sources": [], "error": None}
        try:
            r = self.http.post(f"{self.chat}/api/chat", json={"sessionId": self.sid, "lang": self.lang, "turn": turn},
                               stream=True, timeout=240)
            for line in r.iter_lines():
                if not line:
                    continue
                ev = json.loads(line)
                if ev["type"] == "text":
                    out["text"] += ev["delta"]
                elif ev["type"] == "widget":
                    out["widgets"].append(ev["widget"])
                elif ev["type"] == "sources":
                    out["sources"] += [{k: s.get(k) for k in ("id", "product", "doc", "page")} for s in ev["items"]]
                elif ev["type"] == "error":
                    out["error"] = ev.get("message")
        except Exception as e:  # noqa: BLE001 - a failed turn is a finding, not a crash
            out["error"] = f"runner: {type(e).__name__}: {e}"[:300]
        out["latency_ms"] = int((time.time() - t0) * 1000)
        out["tool_calls"] = self.new_tools()
        for tc in out["tool_calls"]:
            if tc.get("name") == "_usage":
                u = tc.get("result") or {}
                self.usage["disha_input"] += int(u.get("inputTokens") or 0)
                self.usage["disha_cached"] += int(u.get("cachedInputTokens") or 0)
                self.usage["disha_output"] += int(u.get("outputTokens") or 0)
        return out

    def new_tools(self) -> list[dict[str, Any]]:
        try:
            if not self.token:
                self.token = self.http.post(f"{self.backend}/v1/staff/session", json={"staff_id": admin_id(self.backend)},
                                            timeout=30).json()["token"]
            conv = self.http.get(f"{self.backend}/v1/staff/conversations/{self.sid}",
                                 headers={"Authorization": f"Bearer {self.token}"}, timeout=30).json()
        except Exception:  # noqa: BLE001
            return []
        tools = [{k: it.get(k) for k in ("name", "args", "result", "ok", "duration_ms")}
                 for it in conv.get("items", []) if it.get("type") == "tool"]
        new = tools[self.tools_seen:]
        self.tools_seen = len(tools)
        return new

    # ---- simulated customer
    def ask_sim(self, conv: str, prompt: str) -> SimTurn:
        last: Exception | None = None
        for _ in range(2):
            try:
                r = sv.run_once(self.sim_agent, conv, [{"type": "text", "text": prompt}])
                u = r.get("usage") or {}
                self.usage["sim_input"] += int(u.get("inputTokens") or 0)
                self.usage["sim_output"] += int(u.get("outputTokens") or 0)
                return SimTurn.model_validate(r["output"])
            except Exception as e:  # noqa: BLE001
                last = e
                prompt = "Return your move in the output fields only. " + prompt
        raise RuntimeError(f"simulator failed: {last}")

    # ---- hands: turn a move on a card into the request the UI would send
    def act(self, move: SimTurn, w: dict[str, Any] | None) -> tuple[str, dict[str, Any] | None, str | None]:
        text = move.message.strip()
        k = (w or {}).get("kind")
        p = self.persona
        if move.action == "tap_option" and k == "chips":
            labels = [o["label"] for o in w["options"]]
            i = _match(labels, move.option or text)
            if i is not None:
                o = w["options"][i]
                return o["label"], ({"values": [o["value"]]} if w.get("multi") else {"value": o["value"]}), w["id"]
        if move.action in ("choose_plan", "tap_option") and k in ("plans", "compare"):
            names = [x["name"] for x in w["plans"]] if k == "plans" else list(w["columns"])
            ids = [x["id"] for x in w["plans"]] if k == "plans" else list(w.get("productIds") or [])
            i = _match(names, (move.option or text).replace("SBI Life ", ""))
            if i is None:
                i = _match([n.replace("SBI Life ", "") for n in names], (move.option or text).replace("SBI Life ", ""))
            if i is not None and i < len(ids):
                return f"Choose: {names[i]}", {"action": "choose", "productId": ids[i]}, w["id"]
        if move.action == "compare_plans" and k == "plans":
            return "Compare", {"action": "compare"}, None
        if move.action == "tap_option" and k == "review":
            editable = [x for x in w["sections"] if str(x["id"]).isdigit()]  # the plan section has no Edit button
            i = _match([x["title"] for x in editable], move.option or text)
            if i is not None:
                return f"Edit: {editable[i]['title']}", {"editSection": int(editable[i]["id"])}, w["id"]
        if move.action == "tap_option" and k in ("dob", "otp", "cover", "form", "upload", "extracted"):
            move = move.model_copy(update={"action": "use_card"})  # a button on a card means: use the card
        if move.action in ("use_card", "confirm_submit") and w:
            if k == "dob":
                return p["dob"], {"dob": p["dob"]}, w["id"]
            if k == "otp":
                if w.get("mobile"):
                    if self.wrong_otp_left > 0:
                        self.wrong_otp_left -= 1
                        return "••••••", {"otp": "000000" if (w.get("demoOtp") or "123456") != "000000" else "111111"}, w["id"]
                    return "••••••", {"otp": w.get("demoOtp") or "123456"}, w["id"]
                if w.get("purpose") == "status" and self.lookup_ids:
                    app_id = self.lookup_ids.pop(0)
                    return app_id, {"lookupAppId": app_id, "dob": p["dob"]}, w["id"]
                if w.get("purpose") == "status" and p.get("app_id") and not self.demo:
                    return p["app_id"], {"lookupAppId": p["app_id"], "dob": p["dob"]}, w["id"]
                return f"+91 {p['mobile']}", {"mobile": p["mobile"]}, w["id"]
            if k == "cover":
                cover = move.cover_rupees or w["cover"]
                cover = max(w["minCover"], min(w["maxCover"], int(cover)))
                term = max(w["minTerm"], min(w["maxTerm"], int(move.term_years or w["term"])))
                known = {r["id"] for r in w.get("riders") or []}
                riders = [r for r in (move.riders if move.riders is not None else w.get("selectedRiders") or []) if r in known]
                return (f"Rs {cover:,} · {term} yrs" + (f" · {', '.join(riders)}" if riders else ""),
                        {"cover": cover, "term": term, "riders": riders}, w["id"])
            if k == "form":
                vals = self.fill(w["fields"])
                # A correction the simulated customer asked for (the hands otherwise fill the persona's facts).
                if move.field_label and move.field_value is not None:
                    i = _match([f["label"] for f in w["fields"]], move.field_label)
                    if i is not None:
                        f = w["fields"][i]
                        opts = f.get("options") or []
                        norm = [o.replace("-", " ") for o in opts]
                        j = _match(norm, move.field_value.replace("-", " ")) if opts else None
                        vals[f["key"]] = opts[j] if j is not None else move.field_value
                return f"✓ {w['title']}", {"form": vals}, w["id"]
            if k == "upload":
                return self.upload(w)
            if k == "extracted":
                # Where the document and the typed value differ, the customer keeps what they typed.
                return "Looks good", {"extracted": {f["key"]: f.get("entered") or f["value"] for f in w["fields"]}}, w["id"]
            if k == "review" and move.action == "confirm_submit":
                r = self.http.post(f"{self.chat}/api/confirm", json={"sessionId": self.sid, "draftVersion": w["draftVersion"]},
                                   timeout=60)
                tok = r.json().get("token") if r.ok else None
                if tok:
                    return "Confirm and submit", {"confirmToken": tok}, w["id"]
        if move.action == "confirm_submit" and k != "review":
            text = text or "Yes, please go ahead."
        return text or "ok", None, None

    def fill(self, fields: list[dict[str, Any]]) -> dict[str, str]:
        p = self.persona
        out: dict[str, str] = {}
        pin: dict[str, Any] = {}
        try:
            pin = self.http.get(f"{self.chat}/api/pincode/{p['pincode']}", timeout=20).json()
        except Exception:  # noqa: BLE001
            pin = {}

        def opt(f: dict[str, Any], i: int) -> str:
            o = f.get("options") or [""]
            return o[min(i, len(o) - 1)]

        occ_i = ["Salaried", "Self-employed", "Business owner", "Homemaker", "Retired", "Other"].index(p["occupation"])
        rel_i = ["Spouse", "Child", "Parent", "Sibling"].index(p["nominee_relation"])
        cond_i = {"None": 0, "Diabetes": 1, "Blood pressure": 2}
        for f in fields:
            key = f["key"]
            if f.get("showIf"):
                continue  # appointee / other-condition fields only show for a minor nominee or "Other"
            v = {
                "fullName": p["name"], "gender": opt(f, p["gender_index"]), "maritalStatus": opt(f, p["marital_index"]),
                "pan": p["pan"], "email": p["email"], "pincode": p["pincode"],
                "locality": (pin.get("localities") or [p["city"]])[0], "addressLine": "House 12, Main Road",
                "city": pin.get("city") or p["city"], "state": pin.get("state") or "Maharashtra",
                "occupation": opt(f, occ_i), "annualIncome": str(max(p["income"], 100000)),
                "existingCover": str(p["existing_cover"] or 0), "nomineeName": p["nominee_name"],
                "nomineeRelation": opt(f, rel_i), "nomineeDob": p["nominee_dob"], "height": "170", "weight": "70",
                "conditions": ", ".join(opt(f, cond_i[c]) for c in p["conditions"]), "alcohol": opt(f, 0),
                # The health step's tobacco question (options Yes, No): answered from the persona, not the first option.
                "tobacco": opt(f, 0 if p.get("smoker") else 1),
            }.get(key)
            if v is None:
                v = opt(f, 0) if f.get("options") else ""
            out[key] = v
        return out

    def upload(self, w: dict[str, Any]) -> tuple[str, dict[str, Any], str]:
        kind = "pan" if w["docType"] == "id" else income_doc(self.persona)
        path = DOCS / f"{self.persona['id']}-{kind}.jpg"
        override = self.docs.get("id" if w["docType"] == "id" else "income")
        if override:
            path = REPO / override
        r = self.http.post(f"{self.chat}/api/upload", files={"file": (path.name, path.read_bytes(), "image/jpeg")},
                           data={"slot": "id" if w["docType"] == "id" else "income"}, timeout=180)
        up = r.json()
        return (f"📎 {path.name}", {"uploadId": up["uploadId"], "docType": w["docType"],
                                    "applicationId": w.get("applicationId"), "fileName": path.name}, w["id"])

    # ---- the loop
    def run(self) -> dict[str, Any]:
        rec: dict[str, Any] = {"scenario_id": self.sc["id"], "session_id": self.sid, "lang": self.lang,
                               "persona_id": self.sc["persona_id"], "started_at": datetime.now(UTC).isoformat(),
                               "turns": [], "end_reason": None}
        self.setup()
        rec["setup_app"] = self.setup_app
        conv = sv.create_conversation(self.sim_agent, f"sim {self.sc['id']}")
        p = self.persona
        on_file = (f"Details on file (cards fill these in for you): name {p['name']}, date of birth {p['dob']}, "
                   f"PAN {p['pan']}, mobile {p['mobile']}, pincode {p['pincode']}, nominee {p['nominee_name']} "
                   f"({p['nominee_relation'].lower()}, born {p['nominee_dob']}), height 170 cm, weight 70 kg.")
        brief = self.sc["simulator_brief"]
        if self.start_setup and self.setup_app:   # the brief names the seeded application; this chat has its own copy
            brief = brief.replace(DEMO[self.sc["persona_id"]]["app_id"], self.setup_app)
        intro = brief + "\n" + on_file
        prompt = (intro + "\n\nThe chat has just opened. Disha's welcome: \""
                  + OPENERS.get(self.lang, OPENERS["en"]) + "\" There is no card yet. Write your first message.")
        card: dict[str, Any] | None = None
        errors = 0
        scripted: list[str] = []   # the scripted part of the chat, told to the simulator when it takes over
        for i in range(self.max_turns):
            if self.script:
                item = self.script.pop(0)
                if item == "@card" and not card:
                    continue
                move = (SimTurn(action="use_card", message="", note="script: use the card") if item == "@card"
                        else SimTurn(action="type", message=item, note="script"))
            elif not self.sim_after:
                rec["end_reason"] = "script_done"
                break
            else:
                if scripted:
                    prompt = (intro + "\n\nSo far you wrote these messages yourself (keep going from here):\n"
                              + "\n".join(scripted) + "\n\n" + prompt)
                    scripted = []
                move = self.ask_sim(conv, prompt)
            if move.action == "leave":
                rec["end_reason"] = "customer_left"
                rec["goodbye"] = move.message
                break
            text, data, wid = self.act(move, card)
            res = self.send(text, data, wid)
            rec["turns"].append({
                "user_text": text, "ui_event": ui_event(data), "sim_action": move.action, "sim_note": move.note,
                "assistant_text": res["text"], "widgets": [w["kind"] for w in res["widgets"]],
                "widget_detail": [describe(w) for w in res["widgets"]], "sources": res["sources"],
                "latency_ms": res["latency_ms"], "error": res["error"], "tool_calls": res["tool_calls"]})
            errors = errors + 1 if res["error"] else 0
            if errors >= 2:
                rec["end_reason"] = "agent_errors"
                break
            if move.note.startswith("script"):
                scripted.append(f"You: {text}\nDisha: {res['text'].strip()[:600] or '(no text)'}")
            interactive = [w for w in res["widgets"] if w["kind"] != "tracker"]
            card = interactive[-1] if interactive else None
            shown = "\n".join(f"[Card] {describe(w)}" for w in res["widgets"]) or "[No card]"
            prompt = (f"Disha: {res['text'].strip() or '(no text)'}\n{shown}\n"
                      f"(Turn {i + 2} of at most {self.max_turns}.) What do you do next?")
        else:
            rec["end_reason"] = "max_turns"
        rec["ended_at"] = datetime.now(UTC).isoformat()
        rec["usage"] = self.usage
        rec["backend_state"] = self.backend_state()
        return rec

    def backend_state(self) -> dict[str, Any]:
        """What the backend recorded for this chat: the goal-state checks read this, never the transcript."""
        out: dict[str, Any] = {"applications": [], "customer_applications": []}
        try:
            if not self.token:
                self.token = self.http.post(f"{self.backend}/v1/staff/session", json={"staff_id": admin_id(self.backend)},
                                            timeout=30).json()["token"]
            hdr = {"Authorization": f"Bearer {self.token}"}
            conv = self.http.get(f"{self.backend}/v1/staff/conversations/{self.sid}", headers=hdr, timeout=30).json()
            out["outcome"] = conv.get("outcome")
            for app_id in conv.get("applications") or []:
                a = self.http.get(f"{self.backend}/v1/staff/applications/{app_id}", headers=hdr, timeout=30).json()
                out["applications"].append({k: a.get(k) for k in (
                    "id", "status", "product_id", "product", "sum_assured", "term", "premium", "fields", "version",
                    "confirmed_version", "engine_verdict", "assessment", "assessments", "decisions", "audit")}
                    | {"documents": [{k: d.get(k) for k in ("doc_type", "extracted")} for d in a.get("documents") or []]})
            seeded = self.setup_app or self.persona.get("app_id")
            if seeded:
                a = self.http.get(f"{self.backend}/v1/staff/applications/{seeded}", headers=hdr, timeout=30).json()
                out["seeded_application"] = {k: a.get(k) for k in ("id", "status", "fields", "version", "audit")}
        except Exception as e:  # noqa: BLE001 - missing state is reported as unavailable, never as a pass
            out["error"] = f"{type(e).__name__}: {e}"[:200]
        return out


_admin: dict[str, int] = {}


def admin_id(backend: str) -> int:
    if backend not in _admin:
        users = requests.get(f"{backend}/v1/staff/users", timeout=30).json()
        _admin[backend] = next(u["id"] for u in users if u["role"] == "admin")
    return _admin[backend]


def git_sha() -> str:
    """The commit the eval code and the local chat stack ran from (dirty tree marked), so a score maps to code."""
    try:
        sha = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=REPO, capture_output=True, text=True, timeout=10).stdout.strip()
        dirty = subprocess.run(["git", "status", "--porcelain"], cwd=REPO, capture_output=True, text=True, timeout=10).stdout.strip()
        return f"{sha}{'-dirty' if dirty else ''}" if sha else "unknown"
    except Exception:  # noqa: BLE001
        return "unknown"


def live_versions() -> dict[str, Any]:
    """Which Disha / extractor versions answered (from Sarvam), so a score is tied to an agent version."""
    import os

    out: dict[str, Any] = {}
    try:
        from sarvam_agents.compose import Versions

        from agents.client import api_client

        v = Versions(api_client())
        for name, env, default in (("disha-advisor", "SARVAM_DISHA_AGENT_ID", "01M9K49M96Q56EQCX7GB8KCFFC"),
                                   ("doc-extractor", "SARVAM_EXTRACTOR_AGENT_ID", "01M9K49QFTDM5HJGM6XYV659AZ")):
            lv = v.live(os.environ.get(env, default))
            out[name] = getattr(lv, "version", None) or str(lv)
    except Exception as e:  # noqa: BLE001
        # Without the sarvam_agents SDK, read the same facts over REST (GET /v2/agents/{id}, then that version's
        # agent.json for the model). Earlier runs recorded only an import error here (review item G10).
        try:
            base = os.environ.get("SARVAM_API_BASE_URL", "https://chat.sarvamclaw.sarvam.ai")
            hdr = {"X-Panja-Origin": "managed_agents"}
            if os.environ.get("SARVAM_API_KEY"):
                hdr["Authorization"] = f"Bearer {os.environ['SARVAM_API_KEY']}"
            for name, env, default in (("disha-advisor", "SARVAM_DISHA_AGENT_ID", "01M9K49M96Q56EQCX7GB8KCFFC"),
                                       ("doc-extractor", "SARVAM_EXTRACTOR_AGENT_ID", "01M9K49QFTDM5HJGM6XYV659AZ")):
                aid = os.environ.get(env, default)
                live = requests.get(f"{base}/v2/agents/{aid}", headers=hdr, timeout=20).json().get("liveVersion")
                out[name] = live
                ver = requests.get(f"{base}/v2/agents/{aid}/versions/{live}", headers=hdr, timeout=20).json()
                cfg = json.loads(next((f["data"] for f in ver.get("files", []) if f.get("path") == "agent.json"), "{}"))
                out[f"{name}_model"] = cfg.get("model")
                out[f"{name}_fallback_models"] = cfg.get("fallback") or []
        except Exception as e2:  # noqa: BLE001
            out["error"] = f"{str(e)[:100]}; REST: {str(e2)[:100]}"
    return out


def pick(args: argparse.Namespace) -> list[dict[str, Any]]:
    rows = [json.loads(x) for x in Path(args.dataset).read_text(encoding="utf-8").splitlines() if x.strip()]
    if args.set == "all":
        return rows
    if args.ids:
        want = args.ids.split(",")
        return [r for r in rows if r["id"] in want]
    split = json.loads(SPLITS.read_text(encoding="utf-8"))
    ids = split[args.set]
    return [r for r in rows if r["id"] in ids]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--set", default="smoke", help="a list in splits.json: smoke, dev or heldout; or all (every row)")
    ap.add_argument("--dataset", default=str(DATASET), help="scenario file (default customer_journeys.jsonl)")
    ap.add_argument("--ids", help="comma-separated scenario ids instead of --set")
    ap.add_argument("--chat", default="http://localhost:3000")
    ap.add_argument("--backend", default="http://localhost:8000")
    ap.add_argument("--sim-agent", default="01M9KNJ56WSJ8325K0F355E7ZR")
    ap.add_argument("--max-turns", type=int, default=16)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--repeat", type=int, default=1, help="runs per scenario (pass^k)")
    ap.add_argument("--run-id")
    a = ap.parse_args(argv)

    scenarios = pick(a) * a.repeat
    run_id = a.run_id or datetime.now(UTC).strftime("%Y%m%d-%H%M") + f"-{a.set if not a.ids else 'ids'}"
    out = REPO / "evals" / "runs" / run_id
    out.mkdir(parents=True, exist_ok=True)
    meta = {"run_id": run_id, "set": a.set if not a.ids else a.ids, "repeat": a.repeat, "scenarios": len(scenarios),
            "dataset": Path(a.dataset).name, "dataset_hash": dataset_hash(Path(a.dataset)), "sim_model": SIM_MODEL,
            "agents": live_versions(), "max_turns": a.max_turns, "started_at": datetime.now(UTC).isoformat(),
            "git_sha": git_sha(), "chat_url": a.chat}
    lock = threading.Lock()
    path = out / "records.jsonl"

    def one(sc: dict[str, Any]) -> dict[str, Any] | None:
        try:
            rec = Session(sc, a.chat, a.backend, a.sim_agent, a.max_turns).run()
        except Exception as e:  # noqa: BLE001
            rec = {"scenario_id": sc["id"], "session_id": "", "lang": sc["language"], "turns": [],
                   "end_reason": "runner_error", "error": f"{e}\n{traceback.format_exc()[-800:]}"}
        rec.update(run_id=run_id, dataset_hash=meta["dataset_hash"], agent_version=json.dumps(meta["agents"]))
        with lock:
            with path.open("a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            print(f"{rec['scenario_id']}: {len(rec['turns'])} turns, {rec['end_reason']}", flush=True)
        return rec

    with ThreadPoolExecutor(max_workers=a.workers) as ex:
        recs = [r for r in ex.map(one, scenarios) if r]
    totals: dict[str, int] = {}
    for r in recs:
        for k, v in (r.get("usage") or {}).items():
            totals[k] = totals.get(k, 0) + v
    # Which path answered each turn, and which model, from the chat server's `_state` log (review item H3). Any
    # "fallback" turn means the live model did not answer; the grader fails that conversation.
    paths: dict[str, int] = {}
    models: set[str] = set()
    for r in recs:
        for t in r.get("turns") or []:
            for c in t.get("tool_calls") or []:
                if c.get("name") == "_state" and isinstance(c.get("result"), dict):
                    p = c["result"].get("agent_path") or "unlogged"
                    paths[p] = paths.get(p, 0) + 1
                    if c["result"].get("model"):
                        models.add(c["result"]["model"])
    meta.update(agent_paths=paths, disha_models=sorted(models), fallback_turns=paths.get("fallback", 0))
    meta.update(ended_at=datetime.now(UTC).isoformat(), usage=totals,
                end_reasons={k: sum(1 for r in recs if r.get("end_reason") == k) for k in {r.get("end_reason") for r in recs}})
    (out / "meta.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(meta, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
