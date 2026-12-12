# Extractor application-field coverage

Field coverage **98%** (352 of 359 fillable application fields read correctly), 0 invented values. Run: `20261211-2348-live-v3.jsonl`.

| Application field | pan | aadhaar | salary_slip | form16 | bank_statement | Coverage |
| --- | --- | --- | --- | --- | --- | --- |
| Full name | 14/14 | 17/18 (1 wrong) | 19/20 (1 wrong) | 14/14 | 15/16 (1 wrong) | 96% |
| Date of birth | 14/14 | 16/16 |  |  |  | 100% |
| PAN | 14/14 |  | 17/17 | 13/14 (1 wrong) |  | 98% |
| Gender |  | 18/18 |  |  |  | 100% |
| Address |  | 18/18 |  |  | 15/16 (1 wrong) | 97% |
| Pincode |  | 18/18 |  |  |  | 100% |
| Annual income |  |  | 20/20 | 14/14 | 13/15 (2 missing) | 96% |
| Employer |  |  | 20/20 | 13/13 |  | 100% |
| Income proof date |  |  | 20/20 | 14/14 | 16/16 | 100% |

No document source (asked in chat): Occupation, Marital status, Nominee name, relation and date of birth, Height and weight, Health conditions, Tobacco and alcohol, Existing cover, Email.
