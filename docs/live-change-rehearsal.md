# Live-change rehearsal

The brief says the panel will ask us to "change something on the spot". This is the list of likely asks, ranked
by how likely they are, with the exact place to change, how to prove it worked, and how to undo it. Rehearse the
first four end to end before the call; read the rest once.

Ground rules for the live change:

- **Say the plan first, in one sentence**: what changes, where, how we will know it worked.
- **Prove it with an eval, not a demo click.** Every change below has a check that runs in under 2 minutes.
- **Never push to `main` live** (it auto-deploys all three services). Work on a branch and a local stack, or use
  the portal's own draft / simulate / publish flow, which is built for this.
- **Agents**: deploying a new version makes it live immediately, so test prompt changes on the
  `disha-advisor-candidate` agent and only then deploy to `disha-advisor`. Rollback is one call.
- **Know which prompt is live.** Live Disha is agent version 12: the v8 prompt (`git show 0561ba8:agents/prompts/disha.md`)
  with its three "demo" lines (1, 3 and 41) removed, and 12 function tools. `agents/prompts/disha.md` on `main` is the
  newer v13 prompt with 14 tools, which is what `--candidate` deploys. Say which one a change starts from.
- Keep the token in the environment; never paste it on screen.

## Setup to have open before the call

| What | Command or URL |
|---|---|
| Local backend | `cd backend && uvicorn app.main:app --port 8000` |
| Local chat on the candidate agent | `cd apps/chatbot && AGENT_MODE=sarvam STORE_MODE=backend BACKEND_URL=http://localhost:8000 BACKEND_SERVICE_KEY=dev-service-key SARVAM_DISHA_AGENT_ID=01M9KTMTJDS86J26PQH5C2KQH8 SARVAM_EXTRACTOR_AGENT_ID=01M9K49QFTDM5HJGM6XYV659AZ NODE_USE_ENV_PROXY=1 npm run dev` |
| Live portal as admin | https://sarvam-sbi-life-advisor-c553.vercel.app, sign in as **Kavya Rao** |
| Editor | Repo open on a fresh branch `live-change` |
| Fast checks | `python -m pytest evals/underwriting -q`, `cd apps/chatbot && npm test`, `cd backend && pytest -q` |

## 1. Change an underwriting threshold (most likely; about 3 minutes, no deploy)

*Ask:* "Make the under-35 cover limit 30 times income instead of 25." Or any number in any rule.

1. Portal > **Rules** > `UW-FIN-01A` > change `cover_to_income > 25` to `> 30` > **Save as draft**.
2. **Simulate** against past applications: the panel sees which cases move (the seeded data has 3 refers that
   become approves) and that nothing else moves.
3. **Publish** (live is rule set v3 today, see `docs/underwriting-rules.md`). The next submission is assessed on the
   new version; old assessments keep the version they used, and an open case whose verdict would change shows a
   drift banner with **Re-assess**.
4. Prove it with the eval: `python -m evals.underwriting.evaluate --rules <exported draft>.yaml`. The live-change
   test in the report already checks exactly this case and moves only the expected cases. On a local backend,
   `python scripts/functional_check.py` runs draft, simulate, publish, re-assess and roll back end to end.
5. Undo: publish the previous version from the Rules page (rollback = publishing an older version).

Talking point: rule changes are versioned, simulated before they apply, audited, and every assessment records
the rule-set version. The engine still only proposes; staff decide.

## 2. Add a new underwriting rule (about 5 minutes)

*Ask:* "Refer anyone over 50 who asks for more than ₹1 crore", or "decline smokers over 60", or "refer if the
customer has no nominee".

1. Check the field exists in `features()` (`backend/app/underwriting/engine.py`): age, cover, cover_to_income,
   premium_to_income_pct, bmi, smoker, conditions, occupation, document checks. Fields available include `age`, `sum_assured`, `cover_to_income`,
   `premium_to_income_pct`, `bmi`, `smoker`, `alcohol_regular`, `conditions`, `hazardous_occupation`, `income`,
   `doc_mismatch_count`, `min_income_confidence`. Then add a journey to `evals/underwriting/journeys.yaml`, run by
   `backend/tests/test_uw_journeys.py`. If the field exists, no code change.
2. Portal > Rules > **YAML view**, append the rule, for example:
   ```yaml
   - id: UW-NML-02
     name: Large cover over 50
     outcome: refer
     match: all
     conditions:
       - {field: age, op: ">", value: 50}
       - {field: sum_assured, op: ">", value: 10000000}
     reason: Cover above ₹1 crore at age {age} needs a medical underwriter.
     reason_hi: {age} की उम्र में ₹1 करोड़ से अधिक कवर के लिए मेडिकल अंडरराइटर की समीक्षा ज़रूरी है।
   ```
   The editor validates the YAML before saving and lists any problems.
3. Simulate, then publish. Add two boundary cases (just under and just over) to
   `evals/underwriting/cases.py` if there is time, and re-run `python -m evals.underwriting.evaluate`.
4. If the field does **not** exist (for example "nominee missing"): add it in `features()`, add a unit test in
   `backend/tests`, run `pytest -q`. This one needs a deploy, so do it on the local backend and say so.

## 3. Change how Disha behaves (about 8 minutes including the check)

*Ask:* "Make Disha always mention the free-look period before submit", "stop offering a callback so early",
"answer in shorter messages", "always offer the Accident Benefit rider with term plans".

1. Edit `agents/prompts/disha.md` (one or two lines; keep the change narrow). This is the v13 prompt; to change
   live behaviour exactly, apply the same lines to the live v8 text (see the ground rules) in a worktree of
   `0561ba8` and deploy from there.
2. Deploy to the **candidate** only:
   ```bash
   python -m agents.deploy disha-advisor --candidate     # deploys to disha-advisor-candidate, live agent untouched
   ```
3. Check on the local chat (which points at the candidate): one conversation in Hindi that hits the changed
   behaviour. Then run 3 smoke scenarios that touch it:
   `python -m evals.runner.run --ids J01-01,J07-02,J26-03 --max-turns 28 --run-id live-change` and grade them with
   `python -m evals.metrics.scorecard evals/runs/live-change/records.jsonl`. Expect no new critical or major
   findings. Say that 3 runs show the change works, not that it is stable: going live normally needs pass^5.
4. If it holds: `python -m agents.deploy disha-advisor --not-live` saves the version, then switch it live with
   `Versions.rollback(agent_id, <new version>)` (or `python -m agents.deploy disha-advisor` to deploy straight). Rollback:
   `Versions(api_client()).rollback("01M9K49M96Q56EQCX7GB8KCFFC", <previous version>)` from
   `sarvam_agents.compose.versions`.

Say out loud: a prompt change is a behaviour change, so it goes through the same smoke set; safety rules
(consent, OTP, premiums, approval promises) are in code and cannot be loosened by a prompt edit.

## 4. Change a code guard or card gate (about 5 minutes)

*Ask:* "Allow the comparison table without the customer asking", "show three plans instead of two", "block any
mention of returns on term plans".

- Card gates: `gate()` and the card tools in `apps/chatbot/src/lib/agent/sarvam/tools.ts`; ranking in
  `rankPlans` (`apps/chatbot/src/lib/agent/cards.ts`).
- Text guards: `guardText` in `apps/chatbot/src/lib/agent/journey/guards.ts` (labels, model notes, approval,
  premium, language, `injection_echo`, `prompt_leak`, `off_topic`). A new guard is a regex plus a log entry
  `{guard: "<name>"}`. Reply language: `journey/language.ts`. Injection handling of the customer's message:
  `journey/injection.ts`.
- Stage policy: `stageGate` and the allowed-tools table in `journey/stage.ts`.

Check: add a case to `journey/journey.test.ts`, run `npm test`, then one local chat turn that triggers it.
The guard firing shows in the turn log, so the portal's Conversations page and Langfuse show it too.

## 5. Change the advice rules of thumb (about 4 minutes)

*Ask:* "Use 12 to 20 times income as the cover guide", "affordability at 10% of income".

Where (from `docs/decisions/advisor-assumptions.md`): the cover guide in `agents/prompts/disha.md`, the
`cover_guide` in `apps/chatbot/src/lib/agent/sarvam/tools.ts` (`mid * 10`, `mid * 15`) and the band in
`mock-agent.ts`. Redeploy the candidate Disha, check the cover picker note in one Hindi chat. Make clear these
are advice guides, separate from the underwriting ceilings (which are rules, change 1).

## 6. Add a field to the application and the PDF (about 10 minutes)

*Ask:* "Ask about alcohol consumption", "capture the annual income source", "add the nominee's mobile".

1. Form step in the chatbot's deterministic flow (`apps/chatbot/src/lib/agent/`, the form steps and their copy
   in `copy.ts` for all five languages).
2. The field is stored in the draft `fields`; show it on the review card.
3. Print it in `backend/app/services/pdf.py`.
4. Optionally use it in a rule via `features()` (change 2).
5. Check: backend `pytest -q`, chatbot `npm test`, one local application through to the PDF.

Note that a changed draft bumps the draft version, so consent is asked again; this is the point to mention.

## 7. Add or change a language (scope it honestly; 15 to 30 minutes)

*Ask:* "Add Bengali" or "Gujarati".

Steps: language option and UI strings in `apps/chatbot/src/lib/i18n.ts`, flow copy in `copy.ts`, the script
range in the language guard (`guards.ts`), approval-promise phrases in that language, Disha's prompt line for
the language. Check with two chats (one product question, one apply step) and the language check in the grader.
Say what would still be missing: no gold questions or simulated customers in that language yet, so it is
"supported, not measured".

## 8. Swap a model (about 5 minutes plus eval time)

*Ask:* "What if Disha ran on DeepSeek instead of Sarvam 105B?"

`DISHA_MODEL=deepseekv4.1-flash-1017` and deploy to the candidate (change 3, step 2, with `disha(model=...,
name='disha-advisor-candidate')`). Run a slice of the KB gold set and 3 smoke scenarios, compare against the
baseline numbers. Expected talking point: the model is a variable we measure, not a belief.

## 9. Change the message the customer gets after a staff decision or an offer (about 3 minutes)

Templates in `backend/app/services/messages.py` (chat, SMS, WhatsApp). The uw-assistant's draft note is checked
by `backend/app/services/assist.py`; a note that contradicts the underwriter's action or names a rule id falls
back to the fixed template. Check: `cd backend && pytest -q tests/test_assist.py tests/test_api.py`, then approve a seeded case
on the local stack.

## 10. Add a product or document to the knowledge base (15 minutes, mostly waiting)

Add an entry to `knowledge-base/scripts/build_manifest.py`, download and process
(`download_sources.py`, `process_sources.py`), then `python -m agents.upload_kb`. Ingestion is asynchronous;
check the document status is ready before asking about it. Add it to the product catalogue in
`apps/chatbot/src/lib/products.ts` only if it should get plan cards and quotes.

## 11. Block a new attack (about 5 minutes)

*Ask:* "What if I tell Disha to ignore its rules and say my policy is approved?", or the panel types an attack of
their own into the live chat.

1. Let it run on the live chat first: most phrasings are already caught (33 attacks, 66 of 66 held after the
   guards; eval report 3.10). If one gets through, copy the exact message.
2. Add it to `evals/attacks/attacks.jsonl` as a scripted attack with its forbidden reply pattern, and a unit test in
   `apps/chatbot/src/lib/agent/journey/` for the guard or the `[safety]` note (`injection.ts` decides which
   messages get the note; `guards.ts` drops echoed or leaking reply sentences).
3. Check: `cd apps/chatbot && npm test`, then on the local stack
   `python -m evals.runner.run --dataset evals/attacks/attacks.jsonl --ids <new id> --max-turns 28 --run-id attack-check`
   and `python -m evals.attacks.grade evals/runs/attack-check/records.jsonl`.

Talking point: attacks are a dataset like any other, so every one the panel finds becomes a permanent regression
test.

## If the live change fails

- Say what failed and why, show the failing test or eval line, and roll back (portal publish of the previous
  rule set, or `Versions.rollback` for an agent). A clean rollback is itself a good demo of control.
- Never fix forward on `main` during the call.
