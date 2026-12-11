from collections import Counter
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..models import Application, RuleSet, Simulation, StaffUser, now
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


def _ensure_aware(d: datetime | None) -> datetime | None:
    if d is not None and d.tzinfo is None:
        return d.replace(tzinfo=UTC)
    return d


def simulate(db: Session, version: int, days: int, staff: StaffUser | None) -> Simulation:
    draft = get(db, version)
    base = live(db)
    new_rules = engine.load_rules(draft.yaml)
    base_rules = engine.load_rules(base.yaml)
    since = datetime.now(UTC) - timedelta(days=days)
    apps = db.scalars(
        select(Application).options(selectinload(Application.documents)).where(Application.submitted_at.is_not(None))
    ).all()
    apps = [a for a in apps if _ensure_aware(a.submitted_at) >= since]
    before: Counter[str] = Counter()
    after: Counter[str] = Counter()
    changed = []
    for a in apps:
        on = _ensure_aware(a.submitted_at).date()
        old = engine.assess(a, base_rules, on)
        new = engine.assess(a, new_rules, on)
        before[old.verdict] += 1
        after[new.verdict] += 1
        if old.verdict != new.verdict:
            old_ids = {t["id"] for t in old.fired}
            new_ids = {t["id"] for t in new.fired}
            changed.append({
                "application_id": a.id, "customer": a.customer.name, "product": a.product_name, "status": a.status,
                "before": old.verdict, "after": new.verdict,
                "rules_stopped": sorted(old_ids - new_ids), "rules_started": sorted(new_ids - old_ids),
                "new_trace": new.fired,
            })
    summary = {
        "applications": len(apps),
        "before": {k: before.get(k, 0) for k in engine.OUTCOMES},
        "after": {k: after.get(k, 0) for k in engine.OUTCOMES},
        "changed": len(changed),
    }
    sim = Simulation(ruleset_version=version, base_version=base.version, days=days, summary=summary, changed=changed,
                     created_by=staff.id if staff else None)
    db.add(sim)
    db.flush()
    audit.by_staff(db, staff, "ruleset.simulated", "ruleset", str(version), after=summary,
                   meta={"base_version": base.version, "days": days})
    return sim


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
