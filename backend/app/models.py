from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, event
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

# The seed script backdates synthetic history by setting this; everything else uses the real clock.
CLOCK: ContextVar[datetime | None] = ContextVar("CLOCK", default=None)


def now() -> datetime:
    return CLOCK.get() or datetime.now(UTC)


# Application lifecycle. The backend enforces every transition (see services/applications.py).
DRAFT = "draft"
CONFIRMED = "confirmed"
SUBMITTED = "submitted"
UNDERWRITING_DONE = "underwriting_done"
IN_REVIEW = "in_review"
AWAITING_CUSTOMER = "awaiting_customer"
APPROVED = "approved"
REJECTED = "rejected"
STATUSES = [DRAFT, CONFIRMED, SUBMITTED, UNDERWRITING_DONE, IN_REVIEW, AWAITING_CUSTOMER, APPROVED, REJECTED]


class Customer(Base):
    __tablename__ = "customers"
    id: Mapped[int] = mapped_column(primary_key=True)
    mobile: Mapped[str] = mapped_column(String(15), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120), default="")
    dob: Mapped[str | None] = mapped_column(String(10))
    city: Mapped[str | None] = mapped_column(String(80))
    lang: Mapped[str] = mapped_column(String(10), default="en")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class StaffUser(Base):
    __tablename__ = "staff_users"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(160), unique=True)
    role: Mapped[str] = mapped_column(String(20))  # underwriter | admin
    title: Mapped[str] = mapped_column(String(120), default="")
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ChatSession(Base):
    __tablename__ = "chat_sessions"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    customer_id: Mapped[int | None] = mapped_column(ForeignKey("customers.id"))
    lang: Mapped[str] = mapped_column(String(10), default="en")
    agent_version: Mapped[str] = mapped_column(String(40), default="mock-0.1")
    outcome: Mapped[str] = mapped_column(String(30), default="in_progress")  # applied, status_check, dropped, out_of_scope
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    last_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    turns: Mapped[list["Turn"]] = relationship(order_by="Turn.id", cascade="all, delete-orphan")
    tool_calls: Mapped[list["ToolCall"]] = relationship(order_by="ToolCall.id", cascade="all, delete-orphan")


class KVState(Base):
    """Chat-server working state (conversation state, saved drafts, upload extractions), keyed by the chatbot.
    Lets the chatbot run on stateless serverless instances. Not business data: applications live in their own
    tables. Keys look like session:<id>, draft:<mobile>, customer:<mobile>, upload:<id>."""

    __tablename__ = "kv_state"
    key: Mapped[str] = mapped_column(String(200), primary_key=True)
    value: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class Turn(Base):
    __tablename__ = "turns"
    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("chat_sessions.id"), index=True)
    role: Mapped[str] = mapped_column(String(10))  # user | assistant | staff
    text: Mapped[str] = mapped_column(Text, default="")
    text_en: Mapped[str | None] = mapped_column(Text)
    steps: Mapped[list[str]] = mapped_column(JSON, default=list)
    widgets: Mapped[list[str]] = mapped_column(JSON, default=list)
    latency_ms: Mapped[int | None] = mapped_column(Integer)
    error: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ToolCall(Base):
    __tablename__ = "tool_calls"
    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("chat_sessions.id"), index=True)
    name: Mapped[str] = mapped_column(String(60))
    args: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    result: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    ok: Mapped[bool] = mapped_column(Boolean, default=True)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Application(Base):
    __tablename__ = "applications"
    id: Mapped[str] = mapped_column(String(24), primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"), index=True)
    session_id: Mapped[str | None] = mapped_column(String(64), index=True)
    # Idempotency key from the chat server (chat session + confirmed draft version): a retried create after a lost
    # response returns this application instead of making a second one (review item M1).
    client_ref: Mapped[str | None] = mapped_column(String(120), unique=True)
    product_id: Mapped[str] = mapped_column(String(60))
    product_name: Mapped[str] = mapped_column(String(120))
    product_kind: Mapped[str] = mapped_column(String(30), default="term")
    sum_assured: Mapped[int] = mapped_column(Integer)
    term: Mapped[int] = mapped_column(Integer)
    premium: Mapped[int] = mapped_column(Integer)
    riders: Mapped[list[str]] = mapped_column(JSON, default=list)
    fields: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    lang: Mapped[str] = mapped_column(String(10), default="en")
    status: Mapped[str] = mapped_column(String(24), default=DRAFT, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    confirmed_version: Mapped[int | None] = mapped_column(Integer)
    assignee_id: Mapped[int | None] = mapped_column(ForeignKey("staff_users.id"))
    ruleset_version: Mapped[int | None] = mapped_column(Integer)
    engine_verdict: Mapped[str | None] = mapped_column(String(10))
    info_request: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    picked_up_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)

    customer: Mapped[Customer] = relationship()
    assignee: Mapped[StaffUser | None] = relationship()
    documents: Mapped[list["Document"]] = relationship(order_by="Document.id", cascade="all, delete-orphan")
    assessments: Mapped[list["UnderwritingAssessment"]] = relationship(
        order_by="UnderwritingAssessment.id", cascade="all, delete-orphan"
    )
    decisions: Mapped[list["StaffDecision"]] = relationship(order_by="StaffDecision.id", cascade="all, delete-orphan")
    messages: Mapped[list["CustomerMessage"]] = relationship(order_by="CustomerMessage.id", cascade="all, delete-orphan")
    change_requests: Mapped[list["ChangeRequest"]] = relationship(order_by="ChangeRequest.id", cascade="all, delete-orphan")


class ApplicationVersion(Base):
    """Snapshot of exactly what the customer saw on the review card when they confirmed."""

    __tablename__ = "application_versions"
    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    snapshot: Mapped[dict[str, Any]] = mapped_column(JSON)
    confirmed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Document(Base):
    __tablename__ = "documents"
    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id"), index=True)
    doc_type: Mapped[str] = mapped_column(String(30))  # id | income | address | medical | other
    label: Mapped[str] = mapped_column(String(120))
    filename: Mapped[str] = mapped_column(String(200), default="")
    # [{key, label, value, confidence, customer_value?}]
    extracted: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class UnderwritingAssessment(Base):
    __tablename__ = "underwriting_assessments"
    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id"), index=True)
    ruleset_version: Mapped[int] = mapped_column(Integer)
    verdict: Mapped[str] = mapped_column(String(10))  # approve | refer | decline
    features: Mapped[dict[str, Any]] = mapped_column(JSON)
    trace: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class StaffDecision(Base):
    __tablename__ = "staff_decisions"
    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id"), index=True)
    staff_id: Mapped[int] = mapped_column(ForeignKey("staff_users.id"))
    action: Mapped[str] = mapped_column(String(20))  # approve | reject | request_info
    reason_code: Mapped[str | None] = mapped_column(String(40))
    note: Mapped[str] = mapped_column(Text)
    items: Mapped[list[str]] = mapped_column(JSON, default=list)
    customer_message: Mapped[str] = mapped_column(Text, default="")
    engine_verdict: Mapped[str | None] = mapped_column(String(10))
    override: Mapped[bool] = mapped_column(Boolean, default=False)
    override_reason: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    staff: Mapped[StaffUser] = relationship()


class CustomerMessage(Base):
    __tablename__ = "customer_messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id"), index=True)
    channel: Mapped[str] = mapped_column(String(20))  # chat | sms_preview | whatsapp_preview
    lang: Mapped[str] = mapped_column(String(10))
    kind: Mapped[str] = mapped_column(String(20), default="decision")  # approved | rejected | info_requested
    text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


CHANGE_KINDS = ["cover_or_term", "nominee", "address_or_email", "health", "occupation", "income", "other"]
# Changes that alter what underwriting assessed: the underwriter must look again before deciding.
MATERIAL_CHANGES = {"cover_or_term", "health", "occupation", "income"}


class ChangeRequest(Base):
    """A verified customer asked to change a submitted application. The form itself is never edited from the chat:
    the request waits for the underwriter, who resolves it (request info, decide, or ask for a fresh application)."""

    __tablename__ = "change_requests"
    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id"), index=True)
    kind: Mapped[str] = mapped_column(String(30))
    details: Mapped[str] = mapped_column(Text, default="")
    material: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(10), default="open")  # open | resolved
    resolution: Mapped[str | None] = mapped_column(Text)
    resolved_by: Mapped[str | None] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RuleSet(Base):
    __tablename__ = "rulesets"
    version: Mapped[int] = mapped_column(Integer, primary_key=True)
    status: Mapped[str] = mapped_column(String(10), default="draft")  # draft | live | retired
    yaml: Mapped[str] = mapped_column(Text)
    note: Mapped[str] = mapped_column(Text, default="")
    based_on: Mapped[int | None] = mapped_column(Integer)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("staff_users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


# Rule simulations were removed from the portal (14 Dec 2026); the table is kept so the existing schema still maps.
class Simulation(Base):
    __tablename__ = "simulations"
    id: Mapped[int] = mapped_column(primary_key=True)
    ruleset_version: Mapped[int] = mapped_column(Integer)
    base_version: Mapped[int] = mapped_column(Integer)
    days: Mapped[int] = mapped_column(Integer, default=30)
    summary: Mapped[dict[str, Any]] = mapped_column(JSON)
    changed: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("staff_users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AIGeneration(Base):
    __tablename__ = "ai_generations"
    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[str] = mapped_column(ForeignKey("applications.id"), index=True)
    kind: Mapped[str] = mapped_column(String(20))  # summary | draft_note
    lang: Mapped[str] = mapped_column(String(10), default="en")
    output: Mapped[dict[str, Any]] = mapped_column(JSON)
    agent_version: Mapped[str] = mapped_column(String(40))
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    staff_id: Mapped[int | None] = mapped_column(ForeignKey("staff_users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class EvalRun(Base):
    __tablename__ = "eval_runs"
    id: Mapped[int] = mapped_column(primary_key=True)
    git_sha: Mapped[str] = mapped_column(String(40))
    agent_version: Mapped[str] = mapped_column(String(40))
    dataset_version: Mapped[str] = mapped_column(String(40))
    total: Mapped[int] = mapped_column(Integer)
    passed: Mapped[int] = mapped_column(Integer)
    pass_rate: Mapped[float] = mapped_column(Float)
    critical_failures: Mapped[int] = mapped_column(Integer, default=0)
    # [{area, name, total, passed, gate}]
    areas: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    # [{case_id, area, severity, expected, got, judge_reason, transcript:[{role,text}]}]
    failures: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AuditEvent(Base):
    """Append-only. The ORM refuses updates and deletes, and database triggers do the same."""

    __tablename__ = "audit_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    actor_type: Mapped[str] = mapped_column(String(12))  # customer | staff | system | agent
    actor_id: Mapped[str | None] = mapped_column(String(40))
    actor_name: Mapped[str] = mapped_column(String(120), default="")
    event_type: Mapped[str] = mapped_column(String(40), index=True)
    entity_type: Mapped[str] = mapped_column(String(20))
    entity_id: Mapped[str] = mapped_column(String(40), index=True)
    before: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    after: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    meta: Mapped[dict[str, Any] | None] = mapped_column(JSON)


class AuditImmutableError(RuntimeError):
    pass


@event.listens_for(AuditEvent, "before_update")
def _no_update(*_):
    raise AuditImmutableError("audit_events is append-only")


@event.listens_for(AuditEvent, "before_delete")
def _no_delete(*_):
    raise AuditImmutableError("audit_events is append-only")


# Same guarantee at the database level, for anything that bypasses the ORM.
AUDIT_TRIGGERS = {
    "sqlite": [
        "CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_events "
        "BEGIN SELECT RAISE(ABORT, 'audit_events is append-only'); END;",
        "CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_events "
        "BEGIN SELECT RAISE(ABORT, 'audit_events is append-only'); END;",
    ],
    "postgresql": [
        "CREATE OR REPLACE FUNCTION audit_append_only() RETURNS trigger AS $$ "
        "BEGIN RAISE EXCEPTION 'audit_events is append-only'; END; $$ LANGUAGE plpgsql;",
        "DROP TRIGGER IF EXISTS audit_no_change ON audit_events;",
        "CREATE TRIGGER audit_no_change BEFORE UPDATE OR DELETE ON audit_events "
        "FOR EACH ROW EXECUTE FUNCTION audit_append_only();",
    ],
}
