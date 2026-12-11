# Evaluations

Test sets and harness for the agent: KB-grounded answer accuracy, refusal/escalation behaviour, multilingual quality (Hindi, Hinglish and more), tool-call correctness (application created only after customer confirmation), and underwriting rule outcomes.

- `datasets/`: eval cases.
- `reports/`: generated results and the eval report.

Built so far (see the eval strategy doc, sections 5 to 13):

- `journeys/` + `datasets/customer_journeys.*`: 188 customer-journey scenarios.
- `extraction/` + `datasets/doc_extraction/`: 112 document images for the extractor.
- `trajectory/`: code-only grader for conversation logs (state machine, consent, OTP, label leaks). Step 1.
- `underwriting/` + `datasets/underwriting/`: 146 underwriting cases scored against a written guideline. Step 2.
