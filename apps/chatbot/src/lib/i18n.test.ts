import { describe, expect, it } from "vitest";
import { DICTS, t } from "./i18n";
import { COMPARE_ROWS, PRODUCTS, RIDERS } from "./products";

// Marathi and Tamil have their own copy for every UI string and every piece of product content on a card.
// Nothing falls back to English, and Marathi never borrows Hindi.
const enKeys = Object.keys(DICTS.en);
const devanagari = /[ऀ-ॿ]/;
const tamil = /[஀-௿]/;
// Strings that read the same in Hindi and Marathi.
const SAME_IN_HI = new Set(["morning", "sources", "perYear", "inches", "year", "monthly", "yearly", "offerNew", "errEmail", "errMobile", "mobile"]);

describe("card and UI copy in Marathi and Tamil", () => {
  it.each(["mr", "ta"] as const)("%s has every English key, in its own script", (lang) => {
    const script = lang === "mr" ? devanagari : tamil;
    for (const k of enKeys) {
      expect(Object.keys(DICTS[lang]), k).toContain(k);
      expect(t(lang, k), k).toMatch(script);
    }
  });

  it("Marathi does not reuse the Hindi copy", () => {
    const same = enKeys.filter((k) => !SAME_IN_HI.has(k) && DICTS.mr[k] === DICTS.hi[k]);
    expect(same).toEqual([]);
  });

  it("the labels from the Marathi plan-card report are Marathi now", () => {
    expect(t("mr", "whyFits")).not.toBe(t("hi", "whyFits"));
    expect(t("mr", "knowMore")).not.toBe("और जानें");
    expect(t("mr", "choose")).not.toBe("यह चुनें");
    expect(t("mr", "compareSideBySide")).not.toBe("आमने-सामने तुलना करें");
    expect(t("mr", "perMonth")).toBe("/ महिना");
  });

  it.each(["mr", "ta"] as const)("%s has its own product content (category, tagline, highlights, compare rows, riders)", (lang) => {
    const script = lang === "mr" ? devanagari : tamil;
    for (const p of PRODUCTS) {
      expect(p.category[lang], p.id).toBeTruthy();
      if (p.category.en !== "ULIP" || lang === "mr") expect(p.category[lang], p.id).toMatch(script);
      expect(p.tagline[lang], p.id).toMatch(script);
      expect(p.highlights[lang], p.id).toHaveLength(p.highlights.en.length);
      for (const h of p.highlights[lang]) expect(h, p.id).toMatch(script);
      for (const [key, v] of Object.entries(p.compare)) expect(v[lang], `${p.id}.${key}`).toMatch(script);
    }
    for (const r of COMPARE_ROWS) expect(r.label[lang]).toMatch(script);
    for (const r of RIDERS) {
      expect(r.label[lang]).toMatch(script);
      expect(r.desc[lang]).toMatch(script);
    }
  });
});

describe("amounts and dates on cards in Marathi and Tamil", () => {
  it("uses the language's own lakh/crore and month names", async () => {
    const { inr, fmtDate } = await import("./format");
    expect(inr(20_000_000, "mr")).toBe("₹2 कोटी");
    expect(inr(9_500_000, "ta")).toBe("₹95 லட்சம்");
    expect(inr(20_000_000, "hi")).toBe("₹2 crore");
    expect(fmtDate("2026-12-10", "mr")).toBe("10 डिसें 2026");
    expect(fmtDate("2026-12-10", "ta")).toBe("10 டிச 2026");
    expect(fmtDate("2026-12-10")).toBe("10 Dec 2026");
  });
});
