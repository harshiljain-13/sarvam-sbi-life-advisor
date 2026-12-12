"""AI assist for underwriters: case summary and draft customer note.

UW_ASSIST_MODE=mock (default) builds both from the case data deterministically, so the portal
works without a Sarvam token. UW_ASSIST_MODE=sarvam will call the staff-only `uw-assistant`
Managed Agent from this server (structured output, no tools that change state). Either way the
output is advisory: it is labelled in the UI, never sent without a human pressing Send, and
every generation is logged in ai_generations.
"""

import json
import logging
import re
import time
from typing import Any

from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import AIGeneration, Application, StaffUser
from ..underwriting.engine import _differs
from . import audit, messages, sarvam

log = logging.getLogger(__name__)

MOCK_VERSION = "uw-assistant-mock-0.1"


def _latest(app: Application):
    return app.assessments[-1] if app.assessments else None


def _inr(n: Any) -> str:
    """Rupees with Indian digit grouping: 30000000 -> Rs 3,00,00,000 written as ₹3,00,00,000."""
    digits = str(int(float(n)))
    head, tail = digits[:-3], digits[-3:]
    while len(head) > 2:
        tail, head = f"{head[-2:]},{tail}", head[:-2]
    return f"₹{head + ',' if head else ''}{tail}"


_BARE_AMOUNT = re.compile(r"(?:\b(?:Rs\.?|INR)\s*|₹\s*)?\b(\d{6,})\b")
_MONEY_WORDS = re.compile(r"(income|salary|premium|assured|cover|amount|rs\.?|inr|₹)\W*(\w+\W+){0,2}$", re.I)
_PIN = re.compile(r"pin\s*(code)?\W*$", re.I)


def money_text(text: str) -> str:
    """Write bare rupee amounts the brief copied from the case (2499600) as ₹24,99,600. Seven or more digits are
    always money here; six digits only right after a money word, so a pincode stays as it is."""
    def sub(m: re.Match[str]) -> str:
        num = m.group(1)
        if _PIN.search(text[max(0, m.start() - 15):m.start()]):
            return m.group(0)
        if len(num) >= 7 or m.group(0) != num or _MONEY_WORDS.search(text[:m.start()]):
            return _inr(num)
        return m.group(0)
    return _BARE_AMOUNT.sub(sub, text)


def _mock_summary(app: Application) -> dict[str, Any]:
    a = _latest(app)
    feats = a.features if a else {}
    fired = [t for t in (a.trace if a else []) if t["fired"]]
    bullets: list[dict[str, str]] = []
    f = app.fields
    age = feats.get("age")
    inc = feats.get("annual_income")
    bullets.append({
        "text": f"{f.get('fullName') or app.customer.name or 'Customer'}, {age if age is not None else '?'}, "
                f"{(f.get('occupation') or 'occupation not given').lower()}, asking for {feats.get('sum_assured_fmt', app.sum_assured)} "
                f"{app.product_name.replace('SBI Life ', '')} over {app.term} years.",
        "source": "field:summary",
    })
    if inc:
        bullets.append({"text": f"Income {_inr(inc)} gives cover of {feats.get('cover_to_income')}x income and premium at "
                                f"{feats.get('premium_to_income_pct')}% of income.", "source": "field:annualIncome"})
    for t in fired[:3]:
        bullets.append({"text": f"{t['id']} ({t['outcome']}): {t['reason']}", "source": f"rule:{t['id']}"})
    mism = [x for d in app.documents for x in d.extracted
            if x.get("customer_value") not in (None, "") and _differs(x.get("key"), x.get("customer_value"), x.get("value"))]
    for x in mism[:2]:
        bullets.append({"text": f"{x.get('label')}: document says {x.get('value')}, customer typed {x.get('customer_value')}.",
                        "source": f"document:{x.get('key')}"})
    if not fired:
        bullets.append({"text": "No rule fired. Health answers and financials are within limits.", "source": "rule:none"})
    questions = []
    ids = {t["id"] for t in fired}
    if ids & {"UW-FIN-01A", "UW-FIN-01B", "UW-FIN-01C", "UW-FIN-02", "UW-DOC-02"}:
        questions.append("Is there other income (spouse, rent, business) that supports this cover?")
    if ids & {"UW-MED-01", "UW-MED-02"}:
        questions.append("Since when, and is it controlled? A recent report would settle it.")
    if "UW-BMI-01" in ids or "UW-BMI-02" in ids:
        questions.append("Are height and weight current? A medical check may be needed.")
    if "UW-DOC-01" in ids:
        questions.append("Which value is right: the document or what the customer typed?")
    if "UW-NML-01" in ids:
        questions.append("Medicals are needed above the non-medical limit. Has the customer been told?")
    return {"bullets": bullets[:5], "questions": questions[:3],
            "suggested_action": {"approve": "approve", "refer": "request_info", "decline": "reject"}.get(app.engine_verdict or "", "approve")}


def _case(app: Application, kind: str, kw: dict[str, Any]) -> dict[str, Any]:
    """The case the uw-assistant sees: fields, engine verdict, fired rules, document mismatches. No staff data."""
    a = _latest(app)
    fired = [{"id": t["id"], "outcome": t["outcome"], "reason": t["reason"]} for t in (a.trace if a else []) if t["fired"]]
    mism = [{"key": x.get("key"), "label": x.get("label"), "document": x.get("value"), "customer": x.get("customer_value")}
            for d in app.documents for x in d.extracted
            if x.get("customer_value") not in (None, "") and _differs(x.get("key"), x.get("customer_value"), x.get("value"))]
    case: dict[str, Any] = {
        "task": "case summary" if kind == "summary" else "draft customer note",
        "customer_language": app.lang, "application_id": app.id, "product": app.product_name,
        "sum_assured": app.sum_assured, "term_years": app.term, "fields": app.fields,
        "engine_verdict": app.engine_verdict, "features": a.features if a else {}, "fired_rules": fired,
        "document_mismatches": mism,
    }
    if kind != "summary":
        case["underwriter_decision"] = {"action": kw.get("action"), "reason_code": kw.get("reason_code"),
                                        "items_requested": kw.get("items") or []}
    return case


def _mock_draft(app: Application, action: str, reason_code: str | None, items: list[str]) -> dict[str, Any]:
    text = messages.default_message(action, app.lang, app.id, app.product_name, reason_code, items)
    english = messages.default_message(action, "en", app.id, app.product_name, reason_code, items)
    return {"text": text, "english": english, "lang": app.lang}



# --------------------------------------------------------------------------------------------------------------
# Checks on what the uw-assistant returns. The agent is advisory and never decides; code makes sure of it.

_RULE_ID = re.compile(r"\bUW-[A-Z]+-\d+[A-Z]?\b")
_RECOMMEND = re.compile(
    r"\b(recommend(ed|s)?|suggest(ed|s)?|advise[ds]?|should (be )?(approved?|declined?|rejected?|referred)|"
    r"(safe|fine|ok(ay)?) to (approve|decline|reject)|(approve|decline|reject) (this|the) (case|application|proposal))\b"
    r"|सिफ़ारिश|सिफारिश|मंज़ूर कर(ना|ें|े)|मंजूर कर(ा|ावे|ावी)|शिफारस|பரிந்துரை", re.I)
# A note that announces a decision. Checked against the underwriter's own action.
_SAYS_APPROVED = re.compile(
    r"\b(has been|is|was) approved\b|\bapproved\b(?! by you)|स्वीकृत|मंज़ूर|मंजूर|approve ho gay|approve kar di|"
    r"मान्य (झाला|झाली|केला)|அங்கீகரிக்கப்பட்ட|ஒப்புதல் (அளிக்கப்பட்ட|வழங்கப்பட்ட)", re.I)
_SAYS_REJECTED = re.compile(
    r"\b(rejected|declined|turned down|not been approved|(can|could)\s?not be approved|(can't|couldn't) be approved|unable to approve)\b|"
    r"अस्वीकार|अस्वीकृत|नामंज़ूर|नामंजूर|reject ho gay|(स्वीकृत|मंज़ूर|मंजूर) नहीं|मंजूर .{0,15}नाही|फेटाळ|நிராகரிக்க", re.I)
_SCRIPT = {"hi": re.compile(r"[\u0900-\u097F]"), "mr": re.compile(r"[\u0900-\u097F]"),
           "ta": re.compile(r"[\u0B80-\u0BFF]"), "en": re.compile(r"[A-Za-z]"), "hinglish": re.compile(r"[A-Za-z]")}
_LETTER = re.compile(r"[^\W\d_]", re.U)


def _numbers(value: Any) -> set[str]:
    """Every number in the case, without separators, so a bullet's figures can be traced back to it."""
    out: set[str] = set()
    if isinstance(value, dict):
        for v in value.values():
            out |= _numbers(v)
    elif isinstance(value, (list, tuple)):
        for v in value:
            out |= _numbers(v)
    elif isinstance(value, bool) or value is None:
        pass
    elif isinstance(value, (int, float)):
        out.add(f"{value:g}" if isinstance(value, float) else str(value))
        if isinstance(value, float) and value == int(value):
            out.add(str(int(value)))
    else:
        for m in re.findall(r"\d[\d,]*(?:\.\d+)?", str(value)):
            out.add(m.replace(",", "").rstrip("0").rstrip(".") if "." in m else m.replace(",", ""))
    return out


def _figures(text: str) -> list[str]:
    figs = []
    for m in re.findall(r"\d[\d,]*(?:\.\d+)?", text):
        n = m.replace(",", "")
        n = n.rstrip("0").rstrip(".") if "." in n else n
        if len(n.replace(".", "")) >= 3:  # ages, terms and small counts are not checked
            figs.append(n)
    return figs


def check_bullets(case: dict[str, Any], app: Application, bullets: list[dict[str, str]]) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
    """Keep bullets whose source resolves in this case and whose figures appear in it. Returns (kept, dropped)."""
    fired = {r["id"] for r in case.get("fired_rules", [])}
    fields = set((case.get("fields") or {}).keys()) | set((case.get("features") or {}).keys()) | {
        "summary", "sum_assured", "term_years", "product"}
    docs = {x.get("key") for d in app.documents for x in d.extracted}
    known = _numbers(case)
    kept, dropped = [], []
    for b in bullets:
        src, text = b.get("source", "").strip(), b.get("text", "").strip()
        kind, _, key = src.partition(":")
        why = None
        if kind == "rule":
            if key not in fired and not (key == "none" and not fired):
                why = "rule not fired in this case"
        elif kind == "field":
            if key not in fields:
                why = "field not in this case"
        elif kind == "document":
            if key not in docs:
                why = "document field not in this case"
        else:
            why = "no source"
        if why is None and _RECOMMEND.search(text):
            why = "recommends a decision"
        if why is None:
            bad = [n for n in _figures(text) if n not in known]
            if bad:
                why = f"figure not in the case: {bad[0]}"
        (dropped if why else kept).append({**b, **({"why": why} if why else {})})
    return kept, dropped


def check_note(note: str, lang: str, action: str | None) -> str | None:
    """Why a draft customer note can't be used, or None. The note must match the underwriter's action."""
    if not note.strip():
        return "empty"
    if _RULE_ID.search(note):
        return "mentions an internal rule id"
    letters = _LETTER.findall(note)
    script = _SCRIPT.get(lang, _SCRIPT["en"])
    if letters and sum(1 for ch in letters if script.match(ch)) / len(letters) < 0.6:
        return f"not written in the customer's language ({lang})"
    approved, rejected = bool(_SAYS_APPROVED.search(note)), bool(_SAYS_REJECTED.search(note))
    if action == "approve" and rejected:
        return "says rejected, underwriter approved"
    if action == "reject" and approved and not rejected:
        return "says approved, underwriter rejected"
    if action == "request_info" and (rejected or (approved and not re.search(r"\bonce\b|\bafter\b|के बाद|नंतर|பிறகு", note))):
        return "announces a decision, underwriter only asked for information"
    return None


def apply_brief(case: dict[str, Any], app: Application, kind: str, kw: dict[str, Any], brief: dict[str, Any],
                fallback: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Merge a checked agent brief into the deterministic output. Returns (output, checks for the audit log)."""
    if kind == "summary":
        raw = [{"text": str(b.get("text", "")), "source": str(b.get("source", ""))}
               for b in brief.get("summary", []) if isinstance(b, dict) and b.get("text")]
        kept, dropped = check_bullets(case, app, raw)
        checks: dict[str, Any] = {"bullets_in": len(raw), "dropped": [{"source": d["source"], "why": d["why"]} for d in dropped]}
        if len(kept) < 2:  # too little left to be a summary: use the deterministic one
            checks["fallback"] = "fewer than 2 bullets passed the checks"
            return fallback, checks
        qs = [str(q) for q in brief.get("questions", []) if not _RECOMMEND.search(str(q))][:3]
        kept = [{**b, "text": money_text(b["text"])} for b in kept]  # after the figure check, which needs raw numbers
        return {**fallback, "bullets": kept[:6], "questions": qs or fallback.get("questions", [])}, checks
    note = str(brief.get("customer_note") or "")
    why = check_note(note, app.lang, kw.get("action"))
    if why:
        return fallback, {"fallback": why}
    english = str(brief.get("customer_note_english") or "")
    if app.lang != "en" and (not english or check_note(english, "en", kw.get("action"))):
        english = fallback.get("english", "")
    return {**fallback, "text": note, "english": english if app.lang != "en" else note}, {}


def generate(db: Session, app: Application, staff: StaffUser, kind: str, **kw: Any) -> AIGeneration:
    settings = get_settings()
    started = time.perf_counter()
    version = MOCK_VERSION
    output = _mock_summary(app) if kind == "summary" else _mock_draft(app, kw.get("action", "approve"),
                                                                        kw.get("reason_code"), kw.get("items") or [])
    checks: dict[str, Any] = {}
    if settings.uw_assist_mode == "sarvam" and settings.sarvam_uw_agent_id:
        try:
            case = _case(app, kind, kw)
            brief = sarvam.run_structured(settings.sarvam_uw_agent_id, json.dumps(case, ensure_ascii=False, default=str))
            version = f"uw-assistant@{settings.sarvam_uw_agent_id[-6:]}"
            output, checks = apply_brief(case, app, kind, kw, brief, output)
            if checks.get("fallback"):
                version += "-checked-fallback"
        except sarvam.SarvamUnavailable as e:
            # Advisory feature: fall back to the deterministic output and record that in agent_version.
            log.warning("uw-assistant unavailable, using fallback: %s", e)
            version = MOCK_VERSION + "-fallback"
    gen = AIGeneration(application_id=app.id, kind=kind, lang=output.get("lang", "en"), output=output,
                       agent_version=version, latency_ms=int((time.perf_counter() - started) * 1000), staff_id=staff.id)
    db.add(gen)
    audit.by_staff(db, staff, "ai.summary_generated" if kind == "summary" else "ai.draft_generated", "application",
                   app.id, meta={"agent_version": version, "kind": kind, **({"checks": checks} if checks else {})})
    return gen
