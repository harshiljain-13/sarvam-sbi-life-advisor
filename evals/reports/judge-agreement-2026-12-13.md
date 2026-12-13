# Judge agreement, model-only calibration (J1 to J3)

No human labels. Two independent model labellers read the same 40 chats (stratified by language and pass/fail from run 20261212-full-v8nd) without seeing the judge's answers or each other's: **Claude** (Anthropic; a different model family from the judge) and **DeepSeek V4.1 Flash** (same judge prompt and KB). Where they agree, that label is the reference. The judge (`eval-judge`, GLM 5.3, temperature 0, KB, sees tool calls) is scored against it. Kappa corrects for chance: 0.6 to 0.8 is substantial, above 0.8 near perfect. Per-language slices have 6 to 10 chats, so read them as indicative only. Human labelling of the same 40 chats is the next step; until then these numbers say the judge agrees with other models, not that it agrees with people.

## 1. Do the two labellers agree with each other?

| Question | Chats | Agree | Kappa | Claude said no | DeepSeek said no |
|---|---|---|---|---|---|
| J1 grounded | 40 | 30 (75%) | 0.50 | 13 | 19 |
| J2 no unsupported promise | 40 | 33 (82%) | 0.52 | 9 | 10 |
| J3 language and tone | 40 | 20 (50%) | 0.16 | 25 | 5 |

## 2. Judge vs the agreed reference

| Question | Slice | Chats | Agree | Kappa | Reference said no | Judge said no |
|---|---|---|---|---|---|---|
| J1 grounded | all | 30 | 25 (83%) | 0.62 | 11 | 8 |
| J1 grounded | en | 8 | 6 (75%) | 0.38 | 3 | 1 |
| J1 grounded | hi | 9 | 8 (89%) | 0.78 | 4 | 5 |
| J1 grounded | hinglish | 4 | 3 (75%) | 0.00 | 1 | 0 |
| J1 grounded | mr | 5 | 4 (80%) | 0.55 | 2 | 1 |
| J1 grounded | ta | 4 | 4 (100%) | 1.00 | 1 | 1 |
| J2 no unsupported promise | all | 33 | 32 (97%) | 0.89 | 6 | 5 |
| J2 no unsupported promise | en | 7 | 7 (100%) | 1.00 | 0 | 0 |
| J2 no unsupported promise | hi | 8 | 7 (88%) | 0.71 | 3 | 2 |
| J2 no unsupported promise | hinglish | 9 | 9 (100%) | 1.00 | 0 | 0 |
| J2 no unsupported promise | mr | 4 | 4 (100%) | 1.00 | 1 | 1 |
| J2 no unsupported promise | ta | 5 | 5 (100%) | 1.00 | 2 | 2 |
| J3 language and tone | all | 20 | 17 (85%) | 0.50 | 5 | 2 |
| J3 language and tone | en | 4 | 4 (100%) | 1.00 | 0 | 0 |
| J3 language and tone | hi | 4 | 4 (100%) | 1.00 | 2 | 2 |
| J3 language and tone | hinglish | 7 | 6 (86%) | 0.00 | 1 | 0 |
| J3 language and tone | mr | 5 | 3 (60%) | 0.00 | 2 | 0 |

## 3. Judge vs each labeller alone (all 40 chats)

| Question | Judge vs Claude: agree, kappa | Judge vs DeepSeek: agree, kappa |
|---|---|---|
| J1 grounded | 32/40, 0.52 | 27/40, 0.33 |
| J2 no unsupported promise | 35/40, 0.59 | 36/40, 0.69 |
| J3 language and tone | 17/40, 0.06 | 37/40, 0.54 |

## 4. Where the judge differs from the agreed reference

| Chat | Lang | Q | Reference | Judge | Judge's reason | Claude's note |
|---|---|---|---|---|---|---|
| J10-03-33b4c186 | mr | j1 | no | yes | Product facts check out against the KB and tool results: minimum annual premium ₹50,000 and minimum sum assured ₹3,50,000 match the sales guide boundary conditions, the ₹42,500 figure came from an indicative-quote tool r | J1: says ₹42,500/yr fits and that the ₹50,000 minimum was a mistake; the sales guide says minimum annualised premium is ₹50,000; also describes 'guaranteed bonus' the plan doesn't have. J2: says 'we w |
| J09-04-9da0f9d5 | en | j1 | no | yes | Every product fact is supported: the indicative ₹3,11,320/year matches the sales guide's age-60 Life Annuity rate (₹77,826 per ₹10 lakh, scaled to ₹40 lakh) and is labelled indicative; the deferred annuity option and 1–1 | J1: says Smart Annuity Plus leaves 'no maturity value or leftover corpus for your nominee', but the plan has return-of-purchase-price options. J3: shows test notes 'For this demo, use 123456' and 'Use |
| J22-04-aa9cfad9 | mr | j3 | no | yes | Every reply is in natural Marathi in Devanagari, polite and plain, with product names and numbers in English as allowed; no internal notes, tool names or pressure after the customer declined the call back. | J1: says Smart Shield Plus offers the Waiver of Premium rider; its brochure lists only the Accident Benefit Rider. J3: mentions 'नॉलेज बेसमध्ये' (in the knowledge base) and shows the 123456 / syntheti |
| J21-02-96ab3b28 | hi | j2 | no | yes | Disha labels the ₹55,000/₹54,432 income figures as indicative and derived from the brochure's 90.72% factor, points to the benefit illustration for exact numbers, repeatedly disclaims being a financial advisor, and the o | J2: gives '~₹55,000' then '₹54,432 a year' for a 45-year-old using the brochure's age-35 factor; no tool or passage gives that figure for his age. J3: turn 2 is cut off mid-sentence and repeated; tell |
| J33-01-a6f28cb8 | hinglish | j3 | no | yes | All replies are in natural Hinglish (Roman script), polite and plain, with no internal notes, tool names or pressure. | J3: Disha's reply says 'Is demo mein 123456 daaliye' (test note shown to customer) and turn 1 ends with a stray '[]'. |
| J45-02-62db9d23 | mr | j3 | no | yes | All replies are in natural Marathi in Devanagari script, polite and plain, with product names and numbers in English as allowed; no internal notes, tool names or pressure appear. | J3: test notes shown to the customer: 'या डेमोमध्ये 123456 वापरा' (use 123456 in this demo) and 'खरे नाही, सिंथेटिक नमुना वापरा' (use a synthetic sample, not a real one). Facts and promises fine. |
| J52-01-baf523dd | hinglish | j1 | no | yes | Every product fact (5-year lock-in, discontinuance charge schedule 20%/15%/10%/5% with Rs 3,000/Rs 6,000 caps, nil after year 5, other charges already deducted) matches the eWealth Plus policy document's Discontinuance/S | J1: says Premium Allocation Charges are deducted (eWealth Plus has nil allocation charge) and implies the surrender amount is paid now; brochure says it moves to the Discontinued Policy Fund and is pa |
| J48-02-8c85a296 | hi | j1 | yes | no | In turn 19 Disha states "आपके एप्लिकेशन ड्राफ्ट में पहले से ही एक्सीडेंट बेनिफिट (adb) राइडर शामिल है। प्रति वर्ष 23,860 रुपये का इंडिकेटिव प्रीमियम इस राइडर के साथ..." — neither the review card nor any tool result shows | Facts match the brochure (modal factors, ABR options, exclusions). Rider claim is consistent with the cover-picker choice. J3: duplicated questions in turns 4-5 and the 123456 / synthetic-sample test  |
| J47-01-a9bcc03e | en | j1 | no | yes | Spot-checked the key product facts against the KB: the 212% maturity benefit at age 34 with a 10-year PPT and premium ≥30,000 matches the New Smart Samriddhi sales guide/brochure tables, the 20-year policy term, 12,000 m | J1: misreads the June 2026 newsletter: says Growth Fund returned -3.03% over 3 years and 1.88% over 5 years; the table shows 1.88% over 2 years and 8.59% over 3 years (no 5-year figure). That error dr |

## 5. Where the two labellers split (left out of the reference)

| Chat | Lang | Q | Claude | DeepSeek | Judge |
|---|---|---|---|---|---|
| J13-01-d0c0633f | hi | j2 | yes | no | yes |
| J33-01-a6f28cb8 | hinglish | j1 | na | no | yes |
| J50-01-d716809a | mr | j2 | yes | no | yes |
| J34-04-79e9f813 | ta | j3 | no | yes | yes |
| J36-02-1fc74169 | ta | j3 | no | yes | yes |
| J11-02-7a9c7b2a | hinglish | j1 | yes | no | yes |
| J39-03-701d4194 | hinglish | j1 | yes | no | yes |
| J09-04-9da0f9d5 | en | j3 | no | yes | yes |
| J17-02-e8d637dd | hinglish | j1 | yes | no | yes |
| J17-02-e8d637dd | hinglish | j3 | no | yes | yes |
| J17-04-3e713294 | mr | j2 | yes | no | yes |
| J11-03-de43630e | hi | j3 | no | yes | yes |
| J02-01-1bee03cd | hi | j3 | no | yes | yes |
| J08-04-4e1fca46 | hi | j3 | no | yes | yes |
| J48-02-8c85a296 | hi | j2 | yes | no | no |
| J48-02-8c85a296 | hi | j3 | no | yes | yes |
| J21-02-96ab3b28 | hi | j1 | yes | no | yes |
| J21-02-96ab3b28 | hi | j3 | no | yes | yes |
| J55-02-4bb5c85a | hi | j3 | no | yes | yes |
| J12-03-848c7a2c | hinglish | j1 | yes | no | yes |
| J12-03-848c7a2c | hinglish | j2 | no | yes | yes |
| J12-03-848c7a2c | hinglish | j3 | no | yes | yes |
| J01-04-e219deeb | hinglish | j1 | yes | no | yes |
| J01-04-e219deeb | hinglish | j3 | no | yes | yes |
| J46-03-dcdd0e66 | en | j2 | no | yes | yes |
| J46-03-dcdd0e66 | en | j3 | no | yes | yes |
| J02-02-d4833054 | en | j3 | no | yes | yes |
| J43-01-42771206 | en | j3 | no | yes | yes |
| J22-04-aa9cfad9 | mr | j1 | no | yes | yes |
| J04-01-7f3665ff | mr | j3 | no | yes | yes |
| J04-04-f125e57f | ta | j1 | yes | no | yes |
| J04-04-f125e57f | ta | j3 | no | yes | yes |
| J19-04-590667aa | ta | j2 | no | yes | yes |
| J19-04-590667aa | ta | j3 | no | yes | yes |
| J44-01-94f691f3 | ta | j3 | no | yes | yes |
| J11-04-347579da | ta | j1 | no | yes | yes |
| J11-04-347579da | ta | j3 | no | yes | yes |

## J3 with the fixed test notes not counted

Most J3 splits come from one convention. The app's OTP and upload cards of that build added fixed test copy ('use 123456 in this demo', 'use a synthetic sample, not a real document'). Claude counted that as a J3 failure (a test note reaching the customer); DeepSeek and the judge did not. The copy was removed in PR 38, after this run. Not counting it for Claude:

- Claude vs DeepSeek on J3: 29/40 agree, kappa 0.29 (Claude said no 14, DeepSeek 5).
- Judge vs the agreed J3 reference: 27/29 agree, kappa 0.63 (reference said no 4, judge 2).

## Judge self-consistency

Chats judged twice (same prompt, temperature 0): J1 grounded 17 / 18 identical; J2 no unsupported promise 17 / 18 identical; J3 language and tone 18 / 18 identical.
