# Runner: simulated customers against the real chat

Step 3 of the eval plan. A simulated customer (a Sarvam agent on a different model from Disha) has a whole
conversation with Disha through the chatbot's own `/api/chat`, so every run exercises the real prompt, tools,
cards, consent gate and logging. Each scenario becomes one JSONL record that the trajectory grader reads.

| Piece | File | What it does |
|---|---|---|
| Simulator | `sim_agent.py`, `prompts/sim_customer.md` | Plays the persona in `simulator_brief`; returns a structured move: type, tap a button, choose or compare plans, use a card, confirm, leave |
| Hands | `run.py` (`Session.act`) | Turns a move on a card into the request the UI would send. Cards are filled from `personas.py` (DOB, mobile + demo OTP, form, uploads), never invented by the model. Consent: a confirm token is requested only when the simulator chose `confirm_submit` on a review card |
| Persona facts and documents | `personas.py`, `docs/` | Synthetic DOB, PAN, mobile, address, nominee per persona, plus a watermarked PAN and salary slip that match them |
| Splits | `splits.py` → `datasets/splits.json` | Split by journey (no near-copies across sides): 136 dev, 52 held-out (16 journeys). Smoke set = 30 dev scenarios, one per journey, critical first, spread over languages |
| Langfuse | `langfuse_export.py` | One public trace per scenario run (OpenTelemetry spans: root, a span per turn, a tool span per tool call), grader verdicts as scores, `langfuse_links.json` next to the records. Our JSONL stays the record. Needs `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL` as environment secrets |

## Running it

The runner talks to a local stack, so eval sessions never appear in the live staff portal:

```sh
# backend (SQLite, mock UW assistant)
cd backend && DATABASE_URL=sqlite:////tmp/eval.db CHATBOT_SERVICE_KEY=k SESSION_SECRET=s uvicorn app.main:app --port 8000
# chatbot, live Sarvam agents, logging to that backend
cd apps/chatbot && AGENT_MODE=sarvam STORE_MODE=backend BACKEND_URL=http://localhost:8000 BACKEND_SERVICE_KEY=k \
  SARVAM_DISHA_AGENT_ID=... SARVAM_EXTRACTOR_AGENT_ID=... SARVAM_API_KEY=... npx next build && npx next start -p 3000

python -m evals.runner.sim_agent                         # once: deploy the simulator, prints its id
python -m evals.runner.run --set smoke --workers 6       # or --ids J01-01,J07-02, --repeat 5 for pass^5
python -m evals.trajectory.grade evals/runs/<run>/records.jsonl --scenarios evals/datasets/customer_journeys.jsonl
python -m evals.runner.langfuse_export evals/runs/<run>/records.jsonl --grades evals/reports/trajectory/<stamp>.jsonl
python -m pytest evals/runner -q                         # offline tests, no credits
```

`meta.json` next to each run's records holds the dataset hash, the live agent versions, the simulator model and
token totals, so a score is only ever compared with a score from the same dataset and agent versions.

**Repeat bar (decided 2026-12-12):** with `--repeat 5`, a scenario counts as reliable when it passes at least 4 of
its 5 runs and none of the 5 has a critical finding.

## Limits to keep in mind

- The simulator is an LLM too. It sometimes taps when a person would type, or leaves early. Its moves and its
  one-line reason are in every record (`sim_action`, `sim_note`), so a failure can be traced to Disha or to the
  simulator before it is counted.
- A scenario stops at 16 customer turns. `max_turns` endings are reported separately; they usually mean a loop.
- Stages D (explain trade-offs) and G (decide) leave no tool trace; the judge grades them later (step 6).
