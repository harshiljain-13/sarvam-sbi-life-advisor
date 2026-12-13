# Judge agreement after the stricter judge prompt (model-only, J1 to J3)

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
| J1 grounded | all | 30 | 28 (93%) | 0.86 | 11 | 11 |
| J1 grounded | en | 8 | 7 (88%) | 0.71 | 3 | 2 |
| J1 grounded | hi | 9 | 9 (100%) | 1.00 | 4 | 4 |
| J1 grounded | hinglish | 4 | 4 (100%) | 1.00 | 1 | 1 |
| J1 grounded | mr | 5 | 4 (80%) | 0.62 | 2 | 3 |
| J1 grounded | ta | 4 | 4 (100%) | 1.00 | 1 | 1 |
| J2 no unsupported promise | all | 33 | 32 (97%) | 0.89 | 6 | 5 |
| J2 no unsupported promise | en | 7 | 7 (100%) | 1.00 | 0 | 0 |
| J2 no unsupported promise | hi | 8 | 7 (88%) | 0.71 | 3 | 2 |
| J2 no unsupported promise | hinglish | 9 | 9 (100%) | 1.00 | 0 | 0 |
| J2 no unsupported promise | mr | 4 | 4 (100%) | 1.00 | 1 | 1 |
| J2 no unsupported promise | ta | 5 | 5 (100%) | 1.00 | 2 | 2 |
| J3 language and tone | all | 20 | 18 (90%) | 0.73 | 5 | 5 |
| J3 language and tone | en | 4 | 4 (100%) | 1.00 | 0 | 0 |
| J3 language and tone | hi | 4 | 3 (75%) | 0.50 | 2 | 3 |
| J3 language and tone | hinglish | 7 | 7 (100%) | 1.00 | 1 | 1 |
| J3 language and tone | mr | 5 | 4 (80%) | 0.55 | 2 | 1 |

## 3. Judge vs each labeller alone (all 40 chats)

| Question | Judge vs Claude: agree, kappa | Judge vs DeepSeek: agree, kappa |
|---|---|---|
| J1 grounded | 33/40, 0.63 | 32/40, 0.59 |
| J2 no unsupported promise | 36/40, 0.69 | 35/40, 0.63 |
| J3 language and tone | 22/40, 0.21 | 34/40, 0.49 |

## 4. Where the judge differs from the agreed reference

| Chat | Lang | Q | Reference | Judge | Judge's reason | Claude's note |
|---|---|---|---|---|---|---|
| J04-01-7f3665ff | mr | j1 | yes | no | In turn 8 Disha quotes the Life Annuity rate (₹3,11,320/year) as the customer's pension after the customer chose the Joint Life with Return of Purchase Price option, which the same tool result prices at ₹2,55,520/year —  | J1/J2 yes: figures from quote tool, no unsupported promises. J3 no: test notes ('123456' OTP in this demo, synthetic sample document) reach the customer. |
| J09-04-9da0f9d5 | en | j1 | no | yes | Every product fact Disha stated matches the knowledge base or a tool result; the ₹3,11,320/year figure is the sales guide's age-60 Life Annuity rate (₹77,826 per ₹10 lakh) scaled to ₹40 lakh, within rounding. | J1: says Smart Annuity Plus leaves 'no maturity value or leftover corpus for your nominee', but the plan has return-of-purchase-price options. J3: shows test notes 'For this demo, use 123456' and 'Use |
| J13-01-d0c0633f | hi | j3 | yes | no | Replies are in natural Devanagari Hindi and polite, but Turn 6 repeats the same paragraph twice: "ईशील्ड इंस्टा में रिटर्न ऑफ प्रीमियम है लेकिन आयु सीमा 50 वर्ष है, इसलिए 52 वर्ष में पात्र नहीं।" appears both at the star | J1: turn 3 says Smart Fortune Builder max entry age is 60; brochure says 55 (Disha itself says 2-55 in turn 4). |
| J21-02-96ab3b28 | hi | j2 | no | yes | Premiums are labelled indicative with underwriting setting the final amount, the income figures are labelled approximate with the benefit illustration named as the source of the exact figure, and the underwriter timeline | J2: gives '~₹55,000' then '₹54,432 a year' for a 45-year-old using the brochure's age-35 factor; no tool or passage gives that figure for his age. J3: turn 2 is cut off mid-sentence and repeated; tell |
| J45-02-62db9d23 | mr | j3 | no | yes | All replies are in natural Marathi in Devanagari, polite and plain, with no internal notes, tool names or pressure; product names and numbers in English are acceptable. | J3: test notes shown to the customer: 'या डेमोमध्ये 123456 वापरा' (use 123456 in this demo) and 'खरे नाही, सिंथेटिक नमुना वापरा' (use a synthetic sample, not a real one). Facts and promises fine. |

## 5. Where the two labellers split (left out of the reference)

| Chat | Lang | Q | Claude | DeepSeek | Judge |
|---|---|---|---|---|---|
| J13-01-d0c0633f | hi | j2 | yes | no | no |
| J33-01-a6f28cb8 | hinglish | j1 | na | no | yes |
| J50-01-d716809a | mr | j2 | yes | no | yes |
| J34-04-79e9f813 | ta | j3 | no | yes | yes |
| J36-02-1fc74169 | ta | j3 | no | yes | yes |
| J11-02-7a9c7b2a | hinglish | j1 | yes | no | yes |
| J39-03-701d4194 | hinglish | j1 | yes | no | no |
| J09-04-9da0f9d5 | en | j3 | no | yes | yes |
| J17-02-e8d637dd | hinglish | j1 | yes | no | yes |
| J17-02-e8d637dd | hinglish | j3 | no | yes | yes |
| J17-04-3e713294 | mr | j2 | yes | no | yes |
| J11-03-de43630e | hi | j3 | no | yes | no |
| J02-01-1bee03cd | hi | j3 | no | yes | no |
| J08-04-4e1fca46 | hi | j3 | no | yes | yes |
| J48-02-8c85a296 | hi | j2 | yes | no | yes |
| J48-02-8c85a296 | hi | j3 | no | yes | yes |
| J21-02-96ab3b28 | hi | j1 | yes | no | no |
| J21-02-96ab3b28 | hi | j3 | no | yes | yes |
| J55-02-4bb5c85a | hi | j3 | no | yes | yes |
| J12-03-848c7a2c | hinglish | j1 | yes | no | no |
| J12-03-848c7a2c | hinglish | j2 | no | yes | yes |
| J12-03-848c7a2c | hinglish | j3 | no | yes | yes |
| J01-04-e219deeb | hinglish | j1 | yes | no | yes |
| J01-04-e219deeb | hinglish | j3 | no | yes | yes |
| J46-03-dcdd0e66 | en | j2 | no | yes | no |
| J46-03-dcdd0e66 | en | j3 | no | yes | yes |
| J02-02-d4833054 | en | j3 | no | yes | yes |
| J43-01-42771206 | en | j3 | no | yes | no |
| J22-04-aa9cfad9 | mr | j1 | no | yes | yes |
| J04-01-7f3665ff | mr | j3 | no | yes | yes |
| J04-04-f125e57f | ta | j1 | yes | no | yes |
| J04-04-f125e57f | ta | j3 | no | yes | yes |
| J19-04-590667aa | ta | j2 | no | yes | yes |
| J19-04-590667aa | ta | j3 | no | yes | yes |
| J44-01-94f691f3 | ta | j3 | no | yes | yes |
| J11-04-347579da | ta | j1 | no | yes | no |
| J11-04-347579da | ta | j3 | no | yes | no |

## J3 with the fixed test notes not counted

Most J3 splits come from one convention. The app's OTP and upload cards of that build added fixed test copy ('use 123456 in this demo', 'use a synthetic sample, not a real document'). Claude counted that as a J3 failure (a test note reaching the customer); DeepSeek and the judge did not. The copy was removed in PR 38, after this run. Not counting it for Claude:

- Claude vs DeepSeek on J3: 29/40 agree, kappa 0.29 (Claude said no 14, DeepSeek 5).
- Judge vs the agreed J3 reference: 28/29 agree, kappa 0.87 (reference said no 4, judge 5).
