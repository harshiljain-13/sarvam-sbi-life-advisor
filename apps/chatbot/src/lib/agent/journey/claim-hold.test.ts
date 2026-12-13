import { afterEach, describe, expect, it } from "vitest";
import { shouldHoldClaim, statesProductFact } from "./claim-hold";

const base = { kbSearches: 0, citations: 0, cardsShown: 0, tapped: false, stage: "C" };
const claim = "Smart Shield Plus mein aap baad mein cover badha sakte hain: Increasing Cover option mein har 5 saal par sum assured 10% badhta hai, aur shaadi par bhi cover badhane ka vikalp hai.";

describe("claim without a search", () => {
  afterEach(() => { delete process.env.KB_CLAIM_HOLD; });

  it("is off unless KB_CLAIM_HOLD=1", () => {
    expect(shouldHoldClaim({ ...base, text: claim })).toBe(false);
  });

  it("holds a product fact with no search and no citation (J45-02)", () => {
    process.env.KB_CLAIM_HOLD = "1";
    expect(shouldHoldClaim({ ...base, text: claim })).toBe(true);
  });

  it("lets it through after a search, with a citation, with a card, or inside the application", () => {
    process.env.KB_CLAIM_HOLD = "1";
    expect(shouldHoldClaim({ ...base, text: claim, kbSearches: 1 })).toBe(false);
    expect(shouldHoldClaim({ ...base, text: claim, citations: 2 })).toBe(false);
    expect(shouldHoldClaim({ ...base, text: claim, cardsShown: 1 })).toBe(false);
    expect(shouldHoldClaim({ ...base, text: claim, stage: "H2" })).toBe(false);
  });

  it("ignores short replies and questions without product facts", () => {
    expect(statesProductFact("Aapki umar kya hai?")).toBe(false);
    expect(statesProductFact("Namaste! Main Disha hoon. Aapke parivaar ki suraksha ke liye sahi plan dhoondhne mein madad karungi, pehle kuch sawaal poochhungi taaki sahi salah de sakoon.")).toBe(false);
    expect(statesProductFact("स्मार्ट शील्ड प्लस में 30 दिन का फ्री लुक पीरियड मिलता है, जिसमें आप पॉलिसी लौटा सकते हैं और प्रीमियम वापस मिल जाता है, कुछ कटौती के बाद।")).toBe(true);
  });
});
