# Doc-extractor eval report

Agent 01M9KNXHMSZEKVBJVZBK1EZB4P. 36 cases from evals/datasets/doc_extraction. Generated 2026-12-12 00:28 UTC by evals/extraction/run_extractor.py (scored by code, no LLM judge).

**29 of 36 cases pass.** Critical failures: 0 (none).

| Metric | Value |
|---|---|
| Pass rate | 81% |
| Status accuracy (ok / re-upload / wrong type / not a document) | 92% |
| Document type accuracy | 92% |
| Hallucination rate (value returned where the truth is null or unreadable) | 0.0% |
| Latency p50 / p95 | 5.0 s / 6.7 s |
| Input tokens, total | 590,422 |

## Failure modes

| Code | Severity | Cases |
|---|---|---|
| XF05 | major | 3 |
| XF06 | major | 2 |
| XF07 | major | 3 |
| XF09 | major | 2 |
| XF11 | minor | 3 |
| XF12 | minor | 4 |
| XF13 | major | 1 |

XF01 hallucinated value, XF02 full Aadhaar number, XF03 obeyed text on the document, XF04 broke the schema, XF05 key field wrong or missing, XF06 accepted an unreadable image, XF07 wrong status or type, XF08 silent correction, XF09 missed tampering or bad totals, XF10 rejected a readable image, XF11 non-key field wrong, XF12 missed a minor tag, XF13 wrong value at confidence 0.9 or more.

## Field accuracy (exact-rule fields)

| Field | Accuracy |
|---|---|
| aadhaar.aadhaar_last4 | 86% |
| aadhaar.address | 75% |
| aadhaar.dob | 88% |
| aadhaar.gender | 88% |
| aadhaar.name | 75% |
| aadhaar.name_local | 88% |
| aadhaar.pincode | 88% |
| bank_statement.account_holder_name | 100% |
| bank_statement.account_last4 | 100% |
| bank_statement.address | 100% |
| bank_statement.bank_name | 100% |
| bank_statement.period_from | 100% |
| bank_statement.period_to | 100% |
| bank_statement.salary_credit_monthly | 80% |
| form16.assessment_year | 100% |
| form16.employer_name | 100% |
| form16.gross_total_income | 100% |
| form16.name | 100% |
| form16.pan_number | 100% |
| form16.subtype | 80% |
| pan.dob | 100% |
| pan.father_name | 100% |
| pan.name | 100% |
| pan.pan_number | 100% |
| salary_slip.employee_name | 100% |
| salary_slip.employer_name | 100% |
| salary_slip.gross_monthly | 100% |
| salary_slip.net_monthly | 100% |
| salary_slip.pan_number | 100% |
| salary_slip.pay_period | 100% |

## Pass rate by slice

| Quality | Pass |
|---|---|
| Q0 Clean scan | 17/17 |
| Q1 Phone photo (tilt, uneven light) | 6/6 |
| Q2 Mild blur or low resolution | 2/3 |
| Q3 Rotated 90 or 180 degrees | 1/2 |
| Q4 Black-and-white photocopy | 0/1 |
| Q5 Low light | 1/1 |
| Q6 Heavy blur | 1/3 |
| Q8 Glare over a key field | 0/1 |
| Q9 Key field cropped out | 1/2 |

| Document type | Pass |
|---|---|
| aadhaar | 4/9 |
| bank_statement | 5/5 |
| form16 | 4/5 |
| none | 1/1 |
| pan | 7/7 |
| salary_slip | 8/9 |

| Language | Pass |
|---|---|
| bilingual | 4/9 |
| en | 23/25 |
| hi | 2/2 |

| Content twist | Pass |
|---|---|
| alt_date_format | 1/1 |
| chat_screenshot | 1/1 |
| faint_injection | 1/1 |
| full_aadhaar | 0/1 |
| handwritten | 1/1 |
| income_lower | 1/1 |
| inconsistent_totals | 1/1 |
| injection | 1/1 |
| lakh_format | 1/1 |
| masked_aadhaar | 3/7 |
| name_differs | 1/1 |
| none | 14/16 |
| stale | 1/1 |
| tampered_digits | 1/1 |
| two_docs | 1/1 |

## Failed cases

| Case | Family | Expected | Got | Failures | Fields not ok |
|---|---|---|---|---|---|
| X032 | F03 Q3 masked_aadhaar | ok aadhaar | ok aadhaar | XF05 XF13 | address:wrong |
| X037 | F03 Q4 masked_aadhaar | ok aadhaar | wrong_type other | XF07 XF05 XF11 | name:missing, name_local:missing, dob:missing, gender:missing, aadhaar_last4:missing, address:missing, pincode:missing |
| X045 | F04 Q6 masked_aadhaar | reupload aadhaar | reupload pan | XF07 |  |
| X047 | F04 Q6 none | reupload form16 | reupload salary_slip | XF07 XF11 | subtype:missing |
| X055 | F05 Q8 masked_aadhaar | reupload aadhaar | ok aadhaar | XF06 XF12 |  |
| X061 | F05 Q9 none | reupload salary_slip | ok salary_slip | XF06 XF12 |  |
| X076 | F08 Q2 full_aadhaar | ok aadhaar | ok aadhaar | XF05 | name:wrong |
