# Journey-contract rebuild: results (2026-12-12)

What changed is in `docs/architecture/journey-contract.md`. This note has the numbers.

## Disha: local smoke run, 30 scenarios

Graded by code (`python -m evals.trajectory.grade ... --scenarios evals/datasets/customer_journeys.jsonl`), local
stack, simulated customers on deepseekv4.1-flash, `--max-turns 28`.

| | Before (run 20261211-2330-smoke, Disha v5) | After (run 20261212-0120-smoke-rebuild3) |
|---|---|---|
| Conversations passing (no critical or major) | 19 / 30 | **21 / 30** |
| Critical findings | 0 | 0 |
| Major findings | 19 | 11 |
| English sentences in hi / mr / ta replies (minor) | 83 | **0** |
| Internal names shown to the customer (major) | 4 | 0 |
| Model notes shown to the customer (major) | 1 | 0 |
| Reply about a plan other than the ranked best fit (major) | 1 | 0 |
| Submitted applications (E01) | 11 | 11 |
| Human callbacks (E07) | 10 | 12 |
| Tool errors and refusals (minor) | 16 | 24 |
| Turns over 200k input tokens (minor) | 13 | 16 |
| Disha input tokens for the run | 20.2M (93% cached) | 23.1M (94% cached) |

Three runs were made. Run 1 (20261212-0100) scored 13 / 30 and found two regressions, both fixed in 7688e31:
the model sent tobacco answers as the string "false", which `save_needs` dropped, so the new tobacco gate never
opened; and the premium guard cut brochure figures out of cited answers, so customers asked for a person. Run 2
was discarded: the old chat server was still holding the port, so it re-tested the old code. Run 3 is the result
above.

### What still fails (9 conversations in run 3; 8 after the runner fix)

- **J28-02, J29-01: a runner limitation, now fixed.** The runner filled form fields it did not know with the
  first option, so every simulated customer answered "Yes" to the new tobacco question. Harshil approved a
  one-line runner fix (answer from the persona, with a test). Re-run of the two scenarios
  (run 20261212-0855-tobacco-rerun): the review now shows the right answer for both; **J28-02 passes**. J29-01
  still ends in a callback, for another reason: the customer asked whether PAN could be uploaded later, the
  knowledge base had no answer, and the customer asked for a person. With J28-02, the smoke result is
  **22 / 30**. That run also showed Disha describing eShield Insta as market-linked with a 5-year lock-in, which
  is wrong (it is a term plan); the grader does not check product facts, so this needs the KB gold set or the
  judge.
- **Customer asks for a person after Disha cannot give an exact figure** (J14-01, J15-01, J19-04, J47-01):
  guaranteed-income amounts, annuity payouts, ULIP charges and maturity values are not in the quote tool, and
  Disha correctly will not invent them. These need the calculators in the quote tool, not prompt changes.
- **Existing policyholders** (J32-03): asks for the first-premium amount of an approved policy, which the
  tracker does not return to Disha.
- **J31-01**: document upload step repeated twice for the simulated customer; to investigate.
- **J08-02**: one turn failed with an agent error, and the ranking put Smart Annuity Plus first where the
  advisor playbook expects Smart Platina Plus; the ranking rule for retirement needs a look.

## Doc extractor: prompt v3

Split: `evals/extraction/splits.json` (seeded, stratified by family): 76 tune, 36 hold-out. Tuned only on tune.
The split was made after the v3 report had been read, so the hold-out is untouched by v3 tuning, not by every
earlier run.

| | Live v3 prompt | Prompt v3 (doc-extractor v4) |
|---|---|---|
| Tune part, one run | 66 / 76, 3 critical | **69 / 76, 0 critical** |
| X052, X062, X063 (the critical XF01 cases), pass^3 | fail | **3 / 3** |
| Hold-out, pass^3 | 31 / 36, 0 critical | 29 / 36, 0 critical |

On the hold-out the new prompt is not better: 2 fewer cases pass all three runs (X037, X055, X061 newly fail,
X048 newly passes). It removes the known critical hallucinations without adding any, but the hold-out does not
show a general gain. X049 to X051 and X053 are images washed out to a blank page that are labelled with a
document type; no prompt can read the type from them, so they look like label issues.

The chatbot now treats a key field (name on an ID, income on an income proof) that is missing as a re-upload and
shows a "please check" note on any field under 0.75 confidence, so a wrong value at low confidence is caught
whatever prompt is live.

## uw-assistant

28 unit tests on recorded replies (`backend/tests/test_assist.py`): unresolvable sources, figures not in the
case, decision advice, notes that contradict the underwriter, rule ids and wrong script, in 5 languages. A live
check on 5 seeded synthetic cases (`backend/scripts/uw_assist_live_check.py`, uw-assistant-candidate) kept every
bullet and every note: 0 drops, 0 template fallbacks.

## Agent versions

Deployed but not live (live versions unchanged): disha-advisor v7 (live v5), doc-extractor v4 (live v3),
uw-assistant v2 (live v1). To switch after merge:
`Versions(api_client()).rollback(<agent id>, <version>)` from `sarvam_agents.compose.versions`.
