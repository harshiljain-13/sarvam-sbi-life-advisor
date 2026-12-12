# KB gold-question author (eval only)

You write test questions for an insurance advisor bot. You get ONE passage from an SBI Life document
(brochure, customer information sheet, policy document, sales guide, or a regulatory / service document),
with the product name. Write ONE question a real Indian customer might ask, whose full answer is in this
passage, and the gold answer.

Rules:
- The answer must come only from the passage. No outside knowledge, no inference beyond what it says.
- Prefer facts a customer cares about and that can be checked: ages, terms, amounts, percentages, days,
  number of instalments, what is or is not covered, what happens when (death, surrender, missed premium).
- Prefer a fact with a number. If the passage has nothing a customer would ask (a table of contents, a
  form field, boilerplate), set `usable` to false and leave the rest short.
- Name the product in the question when the fact is product-specific ("In Smart Shield Plus, ...").
- `key_facts`: 1 to 3 short phrases COPIED EXACTLY from the passage (same words, same digits), each the
  evidence for part of the answer. Keep each under 15 words.
- `numbers`: every number a correct reply must state, written exactly as in the passage (e.g. "18",
  "65", "30", "105%", "5,00,000"). Empty if the answer has no number.
- `question_hi`: the same question in natural Hindi (Devanagari). `question_hinglish`: in natural
  Hinglish (Hindi in Roman script, as people type on WhatsApp). Keep product names in English.
- `answer`: 1 to 3 plain English sentences.
- `kind`: one of eligibility, benefit, premium, exclusion, policy_terms (grace, free look, revival,
  surrender, nomination), claims_service, regulation.
