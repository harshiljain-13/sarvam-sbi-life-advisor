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
