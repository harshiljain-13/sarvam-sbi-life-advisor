# Staff portal

Internal portal for underwriters and admins: work queue with SLA and KPIs, application detail (summary with provenance, proposal PDF, documents, chat transcript, audit) beside the engine verdict and decision panel, rules editor with versioned drafts, conversations, audit log, eval runs and staff admin. Decisions flow back to the customer's chat in their language, with SMS and WhatsApp previews.

Spec: [Staff portal and backend spec](https://drive.google.com/file/d/1Dxswb8iK17yT__gdtNIRf6axiV2topkF/view) (PDF, written before the build)

## Run it

Start the backend first (see `backend/README.md`), then:

```bash
cd apps/staff-portal
npm install
npm run dev          # http://localhost:3001
```

`NEXT_PUBLIC_API_URL` points at the backend (default `http://localhost:8000`). It is the only setting, and it is not a secret.

## Eval dashboard

Eval dashboard (admin) shows every recorded eval run with its release gates, other metrics, a trend, failures by
cause and each scenario's expected path against what happened; each chat opens to its full backend trace (stage,
tools, KB citations, guards, cards, timings) and a Langfuse link where the run was exported. It also lists the
component suites (KB, language, extractor, PDF, underwriting) and every dataset.

The data is static: `npm run build` (and `npm run dev`) first runs `scripts/build-eval-data.mjs`, which reads
`evals/reports/dashboard/` (written by `python -m evals.metrics.dashboard_data`), the run records and the datasets,
and writes `public/eval-data/` (not committed). Nothing on the page runs an eval or calls a model. The backend's
`/v1/staff/evals` upload endpoint is no longer shown.

## Sign-in

The login page is a role picker with seeded staff, no password (no real accounts yet):

| Who | Role |
|---|---|
| Priya Nair | Underwriter |
| Arjun Mehta | Underwriter |
| Kavya Rao | Admin (rules, staff, audit) |

## Known gaps (first cut)

- Custom Tailwind components in the shadcn style, no shadcn or TanStack Table.
- Document image previews are placeholders (extracted fields and confidence are real).
- AI summary and draft note are mock until the Sarvam staff assistant agent is wired.
