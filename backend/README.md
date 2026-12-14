# Backend (FastAPI)

One API shared by the customer chatbot and the staff portal. It stores customers, applications (with versioned drafts and consent), documents, underwriting assessments, staff decisions, customer messages, chat transcripts with tool calls, rule sets, simulations, AI-assist generations, eval runs and an append-only audit log.

Spec: [Staff portal and backend spec](https://drive.google.com/file/d/1QOBWFbMVE6wLcY4FMiY6_RzQfps7M7oB/view) (PDF, written before the build)

## Run it

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000     # http://localhost:8000/docs
```

On first start with an empty database it seeds synthetic data (3 staff, 42 applications, transcripts in 5 languages, one eval run). Reset any time with `python -m app.seed --reset`.

Tests and lint:

```bash
pytest           # 35 tests: rules engine, consent, state machine, round trips, roles, audit immutability
ruff check .
```

Migrations: local dev uses SQLite and `create_all`. For Postgres (Render, see `docs/DEPLOY.md`), set `DATABASE_URL` and run `alembic upgrade head`. The initial migration also installs the audit-log triggers that block UPDATE and DELETE.

## Environment

| Variable | Default | Notes |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./dev.db` | `postgresql://...` is rewritten to the psycopg driver |
| `SESSION_SECRET` | dev value | Signs staff session tokens. Set a long random value when deployed |
| `CHATBOT_SERVICE_KEY` | `dev-service-key` | The chatbot's server routes send it as `X-Service-Key`. Never sent from a browser |
| `CORS_ORIGINS` | `http://localhost:3001,http://localhost:3000` | Staff portal origin(s) |
| `UW_ASSIST_MODE` | `mock` | `sarvam` calls the staff-only `uw-assistant` agent (falls back to mock if Sarvam is unavailable) |
| `SARVAM_API_KEY`, `SARVAM_UW_AGENT_ID` | empty | Server-side only |
| `SLA_HOURS` | `24` | Queue SLA |
| `SEED_ON_START` | `true` | Seed when the database is empty |

## How it fits together

- **Customer API** (`/v1/...`, needs `X-Service-Key`): create and update drafts, confirm (bound to a draft version), submit (409 unless the current version is confirmed), upload documents, reply to an info request, status lookup (needs DOB or mobile), proposal PDF, chat-turn logging, and pending staff updates for an open chat.
- **Staff API** (`/v1/staff/...`, Bearer token from the role picker): queue and KPIs, application detail, pick up and decide (approve, reject with reason code, request more info; overrides of the engine need a reason), AI summary and draft note, rules editor with draft and publish, conversations, audit log with CSV export, eval runs, staff admin.
- **Underwriting** (`app/underwriting/`): YAML rules, worst outcome wins (decline > refer > approve), and every assessment stores a full trace. Rule changes are versioned: save a draft, publish, roll back by publishing an older version.
- **Application states**: draft → confirmed → submitted → underwriting_done → in_review → approved | rejected | awaiting_customer (returns to underwriting_done after the customer replies). Illegal moves return 409.
- **Audit log** is append-only at both the ORM and the database (triggers).

## Live change walkthrough

In the portal, open Rules, edit `UW-FIN-01A` (under 35, cover-to-income) from 25 to 30, save as draft, then Publish from the version history. The next submission is assessed on the new version, and open cases the new rules would decide differently show a Re-assess banner.
