# Chatbot (customer-facing) · "Disha"

Customer web chat for the SBI Life advisor. A mock SBI Life site with a chat launcher, and a full-page chat app at `/chat`. Not affiliated with SBI Life; all customer data is synthetic.

Spec: [Disha chatbot spec](https://drive.google.com/file/d/1d1sgBN3eubBFojGrWMG3b3NodsARN5MF/view) (PDF, written before the build)

## Run it

```bash
cd apps/chatbot
npm install
npm run dev          # http://localhost:3000
```

`AGENT_MODE=mock` is the default. `AGENT_MODE=sarvam` runs the live Sarvam agents (`src/lib/agent/sarvam`): free text, quick replies and the review confirmation go to `disha-advisor`, which answers from the SBI Life knowledge base and drives the widgets through function tools executed in this server; the secure form steps (OTP, proposal form, uploads, cover picker) stay deterministic. Uploaded images are read by `doc-extractor`. If Sarvam is unreachable a turn falls back to the mock agent. Needs `SARVAM_API_KEY`, `SARVAM_DISHA_AGENT_ID` and `SARVAM_EXTRACTOR_AGENT_ID` (see `agents/README.md`). The Sarvam service token must only ever live in the server environment, never in browser code or the repo.

### Backend mode

By default applications live in memory. To use the FastAPI backend (so staff decisions in the portal reach the chat), set these in `apps/chatbot/.env.local`:

```bash
STORE_MODE=backend
BACKEND_URL=http://localhost:8000
BACKEND_SERVICE_KEY=dev-service-key   # must match CHATBOT_SERVICE_KEY on the backend
```

These are read only by server routes (`src/lib/backend.ts` is `server-only`). In backend mode the chat logs every turn and tool call to the backend, and an open chat checks for underwriter updates every 8 seconds.

## Test data

| What | Value |
|---|---|
| OTP (any number) | `123456` (3 wrong tries lock the number for 5 minutes) |
| Returning customer, application under review | mobile `9876500001` (Ramesh), app `SBIL-2026-004812`, DOB `1988-06-14` |
| Returning customer, approved app + saved draft | mobile `9876500002` (Priya), app `SBIL-2026-004779`, DOB `1993-02-03` |

## What is in the first cut

- Landing: mock SBI Life site, category tiles, launcher with nudge. Desktop opens a 420px side panel; mobile opens `/chat`.
- Chat home: greeting, disclosure, "continue where you left off", four starters, language switcher (English, Hindi, Hinglish, Marathi, Tamil).
- Journey A, product enquiry to application: discovery chips → plan carousel → compare table → cover sliders with indicative premium → OTP → form steps → ID and income upload with extraction check → review card → explicit Confirm → submit → status tracker, plus a filled proposal PDF (`/api/pdf/[id]`).
- Journey B, application status: by mobile + OTP, or by application ID + DOB.
- Friendly thinking steps and source chips on answers; avatar moods.
- Guards: confirmation token (submit only works after the customer taps Confirm on the latest draft), prompt-injection refusal, out-of-scope topics, "talk to a human" callback, admit-and-escalate on unknown questions.

## Pincode lookup

`/api/pincode/[code]` returns city, state and post-office localities from `data/pincodes.json` (19,097 pincodes), built by `scripts/build-pincodes.mjs` from the India Post directory in the MIT-licensed npm package `india-pincode-lookup` (data.gov.in, 2015 snapshot; Telangana districts are remapped from Andhra Pradesh). It runs server-side, so the 2.4 MB table never reaches the browser.

## Layout

```
src/app/            pages (/, /chat) and API routes (chat stream, confirm, session, upload, quote, pdf)
src/lib/agent/      agent adapter + mock agent state machine and copy
src/lib/            types, i18n, products (KB stand-in), in-memory store, formatting
src/components/     landing, chat shell, avatar, widgets
```

## Known gaps (first cut)

- Mock agent with scripted replies and a regex FAQ instead of the Sarvam agent + knowledge base.
- Agent replies in Marathi and Tamil fall back to English; UI chrome is translated.
- Document extraction is simulated; store is in-memory (resets on restart).
- Premiums are synthetic indicative numbers, not SBI Life rates.
- Custom components on Tailwind + Motion instead of shadcn/ui; SVG + Motion avatar instead of Rive.
