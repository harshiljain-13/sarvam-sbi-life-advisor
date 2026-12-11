# SBI Life multilingual insurance advisor

Take-home assignment for Sarvam: a life-insurance advisor built on Sarvam Managed Agents that talks with customers in Hindi, Hinglish and other Indian languages. All data is synthetic.

## What it does

- Answers product questions grounded in an SBI Life knowledge base (term, ULIP, endowment, pension, child, health/CI rider).
- Creates an application through a function tool, only after the customer confirms.
- Fills a proposal-form PDF from the conversation and uploaded documents.
- Runs a rule-based first-pass underwriting check (approve / refer / decline).
- Gives staff an admin portal to approve or reject, with the outcome flowing back to the customer.
- Ships with evaluations and an eval report.

## Repository layout

| Path | Purpose |
| --- | --- |
| `apps/chatbot/` | Customer-facing chat UI |
| `apps/staff-portal/` | Staff admin portal |
| `backend/` | API for agent tools, applications, PDFs, underwriting |
| `knowledge-base/` | Product sources and processed KB content |
| `evals/` | Eval datasets, harness and reports |
| `docs/` | Architecture and decision records |
| `data/synthetic/` | Synthetic customer data |
| `scripts/` | Setup and utility scripts |

## Setup

- Local: `backend/README.md` (FastAPI, SQLite or Postgres), `apps/chatbot/README.md`, `apps/staff-portal/README.md`.
  Copy `.env.example` and fill in values. The Sarvam service token stays server-side (chatbot server routes and
  backend) and is never committed or sent to a browser.
- Agents and knowledge base: `agents/README.md`.
- Hosted demo (Render backend + Postgres, two Vercel apps): `docs/DEPLOY.md`.

## Architecture

See [docs/architecture/backend-and-evals-design.md](docs/architecture/backend-and-evals-design.md) (proposal).

## Key decisions and what was ruled out

_TBD. See `docs/decisions/`._

## Evaluations

_TBD. See `evals/`._

## What breaks and what's next

_TBD._

## Demo

_Link or video to be added._
