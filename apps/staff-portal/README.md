# Staff portal

Internal portal for underwriters and admins: work queue with SLA and KPIs, application detail (summary with provenance, proposal PDF, documents, chat transcript, audit) beside the engine verdict and decision panel, rules editor with simulator, conversations, audit log, eval runs and staff admin. Decisions flow back to the customer's chat in their language, with SMS and WhatsApp previews.

Spec: [Staff portal and backend spec](https://claude.ai/artifact/UQ23GP9TYrrx6sEcAXNtRu)

## Run it

Start the backend first (see `backend/README.md`), then:

```bash
cd apps/staff-portal
npm install
npm run dev          # http://localhost:3001
```

`NEXT_PUBLIC_API_URL` points at the backend (default `http://localhost:8000`). It is the only setting, and it is not a secret.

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
