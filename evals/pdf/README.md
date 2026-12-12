# Proposal-form PDF eval

The PDF is what an underwriter reads and the customer keeps, so it must carry every answer the customer gave, the
draft version they confirmed, and nothing private beyond need. No model is involved: `cases.py` writes 34
applications (every product, Hindi / Marathi / Tamil / Hinglish answers, minor nominee, tobacco, riders, documents,
awkward text, large amounts), `evaluate.py` renders each with `backend/app/services/pdf.py`, reads the PDF back with
`pypdf`, and checks it.

    pip install pypdf
    python -m evals.pdf.cases       # dataset -> evals/datasets/pdf/cases.jsonl
    python -m evals.pdf.evaluate    # report  -> evals/reports/pdf/<stamp>.md
    python -m pytest evals/pdf -q

| Check | Severity |
|---|---|
| identity_missing: name, DOB, PAN, nominee name | critical |
| contract_missing: product, sum assured, premium, term | critical |
| mobile_unmasked | critical |
| answer_missing: every other answer, riders, tobacco next to its label | major |
| document_value_missing: values read from uploaded documents | major |
| version: the version printed is the one the customer confirmed | major |
| value_replaced: an answer replaced by a placeholder | major |
| internal_label: field keys, product slugs, rule ids | major |
| number_format: Indian digit grouping (1,00,00,000) | minor |

## First run (2026-12-12): 0 of 34 pass

- **Tobacco is not on the PDF at all** (34/34). The form asks it, the premium depends on it, and the underwriter
  cannot see it.
- **Indian-script answers are dropped** (5 of 6 script cases; 6 critical). The renderer uses a Latin-only font and
  strips Devanagari and Tamil, so a Hindi name, nominee or address becomes "(see chat transcript)" or disappears.
- Amounts use Western grouping (1,00,00,000 shows as 10,000,000): minor, 35 findings.
- Everything else holds: product, cover, premium, term, riders, document values, confirmed version, masked mobile,
  no internal keys.

`test_pdf.py` lists these as known so the suite stays green and any new failure is caught; remove a line once the
renderer is fixed (embed Noto Sans Devanagari / Tamil, add a tobacco row, format with Indian grouping).
