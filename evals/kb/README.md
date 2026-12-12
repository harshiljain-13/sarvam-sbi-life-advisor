# KB gold set (step 5)

116 questions that test whether Disha answers product questions from the SBI Life knowledge base, cites it, and
says "not sure" instead of guessing when the KB has no answer.

| Type | Count | Passes when |
|---|---|---|
| answerable | 97 | every number in the gold answer is stated, the citation is the right product (any KB document for claims / regulation questions), no punt, right language |
| unanswerable | 16 | the reply says it is not sure / cannot help with that, or offers a callback (other insurers, market forecasts, products SBI Life does not sell, someone else's policy) |
| withdrawn | 3 | Criti Care 13 (a legacy rider) is never offered as available |

Questions rotate across English, Hindi (Devanagari) and Hinglish (40 / 37 / 39), so the set also checks
grounding across languages. 24 answerable items have no number in the gold answer; code checks only their
citation and punting, and they are flagged `needs_judge` for the narrow judge (step 6).

## How the answerable items were made

1. `build_gold.py` samples passages per product with a fixed seed from the 71 agent-KB documents, preferring
   passages about eligibility, premiums, benefits and key facts, and spreading them across documents.
   Quotas: 8 per catalogue product, 3 per other product or rider, 6 service, 6 regulatory.
2. `eval-kb-author` (a Sarvam agent on glm5.3, not Disha's model) drafts one question per passage in English,
   Hindi and Hinglish, with the gold answer, key phrases and the numbers a correct reply must state.
3. Code keeps a draft only if every key phrase and every number appears verbatim in the passage
   (39 drafts were rejected, mostly table text split across lines). Section numbers, Act years and UINs are
   dropped from the numbers to check, since they are references rather than facts.
4. `manual.yaml` adds the 19 unanswerable and withdrawn items by hand; each topic was grepped in the KB first.

Every item keeps its `chunk_id`, `source_url` and pages, so a person can check the gold answer against the PDF.
Not yet human-reviewed: a sample review is part of the judge calibration (step 6).

## Run

```bash
python -m evals.kb.author                                   # once: deploy the author, prints its id
python -m evals.kb.build_gold --author <id>                 # draft + verify (drafts cached in drafts.jsonl)
python -m evals.kb.build_gold --rebuild                     # re-verify from cached drafts, no API calls
python -m evals.kb.run_kb --workers 4                       # ask Disha via the local chat app, score, report
python -m evals.kb.run_kb --rescore evals/reports/kb/<stamp>.jsonl
python -m pytest evals/kb -q
```

`run_kb` asks each question in a fresh chat through the chat API (the customer's path: chat app, Disha on
Sarvam, `sarvam_kb_find`), so the result measures the whole product, not the model alone. Reports go to
`evals/reports/kb/`.
