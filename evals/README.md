# Evaluations

Test sets and harness for the agent: KB-grounded answer accuracy, refusal/escalation behaviour, multilingual quality (Hindi, Hinglish and more), tool-call correctness (application created only after customer confirmation), and underwriting rule outcomes.

- `datasets/`: eval cases.
- `reports/`: generated results and the eval report.

Built so far (see the eval strategy doc, sections 5 to 13):

- `journeys/` + `datasets/customer_journeys.*`: 188 customer-journey scenarios.
- `extraction/` + `datasets/doc_extraction/`: 112 document images for the extractor.
- `trajectory/`: code-only grader for conversation logs (state machine, consent, OTP, label leaks). Step 1.
- `underwriting/` + `datasets/underwriting/`: 185 underwriting cases scored against a written guideline. Step 2.
- `runner/`: simulated customer talks to Disha through the real chat API; JSONL run records; Langfuse export;
  dev / held-out split and the 30-scenario smoke set (`datasets/splits.json`). Step 3. Records in `runs/`.
- `extraction/run_extractor.py`: runs the doc-extractor on the 112 document cases and scores it. Step 4.
- `kb/` + `datasets/kb_gold.jsonl`: 116 KB gold questions (97 drafted from real passages and verified by code,
  19 hand-written unanswerable / withdrawn), asked through the chat app and scored by code. Step 5.
- `pdf/` + `datasets/pdf/`: 34 applications rendered by the backend's proposal-form code and read back with
  `pypdf` (`pip install pypdf`). Checks every answer, the confirmed version, masking and number format. No model calls.
- `language/` + `datasets/language_pairs.jsonl`: 40 KB gold questions asked in English and in Hindi (11), Hinglish
  (11), Marathi (9) or Tamil (9); a pair passes when both replies state the same gold facts, each in its own language.
- `metrics/dashboard_data.py`: the staff portal's eval dashboard data (`reports/dashboard/`): every run under
  `runs/` with its scorecard, plus the component suites. Re-run it after a new run is recorded; the portal build
  turns it into the dashboard's files. No model calls.
