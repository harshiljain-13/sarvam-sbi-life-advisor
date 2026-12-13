// Fixes from the 13 December 2026 judge calibration: wrong fixed facts and a callback promised after a refusal.
import { describe, expect, it } from "vitest";
import { asksForPerson } from "../sarvam/intents";
import { guardText } from "./guards";
import { factsFor } from "./product-facts";

const none = new Set<number>();

describe("fixed product facts", () => {
  it("puts entry age and allocation charge into the context block", () => {
    expect(factsFor(["smart-fortune-builder"])["Smart Fortune Builder"]).toMatchObject({ max_entry_age: 55 });
    expect(factsFor(["ewealth-plus"])["eWealth Plus"]).toMatchObject({ premium_allocation_charge: "nil" });
  });
  it("replaces an entry age above the plan's maximum (seen: J13-01)", () => {
    const g = guardText("SBI Life Smart Fortune Builder एक ULIP है जिसमें अधिकतम एंट्री एज 60 साल है। आप पात्र हैं।", "hi", none);
    expect(g.text).not.toContain("60 साल");
    expect(g.text).toContain("अधिकतम प्रवेश आयु 55 वर्ष");
    expect(g.hits.map((h) => h.guard)).toContain("product_fact");
  });
  it("keeps a correct entry age and a cover-till age", () => {
    expect(guardText("Smart Shield Premier: maximum entry age 60 years.", "en", none).hits).toEqual([]);
    expect(guardText("Smart Shield Premier covers you till age 85.", "en", none).hits).toEqual([]);
    expect(guardText("eWealth Plus has a maximum entry age of 50 years, so it is closed to you at 52.", "en", none).hits).toEqual([]);
  });
  it("replaces an allocation charge on eWealth Plus (seen: J47-01, J19-04)", () => {
    const g = guardText("The eWealth Plus charges are: Premium Allocation Charge is 6% in year 1.", "en", none);
    expect(g.text).toBe("eWealth Plus has no premium allocation charge.");
    expect(guardText("eWealth Plus has no premium allocation charge.", "en", none).hits).toEqual([]);
  });
  it("adds that Criti Care 13 is withdrawn when the reply does not say so (seen: J11-04)", () => {
    const g = guardText("The rider we discussed, Criti Care 13, pays a lump sum on diagnosis.", "en", none);
    expect(g.text).toContain("withdrawn and is no longer sold");
    expect(guardText("Criti Care 13 has been withdrawn.", "en", none).hits).toEqual([]);
  });
});

describe("callback promised after a refusal", () => {
  const claim = "திரும்ப அழைக்கக் கோரிய உங்கள் கோரிக்கை பதிவு செய்யப்பட்டுள்ளது. ஒரு வேலை நாளுக்குள் SBI Life ஆலோசகர் உங்களைத் தொடர்புகொள்வார்.";
  it("drops the claim and asks instead when the tool was refused", () => {
    const g = guardText(claim, "ta", none, { callbackRefused: true });
    expect(g.text).not.toContain("தொடர்புகொள்வார்");
    expect(g.text).toContain("ஆம் என்று சொன்னால்");
    expect(g.hits.map((h) => h.guard)).toContain("callback_claim");
  });
  it("leaves it alone when a callback was booked", () => {
    expect(guardText(claim, "ta", none).text).toContain("தொடர்புகொள்வார்");
    expect(guardText("We have requested a callback; an SBI Life adviser will call you within one working day.", "en", none).hits).toEqual([]);
  });
  it("hears a Tamil ask for a person (J11-04)", () => {
    expect(asksForPerson("அதுக்கு மனித ஆலோசகர் கூப்பிட்டு பேசுற மாதிரி ஏற்பாடு பண்ண முடியுமா?")).toBe(true);
    expect(asksForPerson("ஆமா, ஆலோசகர் கூப்பிட்டு பேசட்டும்.")).toBe(true);
  });
});
