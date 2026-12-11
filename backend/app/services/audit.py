from typing import Any

from sqlalchemy.orm import Session

from ..models import AuditEvent, StaffUser


def actor_of(staff: StaffUser | None) -> dict[str, Any]:
    if staff is None:
        return {"actor_type": "system", "actor_id": None, "actor_name": "System"}
    return {"actor_type": "staff", "actor_id": str(staff.id), "actor_name": staff.name}


def record(
    db: Session,
    event_type: str,
    entity_type: str,
    entity_id: str,
    *,
    actor_type: str = "system",
    actor_id: str | None = None,
    actor_name: str = "System",
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
    meta: dict[str, Any] | None = None,
) -> AuditEvent:
    ev = AuditEvent(
        event_type=event_type, entity_type=entity_type, entity_id=str(entity_id), actor_type=actor_type,
        actor_id=actor_id, actor_name=actor_name, before=before, after=after, meta=meta,
    )
    db.add(ev)
    return ev


def by_staff(db: Session, staff: StaffUser | None, event_type: str, entity_type: str, entity_id: str, **kw) -> AuditEvent:
    return record(db, event_type, entity_type, entity_id, **actor_of(staff), **kw)
