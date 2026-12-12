# Current first-pass underwriting rules

Live rule set: **version 3**, published 2026-12-12 (adds UW-DOC-03, income proof recency). Source of truth is the rule set in the backend database (portal: Rules page; API: `GET /v1/staff/rulesets/live`). The seed copy is `backend/app/underwriting/`.

All thresholds are synthetic demo values. The engine runs every rule and the worst outcome wins: **decline > refer > approve**. If no rule fires, the verdict is approve. The engine never makes the final call: an underwriter decides every case in the portal.

| Rule | What it checks | Fires when | Outcome |
|---|---|---|---|
| UW-AGE-01 | Age vs the product's entry band | Age below minimum or above maximum entry age | Decline |
| UW-FIN-01A | Cover to income, under 35 | Cover > 25x annual income | Refer |
| UW-FIN-01B | Cover to income, 35 to 44 | Cover > 20x annual income | Refer |
| UW-FIN-01C | Cover to income, 45 and over | Cover > 12x annual income | Refer |
| UW-FIN-02 | Affordability | Annual premium > 30% of income | Refer |
| UW-MED-01 | Diabetes or hypertension disclosed | Either is ticked | Refer |
| UW-MED-02 | Heart condition or cancer disclosed | Either is ticked | Decline |
| UW-MED-03 | Other condition typed in free text | Text the rules cannot classify | Refer |
| UW-BMI-01 | BMI refer band | BMI 32 to 35 | Refer |
| UW-BMI-02 | BMI outside insurable range | BMI > 35 or < 16 | Decline |
| UW-OCC-01 | Hazardous occupation | Occupation on the hazardous list | Refer |
| UW-OCC-02 | Occupation typed in | Free-text occupation not on the list | Refer |
| UW-NML-01 | Non-medical limit | Sum assured > Rs 1 crore (medicals needed) | Refer |
| UW-DOC-01 | Document vs proposal mismatch | Any extracted field differs from what the customer entered (income amounts within 10% count as the same, text ignores case and spacing; engine change in PR 30, rule set unchanged) | Refer |
| UW-DOC-02 | Income proof quality | Income proof missing, or read with confidence < 0.75 | Refer |
| UW-DOC-03 | Income proof recency | Pay slip or statement older than 3 months, or Form 16 / ITR not the latest year | Refer |
| UW-MISS-01 | Key data missing | DOB, income, height or weight missing | Refer |

## Offer a lower cover

When a cover-to-income rule (UW-FIN-01A/B/C) fires, the portal can offer the largest cover the rule allows: income x the multiple, rounded down to Rs 5 lakh, capped at the Rs 1 crore non-medical limit if UW-NML-01 also fired, and never below Rs 10 lakh. The premium is scaled in proportion and labelled indicative.

## Changing a rule

Admins edit rules in the portal (Rules page), save a draft, run the simulator against past applications, then publish. Every assessment records the rule version it ran on, so older cases show a "re-assess" banner when the live version would decide differently.
