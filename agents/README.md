# Sarvam Managed Agents

Agents as code for the SBI Life advisor (`sarvam-agents-client` 0.8.1).

| Agent | Model | Tools | Used by |
|---|---|---|---|
| `disha-advisor` | `sarvam-105b` (fallback `deepseekv4.1-flash-1017`) | KB `sbi-life-products` + 14 function tools in code (live version 14 has all 14), every built-in off (no web search) | chatbot, `AGENT_MODE=sarvam` |
| `doc-extractor` | `deepseekv4.1-flash-1017` (vision) | none, structured output `ExtractionResult` (the eval contract in `evals/extraction/schema.py`) | chatbot uploads |
| `uw-assistant` | `deepseekv4.1-flash-1017` | none, structured output `CaseBrief` | backend, `UW_ASSIST_MODE=sarvam` |

Prompts live in `prompts/`. `disha.md` is the prompt the live `disha-advisor` runs (agent version 14 since 14 December, deployed with `python -m agents.deploy disha-advisor`). `disha-live.md` is the previous live prompt (version 13: v12's prompt plus reply formatting and the Saral rule), kept as the rollback. Prompt-only changes that keep a version's tools and settings go through `python -m agents.prompt_version <agent_id> <prompt file> [--base N] [--deploy]`. How the card tools decide what the customer sees: `docs/architecture/widget-contract.md`. Definitions and tool schemas are in `definitions.py`; the tool bodies run in the
chatbot server (`apps/chatbot/src/lib/agent/sarvam/tools.ts`), which owns the customer's session, so the model
never names the customer. `submit_application` only works after the customer ticks the declaration and taps
Confirm on the review card for the exact draft version (enforced in code, not in the prompt).

## Setup

```sh
python -m venv .venv && .venv/bin/pip install -r agents/requirements.txt
export SARVAM_API_KEY=...            # service token; never commit it
python -m agents.upload_kb           # create the KB and upload knowledge-base/processed/docs (idempotent)
python -m agents.deploy              # deploy all three; prints the ids for the apps' env
python -m agents.deploy --dry-run    # print each agent.json, send nothing
```

Deploying is free; only turns spend credits. Change Disha's model without code: `DISHA_MODEL=deepseekv4.1-flash-1017
python -m agents.deploy disha-advisor`.

## Current deployment (2026-12-11, Harshil's Sarvam account)

```
SARVAM_DISHA_AGENT_ID=01M9K49M96Q56EQCX7GB8KCFFC      # disha-advisor
SARVAM_EXTRACTOR_AGENT_ID=01M9K49QFTDM5HJGM6XYV659AZ  # doc-extractor
SARVAM_UW_AGENT_ID=01M9K49S5SD49QW2WT0Q5XB7MC         # uw-assistant
SARVAM_KB_ID=01M9K3SHGEFRPE8WYEMKGEXAWD               # sbi-life-products, 71/71 docs ready
```

Eval-only agents (same account): `eval-sim-customer` 01M9KNJ56WSJ8325K0F355E7ZR (simulated customer,
`evals/runner/sim_agent.py`, deepseekv4.1-flash) and `doc-extractor-candidate` 01M9KNXHMSZEKVBJVZBK1EZB4P (where the new
extractor contract was tested; the live `doc-extractor` has run that contract since v3, deployed 2026-12-11).
`disha-advisor-candidate` 01M9KTMTJDS86J26PQH5C2KQH8 and `uw-assistant-candidate` 01M9KTJRMVX5HRA8TZ6JV1V2FC hold
new prompts for local eval runs before the real agents get a new live version (`definitions.disha(name=...)`,
`uw_assistant(name=...)`, `doc_extractor(name=...)`).

## Platform notes found while building

- The KB tool is `sarvam_kb_find`; answers carry `[cite:<id>]` markers plus a `data-citations` event. The chatbot
  strips the markers and shows the cited documents as source chips.
- `policyholder-handbook-en` failed ingestion twice (`stage extract/vlm failed: too many visual blocks`): the table of
  contents' dot leaders (`.......`) were read as a visual block. With them removed from the processed markdown it
  ingested (2026-12-12, file_ebc156cb8bd64b948c9db3d20c9fecc0); the KB is 71/71 ready. Avoid long dot runs in KB files.
- Artifact upload into a conversation created with `endUserId` fails with `CHAT_NOT_FOUND`, so doc-extractor
  conversations are created without one.
- A KB must be published to the agent's audience before binding; `deploy.py` passes `publish_bindings=True`
  (the KB holds only public SBI Life documents).
