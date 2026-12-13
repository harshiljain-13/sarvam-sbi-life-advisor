from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m
from ..catalog import allowed_riders, product
from ..models import (
    Application,
    ApplicationVersion,
    ChangeRequest,
    Customer,
    CustomerMessage,
    Document,
    StaffDecision,
    StaffUser,
    UnderwritingAssessment,
    now,
)
from ..underwriting import engine
from . import audit, messages, rules

# Allowed transitions. Anything else is a 409 and writes nothing.
TRANSITIONS: dict[str, set[str]] = {
    m.DRAFT: {m.CONFIRMED},
    m.CONFIRMED: {m.DRAFT, m.SUBMITTED},
    m.SUBMITTED: {m.UNDERWRITING_DONE},
    m.UNDERWRITING_DONE: {m.IN_REVIEW},
    m.IN_REVIEW: {m.APPROVED, m.REJECTED, m.AWAITING_CUSTOMER},
    m.AWAITING_CUSTOMER: {m.UNDERWRITING_DONE, m.IN_REVIEW},
    m.APPROVED: set(),
    m.REJECTED: set(),
}


def move(app: Application, to: str) -> str:
    frm = app.status
    if to not in TRANSITIONS.get(frm, set()):
        raise HTTPException(409, f"Cannot move application from {frm} to {to}")
    app.status = to
    return frm


def next_id(db: Session) -> str:
    year = datetime.now(UTC).year
    prefix = f"SBIL-{year}-"
    last = db.scalar(select(Application.id).where(Application.id.like(f"{prefix}%")).order_by(Application.id.desc()))
    n = int(last.rsplit("-", 1)[1]) + 1 if last else 4821
    return f"{prefix}{n:06d}"


def get_customer(db: Session, mobile: str, *, name: str = "", dob: str | None = None, lang: str = "en") -> Customer:
    c = db.scalar(select(Customer).where(Customer.mobile == mobile))
    if c is None:
        c = Customer(mobile=mobile, name=name, dob=dob, lang=lang)
        db.add(c)
        db.flush()
    else:
        if name and not c.name:
            c.name = name
        if dob and not c.dob:
            c.dob = dob
        c.lang = lang or c.lang
    return c


def get(db: Session, app_id: str) -> Application:
    app = db.get(Application, app_id.upper())
    if app is None:
        raise HTTPException(404, "Application not found")
    return app


def create_draft(db: Session, *, mobile: str, lang: str, session_id: str | None, product_id: str, sum_assured: int,
                 term: int, premium: int, riders: list[str], fields: dict[str, Any], app_id: str | None = None,
                 client_ref: str | None = None) -> Application:
    p = product(product_id)
    cust = get_customer(db, mobile, name=fields.get("fullName", ""), dob=fields.get("dob"), lang=lang)
    app = Application(id=app_id or next_id(db), customer_id=cust.id, session_id=session_id, product_id=product_id,
                      product_name=p["name"], product_kind=p["kind"], sum_assured=sum_assured, term=term,
                      premium=premium, riders=allowed_riders(product_id, riders), fields=fields, lang=lang,
                      status=m.DRAFT, version=1,
                      client_ref=client_ref)
    db.add(app)
    db.flush()
    audit.record(db, "application.draft_created", "application", app.id, actor_type="customer", actor_id=mobile,
                 actor_name=cust.name or mobile, after={"product": p["name"], "sum_assured": sum_assured})
    return app


def update_draft(db: Session, app: Application, changes: dict[str, Any]) -> Application:
    if app.status not in (m.DRAFT, m.CONFIRMED):
        raise HTTPException(409, "Only a draft can be changed")
    if app.status == m.CONFIRMED:
        move(app, m.DRAFT)  # any change invalidates the customer's confirmation
    for k in ("sum_assured", "term", "premium", "riders"):
        if k in changes and changes[k] is not None:
            setattr(app, k, allowed_riders(app.product_id, changes[k]) if k == "riders" else changes[k])
    if changes.get("fields"):
        app.fields = {**app.fields, **changes["fields"]}
    app.version += 1
    app.confirmed_version = None
    return app


def snapshot(app: Application) -> dict[str, Any]:
    return {"product": app.product_name, "sum_assured": app.sum_assured, "term": app.term, "premium": app.premium,
            "riders": app.riders, "fields": app.fields, "version": app.version}


def confirm(db: Session, app: Application, version: int, actor: str,
            evidence: dict[str, Any] | None = None) -> Application:
    """Called when the customer taps Confirm on the review card. Binds consent to one exact version.

    `evidence` is the tap as the chat server recorded it (time, hashed single-use token, version, declaration);
    it goes into the audit log so the consent is evidenced by the customer's action, not asserted (review item H6).
    """
    if version != app.version:
        raise HTTPException(409, "The details changed after review; show the review card again")
    move(app, m.CONFIRMED)
    app.confirmed_version = version
    db.add(ApplicationVersion(application_id=app.id, version=version,
                              snapshot={**snapshot(app), **({"consent": evidence} if evidence else {})}))
    audit.record(db, "application.confirmed", "application", app.id, actor_type="customer", actor_id=actor,
                 actor_name=app.customer.name or actor, after={"version": version},
                 meta={"consent": evidence} if evidence else None)
    return app


def run_underwriting(db: Session, app: Application, *, on=None) -> UnderwritingAssessment:
    version, rs = rules.live_rules(db)
    result = engine.assess(app, rs, on)
    a = UnderwritingAssessment(application_id=app.id, ruleset_version=version, verdict=result.verdict,
                               features=result.features, trace=result.trace)
    db.add(a)
    app.ruleset_version = version
    app.engine_verdict = result.verdict
    audit.record(db, "underwriting.assessed", "application", app.id, after={"verdict": result.verdict,
                 "ruleset_version": version, "fired": [t["id"] for t in result.fired]})
    return a


def submit(db: Session, app: Application, actor: str, *, at: datetime | None = None) -> Application:
    if app.status != m.CONFIRMED or app.confirmed_version != app.version:
        raise HTTPException(409, "The customer has not confirmed the current version")
    move(app, m.SUBMITTED)
    app.submitted_at = at or now()
    audit.record(db, "application.submitted", "application", app.id, actor_type="customer", actor_id=actor,
                 actor_name=app.customer.name or actor, after={"version": app.version}, meta={"at": app.submitted_at.isoformat()})
    db.flush()
    run_underwriting(db, app, on=app.submitted_at.date())
    move(app, m.UNDERWRITING_DONE)
    return app


def add_document(db: Session, app: Application, doc_type: str, label: str, filename: str,
                 extracted: list[dict[str, Any]], actor: str) -> Document:
    d = Document(application_id=app.id, doc_type=doc_type, label=label, filename=filename, extracted=extracted)
    app.documents.append(d)
    audit.record(db, "document.uploaded", "application", app.id, actor_type="customer", actor_id=actor,
                 actor_name=app.customer.name or actor, after={"doc_type": doc_type, "label": label})
    return d


def customer_reply(db: Session, app: Application, text: str, actor: str) -> Application:
    """Customer answered a request for more info. Re-run underwriting and put the case back in the queue."""
    if app.status != m.AWAITING_CUSTOMER:
        raise HTTPException(409, "No information was requested")
    if (app.info_request or {}).get("kind") == "counter_offer":
        raise HTTPException(409, "This is an offer: answer it with accept or decline")
    req = dict(app.info_request or {})
    req["answered_at"] = now().isoformat()
    if text:
        req["reply"] = text
    app.info_request = req
    audit.record(db, "customer.info_provided", "application", app.id, actor_type="customer", actor_id=actor,
                 actor_name=app.customer.name or actor, after={"reply": text[:200] if text else None})
    db.flush()
    run_underwriting(db, app)
    move(app, m.UNDERWRITING_DONE)
    return app


def customer_offer_response(db: Session, app: Application, accept: bool, actor: str) -> Application:
    """Customer accepted or declined a lower-cover offer. The case goes back to the underwriter, who approves at the
    offered cover (apply_offer) after an acceptance, or decides again after a decline. Terms change only then."""
    req = dict(app.info_request or {})
    if app.status != m.AWAITING_CUSTOMER or req.get("kind") != "counter_offer" or not req.get("offer"):
        raise HTTPException(409, "There is no open offer on this application")
    offer = req["offer"]
    req["answered_at"] = now().isoformat()
    req["offer_response"] = "accepted" if accept else "declined"
    req["reply"] = (f"Accepted the offer: cover {messages.fmt_amount(offer['sum_assured'])} at about ₹{messages._grouped(offer['premium'])} a year"
                    if accept else f"Declined the offer of {messages.fmt_amount(offer['sum_assured'])}; wants the original cover reviewed")
    app.info_request = req
    audit.record(db, "customer.offer_accepted" if accept else "customer.offer_declined", "application", app.id,
                 actor_type="customer", actor_id=actor, actor_name=app.customer.name or actor,
                 after={"offer_response": req["offer_response"], "sum_assured": offer["sum_assured"], "premium": offer["premium"]})
    db.flush()
    move(app, m.UNDERWRITING_DONE)
    return app


def add_change_request(db: Session, app: Application, kind: str, details: str, actor: str) -> ChangeRequest:
    """A verified customer asked to change a submitted application. Recorded for the underwriter; the form and the
    engine verdict stay as submitted until the underwriter acts."""
    if kind not in m.CHANGE_KINDS:
        raise HTTPException(422, f"Unknown change: {kind}")
    if app.status in (m.DRAFT, m.CONFIRMED):
        raise HTTPException(409, "A draft can be edited directly")
    if app.status == m.REJECTED:
        raise HTTPException(409, "This application was not approved; a new application is needed")
    cr = ChangeRequest(application_id=app.id, kind=kind, details=details.strip()[:1000],
                       material=kind in m.MATERIAL_CHANGES)
    app.change_requests.append(cr)
    db.flush()
    audit.record(db, "customer.change_requested", "application", app.id, actor_type="customer", actor_id=actor,
                 actor_name=app.customer.name or actor, after={"kind": kind, "details": cr.details[:200],
                                                               "material": cr.material})
    return cr


def resolve_change_request(db: Session, app: Application, cr_id: int, staff: StaffUser, resolution: str) -> ChangeRequest:
    cr = next((c for c in app.change_requests if c.id == cr_id), None)
    if not cr:
        raise HTTPException(404, "Change request not found")
    if cr.status != "open":
        raise HTTPException(409, "Already resolved")
    if not resolution.strip():
        raise HTTPException(422, "Say how it was handled")
    cr.status, cr.resolution, cr.resolved_by, cr.resolved_at = "resolved", resolution.strip()[:1000], staff.name, now()
    audit.by_staff(db, staff, "change_request.resolved", "application", app.id,
                   after={"id": cr.id, "kind": cr.kind, "resolution": cr.resolution[:200]})
    return cr


def change_request_out(c: ChangeRequest) -> dict[str, Any]:
    return {"id": c.id, "kind": c.kind, "details": c.details, "material": c.material, "status": c.status,
            "resolution": c.resolution, "resolved_by": c.resolved_by,
            "created_at": c.created_at.isoformat() if c.created_at else None,
            "resolved_at": c.resolved_at.isoformat() if c.resolved_at else None}


def pick_up(db: Session, app: Application, staff: StaffUser, *, reassign_to: StaffUser | None = None) -> Application:
    target = reassign_to or staff
    if reassign_to and staff.role != "admin":
        raise HTTPException(403, "Only an admin can reassign")
    if app.status == m.UNDERWRITING_DONE:
        move(app, m.IN_REVIEW)
        app.picked_up_at = now()
    elif app.status not in (m.IN_REVIEW, m.AWAITING_CUSTOMER):
        raise HTTPException(409, f"Cannot pick up an application in {app.status}")
    elif app.assignee_id and app.assignee_id != staff.id and not reassign_to:
        raise HTTPException(409, "Already assigned to someone else")
    before = app.assignee_id
    app.assignee_id = target.id
    audit.by_staff(db, staff, "application.picked_up" if not reassign_to else "application.reassigned", "application",
                   app.id, before={"assignee_id": before}, after={"assignee_id": target.id, "assignee": target.name})
    return app


COVER_STEP = 500_000  # offers are rounded down to the nearest Rs 5 lakh
MIN_OFFER = 1_000_000


def offer_for(app: Application) -> dict[str, Any] | None:
    """The largest cover the fired income-multiple rule allows (and the non-medical limit, if that fired too).

    Premium is scaled in proportion to cover and labelled indicative; the quote engine is in the chat app.
    """
    a = app.assessments[-1] if app.assessments else None
    if not a or not app.sum_assured:
        return None
    income = (a.features or {}).get("annual_income")
    fired = [t for t in a.trace if t["fired"]]
    multiple = next((c["value"] for t in fired for c in t["conditions"]
                     if c["field"] == "cover_to_income" and c["op"] in (">", ">=")), None)
    if not income or multiple is None:
        return None
    cap = int(float(multiple) * income) // COVER_STEP * COVER_STEP
    nml = next((c["value"] for t in fired for c in t["conditions"] if c["field"] == "sum_assured" and c["op"] in (">", ">=")), None)
    if nml is not None:
        cap = min(cap, int(nml) // COVER_STEP * COVER_STEP)
    if cap < MIN_OFFER or cap >= app.sum_assured:
        return None
    premium = round((app.premium or 0) * cap / app.sum_assured / 10) * 10
    return {"sum_assured": cap, "premium": premium, "multiple": float(multiple), "rule": next(
        t["id"] for t in fired if any(c["field"] == "cover_to_income" for c in t["conditions"]))}


def live_preview(db: Session, app: Application) -> dict[str, Any] | None:
    """What the live ruleset would say, when the case was assessed on an older version."""
    latest = app.assessments[-1] if app.assessments else None
    version, rs = rules.live_rules(db)
    if not latest or latest.ruleset_version == version or app.status in (m.APPROVED, m.REJECTED):
        return None
    r = engine.assess(app, rs)
    now_fired = [t["id"] for t in r.fired]
    was = [t["id"] for t in latest.trace if t["fired"]]
    if r.verdict == latest.verdict and now_fired == was:
        return None
    return {"ruleset_version": version, "verdict": r.verdict, "fired": now_fired,
            "stopped": [x for x in was if x not in now_fired], "started": [x for x in now_fired if x not in was]}


def reassess(db: Session, app: Application, staff: StaffUser) -> UnderwritingAssessment:
    if app.status in (m.APPROVED, m.REJECTED):
        raise HTTPException(409, "Decided cases keep the assessment they were decided on")
    before = app.engine_verdict
    a = run_underwriting(db, app)
    audit.by_staff(db, staff, "assessment.rerun", "application", app.id, before={"verdict": before},
                   after={"verdict": a.verdict, "ruleset_version": a.ruleset_version})
    return a


def decide(db: Session, app: Application, staff: StaffUser, *, action: str, note: str, reason_code: str | None,
           items: list[str], customer_message: str | None, override_reason: str | None,
           apply_offer: bool = False) -> StaffDecision:
    if app.assignee_id != staff.id:
        raise HTTPException(403, "Only the assigned underwriter can decide this case")
    if app.status == m.UNDERWRITING_DONE:
        move(app, m.IN_REVIEW)
    if app.status != m.IN_REVIEW:
        raise HTTPException(409, f"Cannot decide an application in {app.status}")
    if not note.strip():
        raise HTTPException(422, "A note is required")
    if action == "reject" and reason_code not in messages.REJECT_REASONS:
        raise HTTPException(422, "Pick a reason for the rejection")
    if action == "request_info" and not items:
        raise HTTPException(422, "Pick what you need from the customer")
    offer = None
    if action == "counter_offer":
        offer = offer_for(app)
        if not offer:
            raise HTTPException(409, "No lower cover fits this case")
    ir = app.info_request or {}
    accepted = ir.get("offer") if apply_offer else None
    if apply_offer and (action != "approve" or not accepted):
        raise HTTPException(409, "There is no offer on this case to apply")
    if apply_offer and ir.get("offer_response") != "accepted":
        raise HTTPException(409, "The customer has not accepted the offer")
    if accepted:
        old = {"sum_assured": app.sum_assured, "premium": app.premium}
        app.sum_assured, app.premium = accepted["sum_assured"], accepted["premium"]
        audit.by_staff(db, staff, "application.terms_changed", "application", app.id, before=old,
                       after={"sum_assured": app.sum_assured, "premium": app.premium}, meta={"why": "customer accepted the offer"})
        db.flush()
        run_underwriting(db, app)
    verdict = app.engine_verdict
    override = (action in ("approve", "counter_offer") and verdict == "decline") or (action == "reject" and verdict == "approve")
    if override and not (override_reason or "").strip():
        raise HTTPException(422, "Going against the engine needs an override reason")

    if offer:
        default = messages.counter_offer(app.lang, app.id, app.sum_assured, offer["sum_assured"], offer["premium"])
    else:
        default = messages.default_message(action, app.lang, app.id, app.product_name, reason_code, items,
                                           cover=app.sum_assured if action == "approve" else None)
    text = (customer_message or "").strip() or default
    target = {"approve": m.APPROVED, "reject": m.REJECTED, "request_info": m.AWAITING_CUSTOMER,
              "counter_offer": m.AWAITING_CUSTOMER}[action]
    frm = move(app, target)
    if action == "request_info":
        app.info_request = {"items": items, "message": text, "requested_at": now().isoformat(), "by": staff.name}
    elif offer:
        app.info_request = {"kind": "counter_offer", "items": [], "offer": offer, "message": text,
                            "requested_at": now().isoformat(), "by": staff.name}
    else:
        app.decided_at = now()
    dec = StaffDecision(application_id=app.id, staff_id=staff.id, action=action, reason_code=reason_code, note=note,
                        items=items, customer_message=text, engine_verdict=verdict, override=override,
                        override_reason=override_reason if override else None)
    app.decisions.append(dec)
    kind = {"approve": "approved", "reject": "rejected", "request_info": "info_requested", "counter_offer": "offer_made"}[action]
    app.messages.append(CustomerMessage(application_id=app.id, channel="chat", lang=app.lang, kind=kind, text=text))
    app.messages.append(CustomerMessage(application_id=app.id, channel="sms_preview", lang=app.lang, kind=kind,
                                        text=messages.sms_preview(text, app.id), delivered_at=now()))
    app.messages.append(CustomerMessage(application_id=app.id, channel="whatsapp_preview", lang=app.lang, kind=kind,
                                        text=text, delivered_at=now()))
    event = {"approve": "decision.approved", "reject": "decision.rejected", "request_info": "decision.info_requested",
             "counter_offer": "decision.offer_made"}[action]
    audit.by_staff(db, staff, event, "application", app.id, before={"status": frm}, after={"status": app.status},
                   meta={"note": note, "reason_code": reason_code, "items": items, "engine_verdict": verdict,
                         **({"offer": offer} if offer else {}), **({"applied_offer": accepted} if accepted else {})})
    if override:
        audit.by_staff(db, staff, "decision.override", "application", app.id,
                       meta={"engine_verdict": verdict, "action": action, "override_reason": override_reason})
    audit.record(db, "customer.notified", "application", app.id, after={"channels": ["chat", "sms_preview",
                 "whatsapp_preview"], "lang": app.lang, "kind": kind})
    return dec


# --- Read models -----------------------------------------------------------------------------

CUSTOMER_STATUS = {
    m.DRAFT: "DRAFT", m.CONFIRMED: "DRAFT", m.SUBMITTED: "UNDER_REVIEW", m.UNDERWRITING_DONE: "UNDER_REVIEW",
    m.IN_REVIEW: "UNDER_REVIEW", m.AWAITING_CUSTOMER: "NEEDS_INFO", m.APPROVED: "APPROVED", m.REJECTED: "REJECTED",
}


def customer_view(app: Application) -> dict[str, Any]:
    """What the chatbot may show the customer. No engine verdict, no internal notes."""
    hist = []
    if app.submitted_at:
        hist += [{"status": "SUBMITTED", "at": app.submitted_at.date().isoformat()},
                 {"status": "UNDER_REVIEW", "at": app.submitted_at.date().isoformat()}]
    if app.info_request:
        hist.append({"status": "NEEDS_INFO", "at": app.info_request.get("requested_at", "")[:10]})
    if app.decided_at and app.status in (m.APPROVED, m.REJECTED):
        hist.append({"status": CUSTOMER_STATUS[app.status], "at": app.decided_at.date().isoformat()})
    chat = [x for x in app.messages if x.channel == "chat"]
    return {
        "id": app.id, "customerMobile": app.customer.mobile, "productId": app.product_id, "productName": app.product_name,
        "cover": app.sum_assured, "term": app.term, "premium": app.premium, "status": CUSTOMER_STATUS[app.status],
        "history": hist, "dob": app.fields.get("dob") or app.customer.dob or "", "details": app.fields,
        "lang": app.lang,
        "infoRequest": {"items": app.info_request.get("items", []), "message": app.info_request.get("message", ""),
                        "kind": app.info_request.get("kind", "info"),
                        # Only what the customer may see: never the rule id or the income multiple.
                        "offer": {"sumAssured": o["sum_assured"], "premium": o["premium"], "previousCover": app.sum_assured}
                        if (o := app.info_request.get("offer")) else None}
        if app.status == m.AWAITING_CUSTOMER and app.info_request else None,
        "lastMessage": chat[-1].text if chat else None,
        "changeRequests": [{"kind": c.kind, "status": c.status} for c in app.change_requests],
    }
