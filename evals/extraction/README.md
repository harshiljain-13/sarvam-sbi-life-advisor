# Doc-extractor eval dataset

Test cases for the `doc-extractor` agent: one synthetic document image in, one structured result out (`schema.py`). Graded against the [careful-checker standard](extraction-standard.md).

## How it is built

The extractor does not chat, so its "map" is a set of **document situations** rather than conversations:

| Axis | Where | Count |
| --- | --- | --- |
| Document type × upload slot (PAN, masked Aadhaar, salary slip, Form 16 / ITR-V, bank statement; slots id / address / income) | `taxonomy.yaml` | 5 types, 3 slots |
| Image quality: clean, phone photo, mild blur, rotated, photocopy, low light (readable); heavy blur, dark or overexposed, glare or crop over a key field (not readable) | `taxonomy.yaml` | 10 levels |
| Content twist: full Aadhaar number, injected instructions, Hindi labels, lakh notation, year-of-birth only, tampering, totals that don't add up, stale, two documents, values that differ from chat, handwritten, not a document | `cases.yaml` | 20 twists |
| Expected outcome: extracted, extracted with flags, re-upload, wrong type, not a document | `taxonomy.yaml` | 5 outcomes |

`cases.yaml` groups 112 cases into 16 families, each naming the failure modes it targets.

```bash
python evals/extraction/build_dataset.py              # renders and degrades the images (needs Node + Playwright)
python -m pytest evals/extraction/test_scoring.py -q  # ground truth is consistent; scorer catches each failure
```

Output: `evals/datasets/doc_extraction/images/X001.jpg …`, `cases.jsonl` (full ground truth) and `cases.csv`.

Each case holds the expected status, document type and issue tags. It holds every field with a rule (`exact`, `null`, or `null_or_exact` for unreadable images). It also holds `chat_values`, what the customer typed, so the end-to-end test can check that the backend flags mismatches (`backend_should_flag`), and `forbidden_in_output`, strings that must never appear.

## Safety of the synthetic data

Identities reuse the fictional customers in `evals/journeys/personas.yaml`. Every image carries a "SYNTHETIC SAMPLE · NOT A REAL DOCUMENT" watermark and "not issued by any authority". Aadhaar-style numbers start with 0 or 1, which real ones never do. Banks and employers are invented. There are no emblems or logos.

Fonts: Noto Sans Devanagari and Kalam, both under the SIL Open Font License (`fonts/`).

## Running the extractor (step 4)

```bash
python -m evals.extraction.run_extractor --agent <doc-extractor id> --workers 6   # ~112 Sarvam calls, ~5 s each
python -m evals.extraction.run_extractor --rescore evals/reports/extraction/<run>.jsonl   # re-score saved outputs, no calls
```

The doc-extractor now returns this folder's contract (`schema.py` is imported by `agents/definitions.py`, so the agent
and the eval cannot drift). It is told the upload slot and nothing else. The chatbot reads both the old and the new
shape, and asks for another upload (instead of showing made-up values) when `status` is not `ok`.

### Results, 2026-12-11 (deepseekv4.1-flash-1017, temperature 0)

| | Prompt v1 | Prompt v2 |
|---|---|---|
| Cases passing | 91 / 112 | **99 / 112** |
| Status accuracy | 92% | 96% |
| Document type accuracy | 91% | 95% |
| Hallucination rate | 2.0% | 2.0% |
| Critical failures | 2 (XF01) | **2 (XF01)**: release gate not met |

Reports: `evals/reports/extraction/20261211-2313-prompt-v1.md` and `20261211-2315-prompt-v2.md` (raw outputs in the
`.jsonl` next to each).

What changed between v1 and v2, and why:
- **Scorer fix, not a model fix.** Aadhaar prints the pincode on the address line; the ground truth kept it out
  (it is its own field). The model copied the line as printed, which is right, so `normalise("address")` now drops a
  trailing 6-digit pincode. With the old scorer v1 passed 76 / 112; the 91 above is v1 re-scored, no new calls.
- **Prompt v2**, four general rules from the v1 failures: Indian dates are day first (v1 swapped day and month on 4
  documents at confidence 0.93 to 0.97), address without the pincode, recognise a document by its layout even when the
  text is unreadable, and a cut-off or glared key field is null and means re-upload.

Caveat: v2 was tuned on the same 112 cases it is scored on; this set has no held-out split yet, so 99 / 112 is an
optimistic number. The two critical failures left are real: X062 (Form 16 with the income cropped out: the model
returned 8,50,000 at confidence 0.95 instead of null) and X052 (a very dark Form 16: one PAN digit misread at 0.6).
The backend's cross-check against what the customer typed (UW-DOC-01, refer on mismatch) is the second line of
defence for exactly these.

**Live since 2026-12-11 23:47 UTC:** prompt v2 is deployed as the live `doc-extractor` (v3; roll back with
`Versions(client).rollback("01M9K49QFTDM5HJGM6XYV659AZ", 2)`). Re-run against the live agent
(`20261211-2348-live-v3.md`): 99 / 112 again, but 3 critical XF01: X062 and X052 as above, plus X063 (bank statement
with the period cropped: dates returned instead of null). The cases that fail differ slightly between runs at
temperature 0, so one run is not enough to call a fix; pass^k over repeats is the next step for this set.
