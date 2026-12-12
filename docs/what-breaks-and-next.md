# What breaks, what we'd fix next, and what it takes to go live

Status as of 12 December 2026 (Disha v7, doc-extractor v4, uw-assistant v2, underwriting rule set v2 live).
Every item below was found by an eval run or while building; the run or file is named so it can be checked.

## What breaks today

### Things a customer would notice

| # | What breaks | Evidence | Impact | Mitigation in place |
|---|---|---|---|---|
| 1 | **Exact figures the quote tool does not compute.** Guaranteed-income amounts, annuity payouts, ULIP charges and maturity values are not in the quote tool. Disha correctly refuses to invent them, but customers who want a number then ask for a person | Smoke run 3: J14-01, J15-01, J19-04, J47-01 end in a callback | Lost sales on savings, annuity and ULIP journeys; no safety risk | Premium guard drops any figure no tool produced; callback offered |
| 2 | **Wrong product facts in free text.** Once, Disha described eShield Insta (a term plan) as market-linked with a 5-year lock-in | Run 20261212-0855-tobacco-rerun. The trajectory grader does not check facts | Mis-selling risk: the most serious open issue | KB gold set catches some (88 / 116); a fact-checking judge layer is not built yet |
| 3 | **KB answers miss gold numbers.** 28 of 116 gold questions fail, mostly a missing number or a punt on an answerable question | KB baseline (Disha v5): answerable 69 / 97 | Customer gets a vaguer answer than the document supports | Unanswerable questions are handled right (19 / 19) |
| 4 | **Proposal PDF is Latin script only.** A name or address typed in Devanagari or Tamil prints as "(see chat transcript)" | `backend/app/services/pdf.py` uses fpdf core fonts | The PDF is incomplete for a Hindi-first customer | Transcript and structured fields are in the portal; PDF hash is still frozen on submit |
| 5 | **Recommendation ranking disagrees with the playbook in some retirement and savings cases.** Smart Annuity Plus ranked first where a human advisor picks Smart Platina Plus; Smart Platina Plus where eWealth Plus was expected | J08-02, J19-04 | A defensible but not best-fit first suggestion | The alternative is always shown with its trade-off |
| 6 | **Status questions beyond the tracker.** "When will my policy number come?" or "what is my first premium?" for an approved case have no data behind them | J32-03, J36-01 | Callback instead of an answer | Disha does not guess; callback |
| 7 | **Upload step repeated once** for a simulated customer | J31-01, not yet reproduced | Friction | Third failed upload offers "Talk to a human" |
| 8 | **Marathi and Tamil are thinner than Hindi.** The language guard removes English sentences, but the fixed application-flow copy has less polish in mr / ta, and the KB gold set has no mr / ta questions | Steps 3-4 report; KB gold set covers en / hi / hinglish only | Lower quality in two of the five languages | Hindi and Hinglish are the measured bar; mr / ta are labelled as supported, not proven |

### Things the risk team would notice

| # | What breaks | Evidence | Impact |
|---|---|---|---|
| 9 | **Extractor hold-out did not improve.** Prompt v3 removed the known critical hallucinations on the tune set (0 critical) but on the hold-out passes 29 / 36 at pass^3 vs 31 / 36 for the previous prompt. Failing cases vary run to run at temperature 0 | `evals/reports/extraction/` | Wrong values at low confidence reach the "please check" card; a confident wrong value is possible |
| 10 | **One too-lenient underwriting case.** "दिल की बीमारी, 2020 में स्टेंट" (heart disease typed in Hindi) is referred, where the guideline says decline | U149, `KNOWN_TOO_LENIENT` | Errs towards a human, never towards approval |
| 11 | **Conversation release gate not met.** 22 / 30 on the smoke set with 0 critical. pass^5 on the critical scenarios and the held-out 52 have not been run at full size yet | Smoke run 3 + tobacco re-run | We can say "0 critical in what we ran", not "ready" |
| 12 | **No LLM judge yet for tone, fluency and claim-level faithfulness**, and no native-speaker review of Hindi at scale | Eval strategy v2, L2 / L3 / L4 judge rows | Language quality is measured by script detection and spot checks only |
| 13 | **Cost and latency.** About 23M Disha input tokens per 30-conversation smoke run (94% cached); 16 turns went over 200k input tokens; p95 reply about 16 s in the earlier run | Smoke run reports | Expensive at scale; slow turns feel broken on mobile |
| 14 | **Demo-grade identity and auth.** Mock OTP `123456`, staff sign-in is a role picker with no password, one shared service key between chat server and backend | `backend/app/auth.py`, `apps/chatbot` | Fine for a demo, unacceptable in production |
| 15 | **Single region, single instance, no queue.** One Render web instance and a 0.1-CPU Postgres; a Sarvam outage falls back to the scripted mock agent | `render.yaml` | No redundancy; mock fallback must be off in production |
| 16 | **Cosmetic: live chats show agent version "mock-0.1" in the portal** because the chat server does not send `agent_version` | Portal Conversations page | Audit trail shows the wrong agent version for chat turns |

## What we'd fix next, in order

1. **Put the calculators into the quote tool** (guaranteed income, annuity payout, ULIP charges and illustrated
   maturity at 4% and 8%). Fixes the largest group of failed conversations (1) without loosening the premium guard.
2. **A fact-check layer for product claims.** Extend the KB gold set into claim-level checks and add the narrow
   Sarvam judge (different model from Disha) for claim support, calibrated against Harshil's labels with kappa
   reported. Fixes (2) and (3), and gives the risk team a measured rate of unsupported claims.
3. **Run the release gate properly:** pass^5 on the ~30 critical scenarios and the 52 held-out scenarios once,
   frozen, with the disagreement list adjudicated.
4. **Devanagari and Tamil in the PDF** with an embedded Noto font (or WeasyPrint), plus a PDF-vs-draft parse
   check in the evals (4).
5. **Ranking rules for retirement and savings** reviewed with the playbook, then re-run J08 and J19 (5).
6. **Extractor**: re-label the four washed-out images (X049 to X051, X053), add pass^k to the extractor gate, and
   cross-check extracted name and DOB against the form in code for every upload (9).
7. **Cost**: shorter context per turn (recap plus last few turns, not the full conversation), and cache the KB
   answer for repeated product questions (13).
8. Send `agent_version` with every turn (16) and expose the rule-set and agent versions on the case header.

## What it takes to put this in front of real customers

**Product and data**

- Real SBI Life rate tables, benefit illustrations and the Board-approved underwriting policy, replacing our
  synthetic premiums and the documented rules of thumb (cover 10 to 15x income, premium within about 15%).
- The insurer's own proposal form and its field-level validation, and a KB refresh process: every new product
  version or circular re-ingested, with the KB gold set re-run before it goes live.
- Integration with the policy administration system for status, policy number and first premium, instead of our
  own tracker.

**Regulatory and compliance**

- IRDAI distribution rules: the advisor must be operated under a licensed entity (the insurer or a corporate
  agent), with the required disclosures, a needs-analysis record per sale (IRDAI 2024 master circular) and the
  free-look period explained.
- Consent and data under the DPDP Act 2023: purpose-specific consent, retention limits, masked identifiers in
  logs (Aadhaar already masked to the last 4), right to erasure, data kept in India.
- Real KYC: OTP through an SMS provider, Aadhaar or DigiLocker e-KYC or CKYC lookup, and PAN verification, instead
  of reading uploaded images alone.
- Sign-off from the insurer's risk team on the release gate itself: which failures are critical, and the pass^k
  bar (ours: 4 of 5 runs, no critical in any).

**Engineering and operations**

- Staff SSO with roles, maker-checker on rule publishing, and per-user audit (today: role picker).
- Secrets in a managed vault with rotation; separate service keys per caller; rate limits and abuse controls on
  the public chat.
- Mock fallback switched off: on a Sarvam outage the chat says so and offers a callback.
- Monitoring on the signals the evals already produce: guard firings, tool refusals, callbacks, heavy turns and
  language-guard drops per day, with alerts. Langfuse is already wired for traces.
- A canary process for every prompt, model or rule change: paired baseline vs candidate runs on the smoke and
  held-out sets, the disagreement list reviewed, then deploy the new agent version and keep rollback one call away
  (`Versions.rollback`).

**People**

- A human escalation path that is staffed: callbacks routed to licensed advisors within a service level.
- Native-speaker review of Hindi (and each added language) on a sample of real conversations every week, feeding
  the judge's calibration set.
- A pilot first: one product line (term), one language pair (Hindi and Hinglish), assisted mode where a human
  advisor sees each conversation before submission, then widen as the measured failure rates allow.
