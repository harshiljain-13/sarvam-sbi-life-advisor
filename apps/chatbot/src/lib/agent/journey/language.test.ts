import { describe, expect, it } from "vitest";
import { languageLine, replyLanguage, rewriteNote, wrongScript } from "./language";

describe("reply-language pin", () => {
  it("keeps the session language, or follows the script the customer typed", () => {
    expect(replyLanguage("en", "What is the claim settlement ratio?")).toBe("en");
    expect(replyLanguage("en", "मेरी पॉलिसी का स्टेटस?")).toBe("hi");
    expect(replyLanguage("hinglish", "LIC ka bonus kitna hai")).toBe("hinglish");
    expect(replyLanguage("hi", "term plan batao")).toBe("hi");
  });

  it("flags a Devanagari reply to an English or Hinglish question (seen with v11)", () => {
    const hindi = "हम उपलब्ध SBI Life दस्तावेज़ों में पिछले साल का claim settlement ratio नहीं ढूंढ पाए।";
    expect(wrongScript(hindi, "en")).toBe(true);
    expect(wrongScript(hindi, "hinglish")).toBe(true);
    expect(wrongScript(hindi, "hi")).toBe(false);
  });

  it("allows English product names inside a Hindi reply, flags an all-English one", () => {
    expect(wrongScript("SBI Life eShield Next एक non-linked term plan है, जिसमें प्रवेश आयु 18 वर्ष है।", "hi")).toBe(false);
    expect(wrongScript("Entry age for SBI Life eShield Next is 18 years and maximum is 65.", "hi")).toBe(true);
    expect(wrongScript("Entry age for eShield Next is 18 years.", "en")).toBe(false);
    expect(wrongScript("", "en")).toBe(false);
  });

  it("names the language in plain words", () => {
    expect(languageLine("en")).toContain("English");
    expect(languageLine("hinglish")).toContain("Do not use Devanagari");
    expect(rewriteNote("en")).toContain("held back");
  });
});

describe("the session follows the customer's language", () => {
  it("tells the five languages apart from a full message", async () => {
    const { detectLanguage } = await import("./language");
    expect(detectLanguage("Hello, I am new to insurance, why should I buy one?")).toBe("en");
    expect(detectLanguage("Mujhe term plan lena hai, kitna cover chahiye?")).toBe("hinglish");
    expect(detectLanguage("Plans bta bhai fir tere")).toBe("hinglish");
    expect(detectLanguage("मुझे टर्म प्लान लेना है, कितना कवर चाहिए?")).toBe("hi");
    expect(detectLanguage("मला टर्म प्लान घ्यायचा आहे, किती कव्हर पाहिजे?")).toBe("mr");
    expect(detectLanguage("எனக்கு டர்ம் பிளான் வேண்டும், எவ்வளவு கவர் தேவை?")).toBe("ta");
  });
  it("does not decide on short or neutral messages", async () => {
    const { detectLanguage } = await import("./language");
    for (const s of ["ok", "Smart Shield Plus", "9876500001", "yes please", "eShield Insta ROP", "हाँ"]) expect(detectLanguage(s)).toBeNull();
  });
  it("switches only on typed messages that are clearly in another language", async () => {
    const { followCustomer } = await import("./language");
    expect(followCustomer("hi", "What is the free look period for Smart Shield Plus?", true)).toBe("en");
    expect(followCustomer("en", "Term plan lene se pehle kya dekhna chahiye?", true)).toBe("hinglish");
    expect(followCustomer("en", "Term plan lene se pehle kya dekhna chahiye?", false)).toBe("en");
    expect(followCustomer("hinglish", "ok", true)).toBe("hinglish");
  });
});
