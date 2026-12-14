
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import RuleSet, StaffUser, now
from ..underwriting import engine
from . import audit


def live(db: Session) -> RuleSet:
    rs = db.scalar(select(RuleSet).where(RuleSet.status == "live").order_by(RuleSet.version.desc()))
    if rs is None:
        rs = RuleSet(version=1, status="live", yaml=engine.default_rules_text(), note="Initial rule set",
                     published_at=now())
        db.add(rs)
        db.flush()
    return rs


def live_rules(db: Session) -> tuple[int, dict]:
    rs = live(db)
    return rs.version, engine.load_rules(rs.yaml)


def get(db: Session, version: int) -> RuleSet:
    rs = db.get(RuleSet, version)
    if rs is None:
        raise HTTPException(404, "Rule set not found")
    return rs


def save_draft(db: Session, yaml_text: str, note: str, staff: StaffUser, based_on: int | None) -> RuleSet:
    try:
        engine.load_rules(yaml_text)
    except engine.RuleSetError as e:
        raise HTTPException(422, {"problems": e.problems}) from e
    nxt = (db.scalar(select(RuleSet.version).order_by(RuleSet.version.desc())) or 0) + 1
    rs = RuleSet(version=nxt, status="draft", yaml=yaml_text, note=note, based_on=based_on or live(db).version,
                 created_by=staff.id)
    db.add(rs)
    db.flush()
    audit.by_staff(db, staff, "ruleset.draft_saved", "ruleset", str(nxt), after={"version": nxt, "note": note},
                   meta={"based_on": rs.based_on})
    return rs


def publish(db: Session, version: int, note: str, staff: StaffUser) -> RuleSet:
    rs = get(db, version)
    old = live(db)
    if rs.version == old.version:
        raise HTTPException(409, "Already live")
    engine.load_rules(rs.yaml)
    old.status = "retired"
    rs.status = "live"
    rs.published_at = now()
    if note:
        rs.note = note
    audit.by_staff(db, staff, "ruleset.published", "ruleset", str(version), before={"live": old.version},
                   after={"live": version}, meta={"note": note})
    return rs
