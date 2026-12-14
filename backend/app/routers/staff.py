"""Staff API for the portal. Every route checks the signed staff token; admin routes check the role."""

import csv
import io
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import models as m
from ..auth import current_staff, issue_token, require_admin
from ..config import get_settings
from ..db import get_db
from ..models import (
    AIGeneration,
    Application,
    AuditEvent,
    ChatSession,
    EvalRun,
    RuleSet,
    Simulation,
    StaffDecision,
    StaffUser,
)
from ..services import applications as svc
from ..services import assist, audit, messages, pdf, rules
from ..underwriting import engine

router = APIRouter(prefix="/v1/staff", tags=["staff"])

WAITING = (m.UNDERWRITING_DONE, m.IN_REVIEW)
OPEN = (m.UNDERWRITING_DONE, m.IN_REVIEW, m.AWAITING_CUSTOMER)


def _aware(d: datetime | None) -> datetime | None:
    return d.replace(tzinfo=UTC) if d is not None and d.tzinfo is None else d


def _iso(d: datetime | None) -> str | None:
    d = _aware(d)
    return d.isoformat() if d else None


def staff_out(s: StaffUser) -> dict[str, Any]:
    return {"id": s.id, "name": s.name, "email": s.email, "role": s.role, "title": s.title, "active": s.active}


def mask(mobile: str) -> str:
    return mobile[:2] + "xxxxxx" + mobile[-2:] if len(mobile) >= 4 else mobile


# --- Sign-in ---------------------------------------------------------------------------------


@router.get("/users")
def list_sign_in_users(db: Session = Depends(get_db)):
    """The demo role picker. Public on purpose: there are no passwords in this demo."""
    return [staff_out(s) for s in db.scalars(select(StaffUser).where(StaffUser.active).order_by(StaffUser.role.desc(), StaffUser.id))]


class SessionIn(BaseModel):
    staff_id: int


@router.post("/session")
def sign_in(body: SessionIn, db: Session = Depends(get_db)):
    s = db.get(StaffUser, body.staff_id)
    if not s or not s.active:
        raise HTTPException(404, "No such staff user")
    audit.by_staff(db, s, "staff.signed_in", "staff", str(s.id))
    db.commit()
    return {"token": issue_token(s), "user": staff_out(s)}


@router.get("/me")
def me(staff: StaffUser = Depends(current_staff)):
    return staff_out(staff)


# --- Queue -----------------------------------------------------------------------------------


def queue_row(a: Application, sla_hours: int) -> dict[str, Any]:
    trace = a.assessments[-1].trace if a.assessments else []
    top = next((t for t in trace if t["fired"]), None)
    sub = _aware(a.submitted_at)
    due = sub + timedelta(hours=sla_hours) if sub else None
    open_ = a.status in WAITING
    return {
        "id": a.id, "customer": a.customer.name or a.fields.get("fullName") or "-", "mobile": mask(a.customer.mobile),
        "product": a.product_name.replace("SBI Life ", ""), "product_id": a.product_id, "sum_assured": a.sum_assured,
        "premium": a.premium, "engine_verdict": a.engine_verdict, "top_reason": (top or {}).get("reason") or "All rules passed",
        "top_rule": (top or {}).get("id"), "lang": a.lang, "submitted_at": _iso(sub), "sla_due": _iso(due),
        "sla_breached": bool(open_ and due and due < datetime.now(UTC)), "status": a.status,
        # Arrived in the last hour and nobody has picked it up: shown first so a new case is never buried under
        # older past-SLA ones (demo rehearsal, 14 Dec).
        "just_arrived": bool(open_ and not a.assignee_id and sub and sub > datetime.now(UTC) - timedelta(hours=1)),
        "assignee": {"id": a.assignee.id, "name": a.assignee.name} if a.assignee else None,
        "info_answered": bool(a.info_request and a.info_request.get("answered_at")),
        "offer_response": (a.info_request or {}).get("offer_response"),
        "open_change_requests": sum(1 for c in a.change_requests if c.status == "open"),
    }


@router.get("/queue")
def queue(
    tab: Literal["review", "mine", "unassigned", "awaiting", "decided", "all"] = "review",
    verdict: str | None = None, product: str | None = None, lang: str | None = None,
    assignee: Literal["any", "me", "unassigned"] = "any", q: str | None = None, days: int | None = None,
    staff: StaffUser = Depends(current_staff), db: Session = Depends(get_db),
):
    stmt = select(Application).where(Application.submitted_at.is_not(None))
    if tab == "review":
        stmt = stmt.where(Application.status.in_(WAITING))
    elif tab == "mine":
        stmt = stmt.where(Application.status.in_(OPEN), Application.assignee_id == staff.id)
    elif tab == "unassigned":
        stmt = stmt.where(Application.status.in_(WAITING), Application.assignee_id.is_(None))
    elif tab == "awaiting":
        stmt = stmt.where(Application.status == m.AWAITING_CUSTOMER)
    elif tab == "decided":
        stmt = stmt.where(Application.status.in_((m.APPROVED, m.REJECTED)))
    if verdict:
        stmt = stmt.where(Application.engine_verdict == verdict)
    if product:
        stmt = stmt.where(Application.product_id == product)
    if lang:
        stmt = stmt.where(Application.lang == lang)
    if assignee == "me":
        stmt = stmt.where(Application.assignee_id == staff.id)
    elif assignee == "unassigned":
        stmt = stmt.where(Application.assignee_id.is_(None))
    rows = [queue_row(a, get_settings().sla_hours) for a in db.scalars(stmt).all()]
    if q:
        ql = q.lower().strip()
        rows = [r for r in rows if ql in r["id"].lower() or ql in r["customer"].lower() or ql[-4:] in r["mobile"]]
    if days:
        since = datetime.now(UTC) - timedelta(days=days)
        rows = [r for r in rows if r["submitted_at"] and datetime.fromisoformat(r["submitted_at"]) >= since]
    sev = {"decline": 0, "refer": 1, "approve": 2}
    if tab == "decided":
        rows.sort(key=lambda r: r["submitted_at"] or "", reverse=True)
    else:
        rows.sort(key=lambda r: r["submitted_at"] or "", reverse=True)
        rows.sort(key=lambda r: (not r["just_arrived"], not r["sla_breached"], sev.get(r["engine_verdict"] or "", 3) if not r["just_arrived"] else 0))
    counts = {
        "review": db.scalar(select(func.count()).select_from(Application).where(Application.status.in_(WAITING))),
        "mine": db.scalar(select(func.count()).select_from(Application).where(Application.status.in_(OPEN), Application.assignee_id == staff.id)),
        "unassigned": db.scalar(select(func.count()).select_from(Application).where(Application.status.in_(WAITING), Application.assignee_id.is_(None))),
        "awaiting": db.scalar(select(func.count()).select_from(Application).where(Application.status == m.AWAITING_CUSTOMER)),
    }
    return {"rows": rows, "counts": counts}


@router.get("/kpis")
def kpis(staff: StaffUser = Depends(current_staff), db: Session = Depends(get_db)):
    sla = get_settings().sla_hours
    nowt = datetime.now(UTC)
    waiting = db.scalars(select(Application).where(Application.status.in_(WAITING))).all()
    breaching = sum(1 for a in waiting if a.submitted_at and _aware(a.submitted_at) + timedelta(hours=sla) < nowt)
    start = nowt.replace(hour=0, minute=0, second=0, microsecond=0)
    decs = db.scalars(select(StaffDecision).where(StaffDecision.created_at >= nowt - timedelta(days=7))).all()
    decided_today = sum(1 for d in decs if _aware(d.created_at) >= start and d.action not in ("request_info", "counter_offer"))
    # Agreement counts only cases where the engine made a call (approve or decline); refer means "a human decides".
    comparable = [d for d in decs if d.engine_verdict in ("approve", "decline") and d.action not in ("request_info", "counter_offer")]
    agree = sum(1 for d in comparable if (d.engine_verdict, d.action) in (("approve", "approve"), ("decline", "reject")))
    return {
        "waiting": len(waiting), "breaching": breaching, "decided_today": decided_today,
        "agreement_rate": round(agree / len(comparable), 3) if comparable else None, "agreement_n": len(comparable),
        "sla_hours": sla,
    }


# --- Application detail ----------------------------------------------------------------------


@router.get("/applications/{app_id}")
def application_detail(app_id: str, staff: StaffUser = Depends(current_staff), db: Session = Depends(get_db)):
    a = svc.get(db, app_id)
    sess = db.get(ChatSession, a.session_id) if a.session_id else None
    events = db.scalars(select(AuditEvent).where(AuditEvent.entity_type == "application", AuditEvent.entity_id == a.id)
                        .order_by(AuditEvent.id.desc())).all()
    latest = a.assessments[-1] if a.assessments else None
    live_v = rules.live(db).version
    gens = db.scalars(select(AIGeneration).where(AIGeneration.application_id == a.id, AIGeneration.kind == "summary")
                      .order_by(AIGeneration.id.desc())).first()
    return {
        **queue_row(a, get_settings().sla_hours),
        "customer_full": {"name": a.customer.name, "mobile": mask(a.customer.mobile), "dob": a.customer.dob, "lang": a.lang},
        "term": a.term, "riders": a.riders, "fields": a.fields, "version": a.version, "confirmed_version": a.confirmed_version,
        "product_kind": a.product_kind, "info_request": a.info_request, "picked_up_at": _iso(a.picked_up_at),
        "decided_at": _iso(a.decided_at),
        "documents": [{"id": d.id, "doc_type": d.doc_type, "label": d.label, "filename": d.filename,
                       "extracted": d.extracted, "created_at": _iso(d.created_at)} for d in a.documents],
        "assessment": {"verdict": latest.verdict, "ruleset_version": latest.ruleset_version, "features": latest.features,
                       "trace": latest.trace, "created_at": _iso(latest.created_at)} if latest else None,
        "assessments": [{"verdict": x.verdict, "ruleset_version": x.ruleset_version, "created_at": _iso(x.created_at)}
                        for x in a.assessments],
        "live_ruleset_version": live_v,
        "decisions": [{"action": d.action, "reason_code": d.reason_code, "note": d.note, "items": d.items,
                       "customer_message": d.customer_message, "override": d.override, "override_reason": d.override_reason,
                       "staff": d.staff.name, "created_at": _iso(d.created_at)} for d in a.decisions],
        "messages": [{"channel": x.channel, "kind": x.kind, "lang": x.lang, "text": x.text, "created_at": _iso(x.created_at),
                      "delivered_at": _iso(x.delivered_at)} for x in a.messages],
        "transcript": [{"role": t.role, "text": t.text, "text_en": t.text_en, "steps": t.steps, "widgets": t.widgets,
                        "latency_ms": t.latency_ms, "at": _iso(t.created_at)} for t in sess.turns] if sess else [],
        "tool_calls": [{"name": t.name, "args": t.args, "result": t.result, "ok": t.ok, "duration_ms": t.duration_ms,
                        "at": _iso(t.created_at)} for t in sess.tool_calls] if sess else [],
        "audit": [audit_out(e) for e in events],
        "ai_summary": {"output": gens.output, "agent_version": gens.agent_version, "created_at": _iso(gens.created_at)} if gens else None,
        "can_decide": a.assignee_id == staff.id and a.status in (m.IN_REVIEW, m.UNDERWRITING_DONE),
        "offer": svc.offer_for(a) if a.status in OPEN else None,
        "live_preview": svc.live_preview(db, a),
        "reject_reasons": messages.REJECT_REASON_LABELS, "info_items": messages.INFO_ITEM_LABELS,
        "change_requests": [svc.change_request_out(c) for c in a.change_requests],
    }


@router.get("/applications/{app_id}/pdf")
def staff_pdf(app_id: str, _: StaffUser = Depends(current_staff), db: Session = Depends(get_db)):
    a = svc.get(db, app_id)
    return Response(pdf.render(a), media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{a.id}.pdf"'})


class PickUpIn(BaseModel):
    staff_id: int | None = None


@router.post("/applications/{app_id}/pick-up")
def pick_up(app_id: str, body: PickUpIn | None = None, staff: StaffUser = Depends(current_staff), db: Session = Depends(get_db)):
    target = None
    if body and body.staff_id and body.staff_id != staff.id:
        target = db.get(StaffUser, body.staff_id)
        if not target or not target.active:
            raise HTTPException(404, "No such staff user")
    a = svc.pick_up(db, svc.get(db, app_id), staff, reassign_to=target)
    db.commit()
    return {"status": a.status, "assignee_id": a.assignee_id}


class DecisionIn(BaseModel):
    action: Literal["approve", "reject", "request_info", "counter_offer"]
    apply_offer: bool = False
    note: str
    reason_code: str | None = None
    items: list[str] = []
    customer_message: str | None = None
    override_reason: str | None = None


@router.post("/applications/{app_id}/decision")
def decide(app_id: str, body: DecisionIn, staff: StaffUser = Depends(current_staff), db: Session = Depends(get_db)):
    a = svc.get(db, app_id)
    d = svc.decide(db, a, staff, **body.model_dump())
    db.commit()
    return {"status": a.status, "override": d.override, "customer_message": d.customer_message}


class ResolveChangeIn(BaseModel):
    resolution: str


@router.post("/applications/{app_id}/change-requests/{cr_id}/resolve")
def resolve_change(app_id: str, cr_id: int, body: ResolveChangeIn, staff: StaffUser = Depends(current_staff),
                   db: Session = Depends(get_db)):
    a = svc.get(db, app_id)
    if a.assignee_id != staff.id and staff.role != "admin":
        raise HTTPException(403, "Only the assigned underwriter or an admin can resolve this")
    cr = svc.resolve_change_request(db, a, cr_id, staff, body.resolution)
    db.commit()
    return svc.change_request_out(cr)


@router.post("/applications/{app_id}/reassess")
def reassess(app_id: str, staff: StaffUser = Depends(current_staff), db: Session = Depends(get_db)):
    a = svc.get(db, app_id)
    r = svc.reassess(db, a, staff)
    db.commit()
    return {"verdict": r.verdict, "ruleset_version": r.ruleset_version}


class PreviewIn(BaseModel):
    action: Literal["approve", "reject", "request_info", "counter_offer"]
    reason_code: str | None = None
    items: list[str] = []


@router.post("/applications/{app_id}/message-preview")
def message_preview(app_id: str, body: PreviewIn, _: StaffUser = Depends(current_staff), db: Session = Depends(get_db)):
    """The default customer message for a decision, in the customer's language and in English."""
    a = svc.get(db, app_id)

    def text(lang: str) -> str:
        if body.action == "counter_offer":
            o = svc.offer_for(a)
            return messages.counter_offer(lang, a.id, a.sum_assured, o["sum_assured"], o["premium"]) if o else ""
        ir = a.info_request or {}
        accepted = ir.get("offer") if ir.get("offer_response") == "accepted" else None
        cover = (accepted or {}).get("sum_assured") or a.sum_assured
        return messages.default_message(body.action, lang, a.id, a.product_name, body.reason_code, body.items,
                                        cover=cover if body.action == "approve" else None)

    return {"lang": a.lang, "text": text(a.lang), "english": text("en")}


class DraftNoteIn(BaseModel):
    action: Literal["approve", "reject", "request_info"]
    reason_code: str | None = None
    items: list[str] = []


@router.post("/applications/{app_id}/ai/summary")
def ai_summary(app_id: str, staff: StaffUser = Depends(current_staff), db: Session = Depends(get_db)):
    g = assist.generate(db, svc.get(db, app_id), staff, "summary")
    db.commit()
    return {"output": g.output, "agent_version": g.agent_version, "latency_ms": g.latency_ms, "created_at": _iso(g.created_at)}


@router.post("/applications/{app_id}/ai/draft-note")
def ai_draft(app_id: str, body: DraftNoteIn, staff: StaffUser = Depends(current_staff), db: Session = Depends(get_db)):
    g = assist.generate(db, svc.get(db, app_id), staff, "draft_note", **body.model_dump())
    db.commit()
    return {"output": g.output, "agent_version": g.agent_version, "latency_ms": g.latency_ms}


# --- Rules (admin) ---------------------------------------------------------------------------


def ruleset_out(rs: RuleSet, with_rules: bool = True) -> dict[str, Any]:
    out = {"version": rs.version, "status": rs.status, "note": rs.note, "based_on": rs.based_on,
           "created_at": _iso(rs.created_at), "published_at": _iso(rs.published_at), "created_by": rs.created_by}
    if with_rules:
        out["yaml"] = rs.yaml
        out["rules"] = engine.load_rules(rs.yaml)["rules"]
    return out


@router.get("/rules/fields")
def rule_fields(_: StaffUser = Depends(current_staff)):
    return {"fields": engine.FIELDS, "ops": engine.OPS}


@router.get("/rulesets")
def list_rulesets(_: StaffUser = Depends(current_staff), db: Session = Depends(get_db)):
    rules.live(db)
    db.commit()
    return [ruleset_out(r, False) for r in db.scalars(select(RuleSet).order_by(RuleSet.version.desc()))]


@router.get("/rulesets/live")
def live_ruleset(_: StaffUser = Depends(current_staff), db: Session = Depends(get_db)):
    rs = rules.live(db)
    db.commit()
    return ruleset_out(rs)


@router.get("/rulesets/{version}")
def get_ruleset(version: int, _: StaffUser = Depends(current_staff), db: Session = Depends(get_db)):
    return ruleset_out(rules.get(db, version))


class RuleSetIn(BaseModel):
    yaml: str
    note: str = ""
    based_on: int | None = None


@router.post("/rulesets")
def save_ruleset(body: RuleSetIn, staff: StaffUser = Depends(require_admin), db: Session = Depends(get_db)):
    rs = rules.save_draft(db, body.yaml, body.note, staff, body.based_on)
    db.commit()
    return ruleset_out(rs)


class ValidateIn(BaseModel):
    yaml: str


@router.post("/rulesets/validate")
def validate_ruleset(body: ValidateIn, _: StaffUser = Depends(require_admin)):
    try:
        data = engine.load_rules(body.yaml)
    except engine.RuleSetError as e:
        return {"ok": False, "problems": e.problems}
    return {"ok": True, "rules": data["rules"]}


class SimulateIn(BaseModel):
    days: int = 30


def sim_out(s: Simulation) -> dict[str, Any]:
    return {"id": s.id, "ruleset_version": s.ruleset_version, "base_version": s.base_version, "days": s.days,
            "summary": s.summary, "changed": s.changed, "created_at": _iso(s.created_at)}


@router.post("/rulesets/{version}/simulate")
def simulate(version: int, body: SimulateIn, staff: StaffUser = Depends(require_admin), db: Session = Depends(get_db)):
    s = rules.simulate(db, version, body.days, staff)
    db.commit()
    return sim_out(s)


class PublishIn(BaseModel):
    note: str = ""


@router.post("/rulesets/{version}/publish")
def publish(version: int, body: PublishIn, staff: StaffUser = Depends(require_admin), db: Session = Depends(get_db)):
    rs = rules.publish(db, version, body.note, staff)
    db.commit()
    return ruleset_out(rs)


# --- Ops pages (admin) -----------------------------------------------------------------------


@router.get("/conversations")
def conversations(outcome: str | None = None, lang: str | None = None, has_error: bool = False,
                  _: StaffUser = Depends(require_admin), db: Session = Depends(get_db)):
    sessions = db.scalars(select(ChatSession).order_by(ChatSession.last_at.desc()).limit(300)).all()
    out = []
    for s in sessions:
        lat = sorted(t.latency_ms for t in s.turns if t.latency_ms)
        errors = sum(1 for t in s.turns if t.error) + sum(1 for t in s.tool_calls if not t.ok)
        row = {"id": s.id, "started_at": _iso(s.started_at), "last_at": _iso(s.last_at), "lang": s.lang,
               "customer": mask(db.get(m.Customer, s.customer_id).mobile) if s.customer_id else None,
               "turns": sum(1 for t in s.turns if t.role == "user"), "tool_calls": len(s.tool_calls),
               "outcome": s.outcome, "median_latency_ms": lat[len(lat) // 2] if lat else None,
               "agent_version": s.agent_version, "errors": errors}
        if outcome and row["outcome"] != outcome:
            continue
        if lang and row["lang"] != lang:
            continue
        if has_error and not errors:
            continue
        out.append(row)
    return out


@router.get("/conversations/{session_id}")
def conversation(session_id: str, _: StaffUser = Depends(require_admin), db: Session = Depends(get_db)):
    s = db.get(ChatSession, session_id)
    if not s:
        raise HTTPException(404, "Conversation not found")
    items: list[dict[str, Any]] = [{"type": "turn", "role": t.role, "text": t.text, "steps": t.steps, "widgets": t.widgets,
                                    "latency_ms": t.latency_ms, "error": t.error, "at": _iso(t.created_at)} for t in s.turns]
    items += [{"type": "tool", "name": t.name, "args": t.args, "result": t.result, "ok": t.ok,
               "duration_ms": t.duration_ms, "at": _iso(t.created_at)} for t in s.tool_calls]
    items.sort(key=lambda x: (x["at"] or "", 0 if x["type"] == "turn" and x.get("role") == "user" else 1))
    apps = db.scalars(select(Application.id).where(Application.session_id == s.id)).all()
    return {"id": s.id, "lang": s.lang, "outcome": s.outcome, "agent_version": s.agent_version,
            "started_at": _iso(s.started_at), "applications": list(apps), "items": items}


def audit_out(e: AuditEvent) -> dict[str, Any]:
    return {"id": e.id, "at": _iso(e.at), "actor_type": e.actor_type, "actor_name": e.actor_name, "event_type": e.event_type,
            "entity_type": e.entity_type, "entity_id": e.entity_id, "before": e.before, "after": e.after, "meta": e.meta}


@router.get("/audit")
def audit_log(actor_type: str | None = None, event_type: str | None = None, entity_id: str | None = None,
              days: int | None = None, format: Literal["json", "csv"] = "json", limit: int = 500,
              _: StaffUser = Depends(require_admin), db: Session = Depends(get_db)):
    stmt = select(AuditEvent).order_by(AuditEvent.id.desc())
    if actor_type:
        stmt = stmt.where(AuditEvent.actor_type == actor_type)
    if event_type:
        stmt = stmt.where(AuditEvent.event_type.like(f"{event_type}%"))
    if entity_id:
        stmt = stmt.where(AuditEvent.entity_id == entity_id.upper() if entity_id.upper().startswith("SBIL") else AuditEvent.entity_id == entity_id)
    if days:
        stmt = stmt.where(AuditEvent.at >= datetime.now(UTC) - timedelta(days=days))
    rows = [audit_out(e) for e in db.scalars(stmt.limit(min(limit, 5000)))]
    if format == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["id", "at", "actor_type", "actor_name", "event_type", "entity_type", "entity_id", "before", "after", "meta"])
        for r in rows:
            w.writerow([r[k] for k in ("id", "at", "actor_type", "actor_name", "event_type", "entity_type", "entity_id",
                                       "before", "after", "meta")])
        return Response(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="audit.csv"'})
    types = db.scalars(select(AuditEvent.event_type).distinct()).all()
    return {"rows": rows, "event_types": sorted(types)}


def eval_out(r: EvalRun, full: bool = False) -> dict[str, Any]:
    out = {"id": r.id, "created_at": _iso(r.created_at), "git_sha": r.git_sha, "agent_version": r.agent_version,
           "dataset_version": r.dataset_version, "total": r.total, "passed": r.passed, "pass_rate": r.pass_rate,
           "critical_failures": r.critical_failures, "areas": r.areas}
    if full:
        out["failures"] = r.failures
    return out


@router.get("/evals")
def eval_runs(_: StaffUser = Depends(require_admin), db: Session = Depends(get_db)):
    return [eval_out(r) for r in db.scalars(select(EvalRun).order_by(EvalRun.created_at.desc()))]


@router.get("/evals/{run_id}")
def eval_run(run_id: int, _: StaffUser = Depends(require_admin), db: Session = Depends(get_db)):
    r = db.get(EvalRun, run_id)
    if not r:
        raise HTTPException(404, "Eval run not found")
    return eval_out(r, True)


class EvalRunIn(BaseModel):
    git_sha: str
    agent_version: str
    dataset_version: str
    areas: list[dict[str, Any]]
    failures: list[dict[str, Any]] = []
    critical_failures: int = 0


@router.post("/evals")
def upload_eval_run(body: EvalRunIn, x_service_key: str = Header(default=""), db: Session = Depends(get_db),
                    authorization: str = Header(default="")):
    """The pytest harness uploads results here with the service key (or an admin token)."""
    if x_service_key != get_settings().chatbot_service_key:
        staff = current_staff(authorization, db)
        if staff.role != "admin":
            raise HTTPException(403, "Admins only")
    total = sum(int(a.get("total", 0)) for a in body.areas)
    passed = sum(int(a.get("passed", 0)) for a in body.areas)
    r = EvalRun(**body.model_dump(), total=total, passed=passed, pass_rate=round(passed / total, 4) if total else 0)
    db.add(r)
    db.flush()
    audit.record(db, "eval.run_uploaded", "eval_run", str(r.id), after={"pass_rate": r.pass_rate, "git_sha": r.git_sha})
    db.commit()
    return eval_out(r)


# --- Staff management (admin) ----------------------------------------------------------------


@router.get("/admin/users")
def all_staff(_: StaffUser = Depends(require_admin), db: Session = Depends(get_db)):
    users = db.scalars(select(StaffUser).order_by(StaffUser.id)).all()
    open_counts = dict(db.execute(select(Application.assignee_id, func.count()).where(Application.status.in_(OPEN))
                                  .group_by(Application.assignee_id)).all())
    return [{**staff_out(u), "open_cases": open_counts.get(u.id, 0)} for u in users]


class StaffIn(BaseModel):
    name: str
    email: str
    role: Literal["underwriter", "admin"]
    title: str = ""


@router.post("/admin/users")
def add_staff(body: StaffIn, admin: StaffUser = Depends(require_admin), db: Session = Depends(get_db)):
    if db.scalar(select(StaffUser).where(StaffUser.email == body.email)):
        raise HTTPException(409, "Email already in use")
    u = StaffUser(**body.model_dump())
    db.add(u)
    db.flush()
    audit.by_staff(db, admin, "staff.added", "staff", str(u.id), after=staff_out(u))
    db.commit()
    return staff_out(u)


class StaffPatch(BaseModel):
    role: Literal["underwriter", "admin"] | None = None
    active: bool | None = None
    title: str | None = None


@router.patch("/admin/users/{user_id}")
def update_staff(user_id: int, body: StaffPatch, admin: StaffUser = Depends(require_admin), db: Session = Depends(get_db)):
    u = db.get(StaffUser, user_id)
    if not u:
        raise HTTPException(404, "No such staff user")
    if u.id == admin.id and (body.active is False or body.role == "underwriter"):
        raise HTTPException(409, "You cannot remove your own admin access")
    before = staff_out(u)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(u, k, v)
    audit.by_staff(db, admin, "staff.updated", "staff", str(u.id), before=before, after=staff_out(u))
    db.commit()
    return staff_out(u)
