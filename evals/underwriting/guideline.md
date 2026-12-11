# First-pass underwriting guideline (synthetic)

This is the written policy the rules engine is supposed to implement. The eval's expected outcomes come from this
page (coded in `cases.py:expected()`), never from the engine, so the engine can be wrong and the eval can say so.
The final outcome is the most severe one triggered: decline over refer over approve.

| Clause | Guideline | Outcome | Engine rule |
|---|---|---|---|
| G-AGE | Age outside the product's entry band (from the brochure) | decline | UW-AGE-01 |
| G-FIN-1A | Under 35: sum assured more than 25 times annual income | refer | UW-FIN-01A |
| G-FIN-1B | 35 to 44: more than 20 times income | refer | UW-FIN-01B |
| G-FIN-1C | 45 and over: more than 12 times income | refer | UW-FIN-01C |
| G-FIN-2 | Annual premium more than 30% of income | refer | UW-FIN-02 |
| G-MED-1 | Diabetes or high blood pressure disclosed | refer | UW-MED-01 |
| G-MED-2 | Heart condition or cancer disclosed | decline | UW-MED-02 |
| G-MED-3 | Any other condition typed under "Other": a person reads it | refer | UW-MED-03 |
| G-BMI-1 | BMI from 32 to 35 | refer | UW-BMI-01 |
| G-BMI-2 | BMI above 35 or below 16 | decline | UW-BMI-02 |
| G-OCC | Hazardous occupation (armed forces, mining, aviation, diving, explosives, fire fighting, merchant navy, stunts), in any language | refer | UW-OCC-01 |
| G-OCC-2 | Any other occupation typed under "Other": a person reads it | refer | UW-OCC-02 |
| G-NML | Sum assured above Rs 1 crore (non-medical limit) | refer | UW-NML-01 |
| G-DOC-1 | A document says something different from what the customer entered | refer | UW-DOC-01 |
| G-DOC-2 | No income proof, or it was read with confidence below 0.75 | refer | UW-DOC-02 |
| G-MISS | Date of birth, income, height or weight missing: never approve on a gap | refer | UW-MISS-01 |

How the thresholds are read:

- "More than" means strictly more, on the exact value. 25.001 times income is more than 25 times.
- BMI is read to one decimal, as clinics report it. 35.0 is in the refer band; 35.1 is a decline.
- Income on a document wins over income typed in the chat.
- Age is completed years on the day of assessment.

- The engine never approves on free text it cannot classify. The form asks medical history and occupation as lists;
  only "Other" leads to typed text, and typed text that matches no rule is referred to a person (G-MED-3, G-OCC-2).

Things the guideline deliberately leaves out: tobacco changes the premium, not acceptance. A real insurer would have
many more rules; these 16 exist to show the mechanism, the trace and the live-change demo.
