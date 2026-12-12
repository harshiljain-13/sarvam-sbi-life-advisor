"""Live check of the uw-assistant on 5 seeded synthetic cases: a case summary and a draft note for each.

    cd backend && python -m scripts.uw_assist_live_check <agent id>

Uses a throwaway SQLite database seeded with synthetic applications, calls the agent through the same code path
as the portal (assist._case -> sarvam.run_structured -> assist.apply_brief) and prints what the checks kept,
dropped or replaced. Spends 10 agent turns. Needs the Sarvam token in the environment or a proxy that adds it.
"""
import json
import os
import sys
import tempfile

os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/check.db"
os.environ.setdefault("CHATBOT_SERVICE_KEY", "check")
os.environ.setdefault("SESSION_SECRET", "check")
os.environ["SEED_ON_START"] = "true"

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.db import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Application  # noqa: E402
from app.services import assist, sarvam  # noqa: E402

ACTIONS = {"approve": ("approve", None, []), "refer": ("request_info", None, ["medical_report"]),
           "decline": ("reject", "income", [])}


def main(agent: str) -> int:
    with TestClient(app):
        db = SessionLocal()
        apps = [a for a in db.scalars(select(Application)).all() if a.assessments]
        picked, seen = [], set()
        for a in sorted(apps, key=lambda a: a.id):  # spread over verdicts and languages
            if (a.engine_verdict, a.lang) not in seen and len(picked) < 5:
                seen.add((a.engine_verdict, a.lang))
                picked.append(a)
        bad = 0
        for a in picked:
            action, reason, items = ACTIONS.get(a.engine_verdict or "approve", ACTIONS["approve"])
            kw = {"action": action, "reason_code": reason, "items": items}
            for kind in ("summary", "draft"):
                case = assist._case(a, kind, kw)
                fallback = assist._mock_summary(a) if kind == "summary" else assist._mock_draft(a, action, reason, items)
                brief = sarvam.run_structured(agent, json.dumps(case, ensure_ascii=False, default=str))
                out, checks = assist.apply_brief(case, a, kind, kw, brief, fallback)
                bad += bool(checks.get("fallback")) + len(checks.get("dropped", []))
                print(f"== {a.id} {a.engine_verdict} {a.lang} {kind} {action if kind == 'draft' else ''}")
                if kind == "summary":
                    for b in out["bullets"]:
                        print(f"  - [{b['source']}] {b['text']}")
                    for q in out.get("questions", []):
                        print(f"  ? {q}")
                else:
                    print(f"  note: {out['text']}\n  english: {out.get('english')}")
                if checks:
                    print(f"  checks: {json.dumps(checks, ensure_ascii=False)}")
        db.close()
    print(f"\n{len(picked)} cases, {bad} bullets dropped or notes replaced")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
