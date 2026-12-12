"""Customer API. Called only by the chatbot's server routes (X-Service-Key), never from a browser."""

import json
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Path, Response
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..auth import service_key
from ..db import get_db
from ..models import Application, ChatSession, Customer, CustomerMessage, KVState, ToolCall, Turn, now
from ..services import applications as svc
from ..services import pdf

router = APIRouter(prefix="/v1", tags=["customer"], dependencies=[Depends(service_key)])


class DraftIn(BaseModel):
    mobile: str = Field(pattern=r"^[6-9]\d{9}$")
    lang: str = "en"
    session_id: str | None = None
    product_id: str
    sum_assured: int = Field(gt=0)
    term: int = Field(gt=0)
    premium: int = Field(ge=0)
    riders: list[str] = []
    fields: dict[str, Any] = {}
    client_ref: str | None = Field(default=None, max_length=120)


class DraftPatch(BaseModel):
    sum_assured: int | None = None
    term: int | None = None
    premium: int | None = None
    riders: list[str] | None = None
    fields: dict[str, Any] | None = None


class ConsentIn(BaseModel):
    """What the chat server saw when the customer confirmed (review item H6): the tap itself, not a model's claim."""

    tapped_at: datetime
    token_hash: str = Field(min_length=8, max_length=64)  # sha256 of the single-use review-card token, truncated
    draft_version: int        # the backend version being confirmed
    chat_draft_version: int | None = None  # the chat server's draft version shown on the review card
    declaration_ticked: bool = True
    source: str = Field(default="review_card_tap", max_length=40)


class ConfirmIn(BaseModel):
    version: int
    mobile: str
    consent: ConsentIn


class ActorIn(BaseModel):
    mobile: str


class DocumentIn(BaseModel):
    mobile: str
    doc_type: str
    label: str
    filename: str = ""
    extracted: list[dict[str, Any]] = []


class ReplyIn(BaseModel):
    mobile: str
    text: str = ""


class ChangeIn(BaseModel):
    mobile: str
    kind: str
    details: str = ""


class OfferResponseIn(BaseModel):
    mobile: str
    accept: bool


def _owned(db: Session, app_id: str, mobile: str) -> Application:
    app = svc.get(db, app_id)
    if app.customer.mobile != mobile:
        raise HTTPException(404, "Application not found")
    return app


@router.post("/applications")
def create_application(body: DraftIn, db: Session = Depends(get_db)):
    if body.client_ref:
        # A retry of a create whose response was lost: hand back the same application, never a second one.
        existing = db.scalar(select(Application).where(Application.client_ref == body.client_ref))
        if existing:
            if existing.customer.mobile != body.mobile:
                raise HTTPException(409, "client_ref belongs to another customer")
            return {"id": existing.id, "version": existing.version, "status": existing.status, "existing": True,
                    "documents": len(existing.documents)}
    app = svc.create_draft(db, **body.model_dump())
    db.commit()
    return {"id": app.id, "version": app.version, "status": app.status, "existing": False, "documents": 0}


@router.patch("/applications/{app_id}")
def update_application(app_id: str, body: DraftPatch, db: Session = Depends(get_db)):
    app = svc.update_draft(db, svc.get(db, app_id), body.model_dump(exclude_none=True))
    db.commit()
    return {"id": app.id, "version": app.version, "status": app.status}


@router.post("/applications/{app_id}/confirm")
def confirm_application(app_id: str, body: ConfirmIn, db: Session = Depends(get_db)):
    if body.consent.draft_version != body.version:
        raise HTTPException(409, "The consent evidence is for a different version")
    app = svc.confirm(db, _owned(db, app_id, body.mobile), body.version, body.mobile,
                      evidence=body.consent.model_dump(mode="json"))
    db.commit()
    return {"id": app.id, "version": app.version, "status": app.status}


@router.post("/applications/{app_id}/submit")
def submit_application(app_id: str, body: ActorIn, db: Session = Depends(get_db)):
    app = svc.submit(db, _owned(db, app_id, body.mobile), body.mobile)
    db.commit()
    return svc.customer_view(app)


@router.post("/applications/{app_id}/documents")
def upload_document(app_id: str, body: DocumentIn, db: Session = Depends(get_db)):
    app = _owned(db, app_id, body.mobile)
    d = svc.add_document(db, app, body.doc_type, body.label, body.filename, body.extracted, body.mobile)
    db.commit()
    return {"id": d.id}


@router.post("/applications/{app_id}/reply")
def reply_to_request(app_id: str, body: ReplyIn, db: Session = Depends(get_db)):
    app = svc.customer_reply(db, _owned(db, app_id, body.mobile), body.text, body.mobile)
    db.commit()
    return svc.customer_view(app)


@router.post("/applications/{app_id}/offer-response")
def respond_to_offer(app_id: str, body: OfferResponseIn, db: Session = Depends(get_db)):
    """The customer's answer to a lower-cover offer, from the chat after OTP. Owner check is the verified mobile."""
    app = svc.customer_offer_response(db, _owned(db, app_id, body.mobile), body.accept, body.mobile)
    db.commit()
    return svc.customer_view(app)


@router.post("/applications/{app_id}/change-requests")
def request_change(app_id: str, body: ChangeIn, db: Session = Depends(get_db)):
    """A verified customer asks to change a submitted application. Recorded for the underwriter, never applied."""
    app = _owned(db, app_id, body.mobile)
    cr = svc.add_change_request(db, app, body.kind, body.details, body.mobile)
    db.commit()
    return svc.change_request_out(cr)


LOOKUP_TRIES = 3
LOOKUP_LOCK = timedelta(minutes=15)


def _lookup_lock(db: Session, app_id: str) -> KVState:
    key = f"lookup_fail:{app_id.upper()}"
    row = db.get(KVState, key)
    if not row:
        row = KVState(key=key, value={"fails": 0, "until": None})
        db.add(row)
    return row


@router.get("/applications/{app_id}/status")
def application_status(app_id: str, dob: str | None = None, mobile: str | None = None, db: Session = Depends(get_db)):
    """Lookup by app ID needs the matching DOB or mobile (the chatbot's fallback when OTP is not used).
    Application IDs are sequential, so 3 wrong dates of birth for one ID lock it for 15 minutes (423). A locked ID
    answers 423 even to the right date of birth. Unknown IDs answer 404 like a wrong date of birth."""
    lock = _lookup_lock(db, app_id)
    until = lock.value.get("until")
    if until and datetime.fromisoformat(until) > now():
        db.rollback()
        raise HTTPException(423, "Too many wrong tries; try again later or verify with OTP")
    app = db.get(Application, app_id.upper()) or db.get(Application, app_id)
    view = svc.customer_view(app) if app else None
    if not view or not ((dob and dob == view["dob"]) or (mobile and mobile == app.customer.mobile)):
        fails = int(lock.value.get("fails", 0)) + 1
        lock.value = {"fails": 0, "until": (now() + LOOKUP_LOCK).isoformat()} if fails >= LOOKUP_TRIES \
            else {"fails": fails, "until": None}
        db.commit()
        raise HTTPException(423 if fails >= LOOKUP_TRIES else 404, "Application not found")
    if lock.value.get("fails"):
        lock.value = {"fails": 0, "until": None}
    db.commit()
    return view


@router.get("/applications/{app_id}/pdf")
def application_pdf(app_id: str, db: Session = Depends(get_db)):
    app = svc.get(db, app_id)
    return Response(pdf.render(app), media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="{app.id}.pdf"'})


@router.get("/customers/{mobile}/applications")
def customer_applications(mobile: str, db: Session = Depends(get_db)):
    cust = db.scalar(select(Customer).where(Customer.mobile == mobile))
    if not cust:
        return []
    apps = db.scalars(select(Application).where(Application.customer_id == cust.id,
                                                Application.status.not_in(["draft", "confirmed"]))
                      .order_by(Application.created_at.desc())).all()
    return [svc.customer_view(a) for a in apps]


class ToolCallIn(BaseModel):
    name: str
    args: dict[str, Any] = {}
    result: dict[str, Any] = {}
    ok: bool = True
    duration_ms: int = 0


class ChatLogIn(BaseModel):
    session_id: str
    lang: str = "en"
    mobile: str | None = None
    user_text: str | None = None
    assistant_text: str = ""
    steps: list[str] = []
    widgets: list[str] = []
    latency_ms: int | None = None
    error: str | None = None
    tool_calls: list[ToolCallIn] = []
    outcome: str | None = None
    # Which agent produced the turn, e.g. "disha-advisor v7" or "mock-0.1". Older chatbots leave it out.
    agent_version: str | None = Field(default=None, max_length=40)


@router.post("/chat/log")
def log_turn(body: ChatLogIn, db: Session = Depends(get_db)):
    """The chatbot logs each turn here so staff can read transcripts and evals can replay sessions."""
    s = db.get(ChatSession, body.session_id)
    if s is None:
        s = ChatSession(id=body.session_id, lang=body.lang)
        db.add(s)
    s.lang = body.lang
    s.last_at = now()
    if body.mobile and not s.customer_id:
        s.customer_id = svc.get_customer(db, body.mobile, lang=body.lang).id
    if body.outcome:
        s.outcome = body.outcome
    if body.agent_version:
        s.agent_version = body.agent_version
    if body.user_text:
        s.turns.append(Turn(role="user", text=body.user_text))
    if body.assistant_text or body.widgets or body.error:
        s.turns.append(Turn(role="assistant", text=body.assistant_text, steps=body.steps, widgets=body.widgets,
                            latency_ms=body.latency_ms, error=body.error))
    for t in body.tool_calls:
        s.tool_calls.append(ToolCall(**t.model_dump()))
    db.commit()
    return {"ok": True}


@router.get("/chat/sessions/{session_id}/updates")
def session_updates(session_id: str, mobile: str | None = None, db: Session = Depends(get_db)):
    """Staff decisions not yet shown in this chat. Marked delivered once returned."""
    conds = [Application.session_id == session_id]
    if mobile:
        cust = db.scalar(select(Customer).where(Customer.mobile == mobile))
        if cust:
            conds.append(Application.customer_id == cust.id)
    msgs = db.scalars(select(CustomerMessage).join(Application).where(
        or_(*conds), CustomerMessage.channel == "chat", CustomerMessage.delivered_at.is_(None)
    ).order_by(CustomerMessage.id)).all()
    out = []
    for msg in msgs:
        app = db.get(Application, msg.application_id)
        previews = [x for x in app.messages if x.channel != "chat" and x.kind == msg.kind]
        out.append({"kind": msg.kind, "text": msg.text, "application": svc.customer_view(app),
                    "previews": [{"channel": p.channel, "text": p.text} for p in previews[-2:]]})
        msg.delivered_at = datetime.now(UTC)
        if app.session_id:
            sess = db.get(ChatSession, app.session_id)
            if sess:
                sess.turns.append(Turn(role="staff", text=msg.text))
    db.commit()
    return out


# ---------------------------------------------------------------------------------------------------------------
# Chat-server state. The chatbot keeps no state between requests on its own instances; it loads and saves the
# conversation state here (see apps/chatbot/src/lib/persist.ts).

STATE_KEY = r"^(session|draft|customer|upload):[A-Za-z0-9_.:-]{1,180}$"


class StateIn(BaseModel):
    value: dict[str, Any]


@router.get("/state/{key}")
def get_state(key: str = Path(pattern=STATE_KEY), db: Session = Depends(get_db)):
    row = db.get(KVState, key)
    if not row:
        raise HTTPException(404, "not found")
    return {"key": key, "value": row.value}


@router.put("/state/{key}")
def put_state(body: StateIn, key: str = Path(pattern=STATE_KEY), db: Session = Depends(get_db)):
    if len(json.dumps(body.value)) > 512_000:
        raise HTTPException(413, "state too large")
    row = db.get(KVState, key)
    if row:
        row.value = body.value
        row.updated_at = now()
    else:
        db.add(KVState(key=key, value=body.value))
    db.commit()
    return {"key": key, "ok": True}
