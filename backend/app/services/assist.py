"""AI assist for underwriters: case summary and draft customer note.

UW_ASSIST_MODE=mock (default) builds both from the case data deterministically, so the portal
works without a Sarvam token. UW_ASSIST_MODE=sarvam will call the staff-only `uw-assistant`
Managed Agent from this server (structured output, no tools that change state). Either way the
output is advisory: it is labelled in the UI, never sent without a human pressing Send, and
every generation is logged in ai_generations.
"""

import json
import logging
import time
from typing import Any

from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import AIGeneration, Application, StaffUser
from . import audit, messages, sarvam

log = logging.getLogger(__name__)

MOCK_VERSION = "uw-assistant-mock-0.1"


def _latest(app: Application):
    return app.assessments[-1] if app.assessments else None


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
        bullets.append({"text": f"Income Rs {inc:,} gives cover of {feats.get('cover_to_income')}x income and premium at "
                                f"{feats.get('premium_to_income_pct')}% of income.", "source": "field:annualIncome"})
    for t in fired[:3]:
        bullets.append({"text": f"{t['id']} ({t['outcome']}): {t['reason']}", "source": f"rule:{t['id']}"})
    mism = [x for d in app.documents for x in d.extracted
            if x.get("customer_value") not in (None, "") and str(x.get("customer_value")) != str(x.get("value"))]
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
            if x.get("customer_value") not in (None, "") and str(x.get("customer_value")) != str(x.get("value"))]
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


def generate(db: Session, app: Application, staff: StaffUser, kind: str, **kw: Any) -> AIGeneration:
    settings = get_settings()
    started = time.perf_counter()
    version = MOCK_VERSION
    output = _mock_summary(app) if kind == "summary" else _mock_draft(app, kw.get("action", "approve"),
                                                                        kw.get("reason_code"), kw.get("items") or [])
    if settings.uw_assist_mode == "sarvam" and settings.sarvam_uw_agent_id:
        try:
            brief = sarvam.run_structured(settings.sarvam_uw_agent_id, json.dumps(_case(app, kind, kw), ensure_ascii=False,
                                                                                default=str))
            version = f"uw-assistant@{settings.sarvam_uw_agent_id[-6:]}"
            if kind == "summary":
                bullets = [{"text": str(b.get("text", "")), "source": str(b.get("source", ""))}
                           for b in brief.get("summary", []) if isinstance(b, dict) and b.get("text")]
                if bullets:
                    output = {**output, "bullets": bullets[:6], "questions": [str(q) for q in brief.get("questions", [])][:3]}
            elif brief.get("customer_note"):
                output = {**output, "text": str(brief["customer_note"])}
        except sarvam.SarvamUnavailable as e:
            # Advisory feature: fall back to the deterministic output and record that in agent_version.
            log.warning("uw-assistant unavailable, using fallback: %s", e)
            version = MOCK_VERSION + "-fallback"
    gen = AIGeneration(application_id=app.id, kind=kind, lang=output.get("lang", "en"), output=output,
                       agent_version=version, latency_ms=int((time.perf_counter() - started) * 1000), staff_id=staff.id)
    db.add(gen)
    audit.by_staff(db, staff, "ai.summary_generated" if kind == "summary" else "ai.draft_generated", "application",
                   app.id, meta={"agent_version": version, "kind": kind})
    return gen
