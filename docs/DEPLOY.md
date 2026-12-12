# Deploying the full demo

Three pieces, all from this repo:

| Piece | Host | Root | URL (example) |
|---|---|---|---|
| Backend (FastAPI) + Postgres | Render Blueprint (`render.yaml`) | `backend/` | `https://disha-backend.onrender.com` |
| Customer chatbot (Next.js) | Vercel project 1 (exists) | `apps/chatbot` | `https://sarvam-sbi-life-advisor.vercel.app` |
| Staff portal (Next.js) | Vercel project 2 | `apps/staff-portal` | `https://disha-staff-portal.vercel.app` |

The Sarvam agents are already deployed (ids in `agents/README.md`). The service token goes only into Render and
the chatbot's Vercel project, never into the portal or any `NEXT_PUBLIC_` variable.

## 1. Backend and database (Render)

1. Render dashboard > **New > Blueprint** > pick `harshiljain-13/sarvam-sbi-life-advisor` > Apply.
   It creates `disha-backend` and `disha-db`, wires `DATABASE_URL`, and generates `SESSION_SECRET` and
   `CHATBOT_SERVICE_KEY`. On start it runs `alembic upgrade head` and seeds the synthetic demo data once.
2. In `disha-backend` > Environment, set:
   - `SARVAM_API_KEY` = the Sarvam service token
   - `CORS_ORIGINS` = the staff portal URL from step 3 (comma-separate if more than one)
3. Check `https://<backend>/health` returns `{"ok": true}`.

The Blueprint uses paid instances (about $13 a month on the free Hobby workspace plan): the $7 web service stays
awake, and the $6 Postgres does not expire. To run at $0, set both `plan:` values to `free`: the backend then
sleeps after 15 minutes idle (about a minute to wake) and the database is deleted 30 days after creation.

## 2. Chatbot (existing Vercel project)

Settings > Environment Variables (Production and Preview), then redeploy:

```
AGENT_MODE=sarvam
SARVAM_API_KEY=<Sarvam service token>
SARVAM_DISHA_AGENT_ID=01M9K49M96Q56EQCX7GB8KCFFC
SARVAM_EXTRACTOR_AGENT_ID=01M9K49QFTDM5HJGM6XYV659AZ
STORE_MODE=backend
BACKEND_URL=https://<backend>.onrender.com
BACKEND_SERVICE_KEY=<CHATBOT_SERVICE_KEY value from Render>
# Optional: export every live chat turn to Langfuse (one public trace per chat session, mobile/PAN/Aadhaar masked)
LANGFUSE_LIVE_TRACES=1
LANGFUSE_PUBLIC_KEY=<pk-lf-... or, with an organization key, the project id>
LANGFUSE_SECRET_KEY=<sk-lf-...>
LANGFUSE_BASE_URL=https://us.cloud.langfuse.com
```

## 3. Staff portal (new Vercel project)

Vercel > Add New > Project > same repo > **Root Directory `apps/staff-portal`** > Environment Variables:

```
NEXT_PUBLIC_API_URL=https://<backend>.onrender.com
# Optional: "Trace in Langfuse" link on each conversation (public, not a secret)
NEXT_PUBLIC_LANGFUSE_PROJECT_URL=https://us.cloud.langfuse.com/project/<project id>
```

Deploy, then put its URL into the backend's `CORS_ORIGINS` (step 1.2). Sign in with the role picker
(Priya Nair or Arjun Mehta as underwriters, Kavya Rao as admin).

## 4. Smoke test

1. Chatbot: ask for a term plan in Hinglish, pick it, set cover, verify mobile (OTP `123456`), fill the form,
   upload a synthetic PAN and salary slip, confirm the review card. You get an application id and a tracker.
2. Portal: the application is at the top of the queue with the engine verdict and rule trace. Open it,
   generate the AI summary, approve or request info.
3. Chatbot: within about 15 seconds the decision appears in the open chat in the customer's language, with the
   SMS and WhatsApp previews.

## How state is kept

The chatbot keeps nothing between requests on its own: each request loads the chat session, the saved draft
and the customer profile from the backend (`kv_state` table) and saves them after. Document images are read by
`doc-extractor` inside the upload request, and only the extracted fields are stored; the images are not.
Applications, documents, decisions, messages, transcripts and the audit log live in the backend's own tables.
