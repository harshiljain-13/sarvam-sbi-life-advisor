# Advisor and document assumptions (not in SBI Life's public documents)

Three numbers in this build come from industry practice, not from the knowledge base. We searched all 73 KB
documents for them on 2026-12-12 and found no SBI Life figure, so they stay as documented demo defaults. Each is
one setting, so it can be changed without touching the rest.

| Rule | Value | Used by | What it means |
|---|---|---|---|
| Cover guide | 10 to 15 times annual income, plus loans, minus existing cover | Disha's prompt, plan cards note, mock agent, eval playbook | How much life cover Disha suggests as a starting point. A guide in conversation, never a limit. |
| Affordability guide | New premium within about 15% of annual income | Eval playbook (over-selling check) | Disha should not push a plan whose premium takes more than ~15% of income. |
| Document freshness | Salary slip and bank statement older than 3 months are stale; Form 16 / ITR older than the last financial year | Doc-extractor prompt (`stale` tag), extractor eval cases | An old income proof is flagged so the customer is asked for a recent one. |

These are separate from the underwriting ceilings in `backend/app/underwriting/default_rules.yaml`
(refer above 25x / 20x / 12x income by age, or premium above 30% of income). The advisor guide is what Disha
suggests; the underwriting ceiling is where the engine sends a case to a human. The guide sits well inside the
ceiling on purpose.

## What the KB does say (and why it does not settle the numbers)

- Every product sets maximum sum assured as "as per the Board approved underwriting policy" (for example the
  Smart Shield Plus and eShield Insta sales guides, Saral Jeevan Bima brochure). That policy is internal to SBI
  Life and not published, so the actual income multiples are not in the KB.
- The IRDAI Master Circular on protection of policyholders' interests (2024) requires a documented need analysis
  and says insurers may ask for "income details along with proof of income to ascertain the premium paying
  capacity", and asks insurers to "strengthen financial underwriting". It gives no multiple and no percentage.
- No KB document states how recent an income proof must be. The only "last six months" in the KB is about SMS
  dispatch details in the policyholder handbook. Claim documents mention bank statements only as bank-account
  proof for payouts.

Search terms used: times / x annual income, income multiple, human life value, HLV, financial underwriting,
% of income, affordab*, suitab*, need analysis, salary slip, bank statement, last 3 / 6 months, not older than,
proof of income, ITR, insurable, sum assured near income or salary.

## How to change them

- Cover guide: `agents/prompts/disha.md` (cover guide line), `apps/chatbot/src/lib/agent/sarvam/tools.ts`
  (plan cards note) and `apps/chatbot/src/lib/agent/mock-agent.ts`, then redeploy Disha.
- Affordability guide: `evals/journeys/advisor-playbook.md` rule 3.
- Freshness: `agents/prompts/doc_extractor.md` rule 8 and the `stale` cases in `evals/extraction/cases.yaml`.
- Underwriting ceilings: the portal's rules editor (publishes a new rule set version), not these files.
