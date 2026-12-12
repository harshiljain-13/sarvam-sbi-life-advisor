import { describe, expect, it } from "vitest";
import type { Lang } from "../../types";
import { guardText } from "./guards";
import { factsFor, PRODUCT_FACTS, productsNamed } from "./product-facts";

const none = new Set<number>();
const types = (t: string, lang: Lang = "en") => guardText(t, lang, none);

describe("product facts", () => {
  it("knows which plans are unit-linked from their UIN", () => {
    const linked = PRODUCT_FACTS.filter((p) => p.market_linked).map((p) => p.id).sort();
    expect(linked).toEqual(["ewealth-plus", "retire-smart-plus", "smart-fortune-builder", "smart-scholar-plus"]);
    expect(factsFor(["eshield-insta"])["eShield Insta"]).toMatchObject({ market_linked: false, lock_in_years: null });
  });
  it("reads plan names, longest first", () => {
    expect(productsNamed("SBI Life Smart Shield Premier vs Smart Platina Young Achiever").map((p) => p.id).sort())
      .toEqual(["smart-platina-young-achiever", "smart-shield-premier"]);
    expect(productsNamed("ई-शील्ड इंस्टा एक टर्म प्लान है").map((p) => p.id)).toEqual(["eshield-insta"]);
  });
});

describe("product-type guard", () => {
  it("fixes eShield Insta called market-linked with a lock-in, in five languages", () => {
    for (const [lang, text] of [
      ["en", "eShield Insta is a market-linked plan with a 5-year lock-in."],
      ["hinglish", "eShield Insta ek market-linked plan hai jisme 5 saal ka lock-in hai."],
      ["hi", "eShield Insta बाज़ार से जुड़ा प्लान है और इसमें 5 साल का लॉक-इन है।"],
      ["mr", "eShield Insta ही बाजाराशी संलग्न योजना आहे."],
      ["ta", "eShield Insta ஒரு சந்தை சார்ந்த திட்டம்."],
    ] as [Lang, string][]) {
      const g = types(text, lang);
      expect(g.hits.map((h) => h.guard)).toContain("product_type");
      expect(g.text).toContain("eShield Insta");
    }
    expect(types("eShield Insta is a market-linked plan.").text).toBe("eShield Insta is not a market-linked plan and has no lock-in period.");
  });
  it("follows the plan named in an earlier sentence", () => {
    const g = types("Smart Platina Plus gives guaranteed income. It has a 5-year lock-in period.");
    expect(g.hits.map((h) => h.guard)).toEqual(["product_type"]);
    expect(g.text).toMatch(/^Smart Platina Plus gives guaranteed income\./);
  });
  it("keeps true statements, denials and comparisons", () => {
    for (const t of [
      "eWealth Plus is market-linked and has a 5-year lock-in.",
      "eShield Insta is not market-linked and has no lock-in.",
      "eShield Insta koi market-linked plan nahi hai.",
      "Unlike eShield Insta, eWealth Plus is market-linked with a 5-year lock-in.",
      "ULIPs such as these have a 5-year lock-in; Smart Shield Plus is pure term.",
      "Smart Platina Plus gives guaranteed income every year.",
      "Retire Smart Plus adds Guaranteed Additions to the fund.",
    ]) expect(types(t).hits).toEqual([]);
  });
  it("does not let a ULIP's returns be called guaranteed", () => {
    const g = types("eWealth Plus gives guaranteed returns of 8%.");
    expect(g.hits.map((h) => h.guard)).toEqual(["product_type"]);
    expect(g.text).toMatch(/not guaranteed/);
    expect(types("eWealth Plus में गारंटीड रिटर्न मिलता है।", "hi").hits.map((h) => h.guard)).toEqual(["product_type"]);
  });
});

describe("search before giving up", () => {
  it("recognises a reply that gives up, in five languages", async () => {
    const { isPunt } = await import("../sarvam/index");
    for (const t of [
      "We don't have accurate information about the fund options right now.",
      "अभी हम detailed product documents access नहीं कर पा रहे हैं।",
      "Is bare mein SBI Life ke documents mein pakki jaankari nahi mili.",
      "eWealth Plus-ல் உள்ள ஃபண்ட் ஆப்ஷன்கள் பற்றி எங்களிடம் துல்லியமான தகவல் இல்லை.",
      "याबद्दल आमच्याकडे माहिती नाही.",
    ]) expect(isPunt(t), t).toBe(true);
    expect(isPunt("Smart Shield Plus pays the sum assured to your family if you pass away during the term.")).toBe(false);
  });
});

describe("search before giving up, more phrasings", () => {
  it("catches 'I do not yet have the exact rate table'", async () => {
    const { isPunt } = await import("../sarvam/index");
    expect(isPunt("I do not yet have the exact rate table from the sales guide to give you a precise figure.")).toBe(true);
  });
});
