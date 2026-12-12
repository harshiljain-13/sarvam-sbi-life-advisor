import type { Lang } from "../../types";
import { T } from "../copy";

// Fixed facts about every plan in the knowledge base, copied from the plan type each product's own documents
// state (knowledge-base/processed/catalog.json `plan_type`, backed by the UIN: an "L" in the UIN is unit-linked,
// an "N" is non-linked). These never change between turns, so they are enforced in code rather than left to the
// model: they go into the context block for the plans in play, and the product-type guard below removes a
// sentence that calls a non-linked plan market-linked (or gives it a lock-in), or calls a ULIP's returns guaranteed.

export type ProductFact = {
  id: string;
  name: string;
  /** Names as Disha or the customer write them: Latin, and the common Devanagari / Tamil spellings. */
  aliases: string[];
  plan_type: string;
  uin: string;
  market_linked: boolean;
  /** ULIPs: no money can be taken out in the first five policy years. */
  lock_in_years: number | null;
};

const f = (id: string, name: string, uin: string, plan_type: string, aliases: string[] = []): ProductFact => {
  const linked = uin[3] === "L";
  return { id, name, uin, plan_type, market_linked: linked, lock_in_years: linked ? 5 : null, aliases: [name, ...aliases] };
};

export const PRODUCT_FACTS: ProductFact[] = [
  f("smart-shield-plus", "Smart Shield Plus", "111N150V01", "pure term plan (non-linked, non-participating)", ["स्मार्ट शील्ड प्लस"]),
  f("eshield-insta", "eShield Insta", "111N141V02", "term plan with an optional return of premium (non-linked, non-participating)", ["e-Shield Insta", "e Shield Insta", "ई-शील्ड इंस्टा", "ईशील्ड इंस्टा", "ई शील्ड इंस्टा"]),
  f("saral-jeevan-bima", "Saral Jeevan Bima", "111N128V02", "standard pure term plan (non-linked)", ["सरल जीवन बीमा"]),
  f("smart-shield-premier", "Smart Shield Premier", "111N145V01", "pure term plan (non-linked, non-participating)", ["स्मार्ट शील्ड प्रीमियर"]),
  f("ewealth-plus", "eWealth Plus", "111L147V01", "unit-linked savings plan (ULIP)", ["e-Wealth Plus", "ई-वेल्थ प्लस", "ईवेल्थ प्लस"]),
  f("smart-fortune-builder", "Smart Fortune Builder", "111L142V01", "unit-linked savings plan (ULIP)", ["स्मार्ट फॉर्च्यून बिल्डर"]),
  f("smart-platina-plus", "Smart Platina Plus", "111N133V06", "guaranteed savings plan (non-linked, non-participating)", ["स्मार्ट प्लेटिना प्लस"]),
  f("new-smart-samriddhi", "New Smart Samriddhi", "111N129V05", "guaranteed savings plan (non-linked, non-participating)", ["न्यू स्मार्ट समृद्धि"]),
  f("smart-annuity-plus", "Smart Annuity Plus", "111N134V10", "annuity plan (non-linked, non-participating)", ["स्मार्ट एन्युटी प्लस", "स्मार्ट एन्युइटी प्लस", "स्मार्ट ऐन्युटी प्लस"]),
  f("retire-smart-plus", "Retire Smart Plus", "111L135V02", "unit-linked pension plan (ULIP)", ["रिटायर स्मार्ट प्लस"]),
  f("saral-pension", "Saral Pension", "111N130V03", "standard immediate annuity plan (non-linked)", ["सरल पेंशन"]),
  f("smart-platina-young-achiever", "Smart Platina Young Achiever", "111N173V03", "child savings plan (non-linked, non-participating)", ["स्मार्ट प्लेटिना यंग अचीवर"]),
  f("smart-scholar-plus", "Smart Scholar Plus", "111L144V01", "unit-linked child plan (ULIP)", ["स्मार्ट स्कॉलर प्लस"]),
];

export const factById = (id: string) => PRODUCT_FACTS.find((p) => p.id === id);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[-\s]+/g, "[-\\s]?");
// Longest names first, so "Smart Shield Premier" is not read as "Smart Shield Plus" and "Smart Platina Young
// Achiever" not as "Smart Platina Plus". Latin names match case-insensitively without word boundaries in scripts.
const NAME_RES: [ProductFact, RegExp][] = PRODUCT_FACTS
  .flatMap((p) => p.aliases.map((a) => [p, a] as const))
  .sort((a, b) => b[1].length - a[1].length)
  .map(([p, a]) => [p, new RegExp(esc(a), "i")]);

/** The plans a piece of text names, each once, in no particular order. */
export function productsNamed(text: string): ProductFact[] {
  let rest = text;
  const out: ProductFact[] = [];
  for (const [p, re] of NAME_RES) {
    const m = rest.match(re);
    if (!m) continue;
    rest = rest.replace(new RegExp(re.source, "gi"), " ");
    if (!out.includes(p)) out.push(p);
  }
  return out;
}

/** What the context block carries for the plans in play, so Disha does not have to recall a plan's type. */
export function factsFor(ids: Iterable<string>) {
  const out: Record<string, { plan_type: string; market_linked: boolean; lock_in_years: number | null }> = {};
  for (const id of ids) {
    const p = factById(id);
    if (p) out[p.name] = { plan_type: p.plan_type, market_linked: p.market_linked, lock_in_years: p.lock_in_years };
  }
  return out;
}

// "ULIP" or "unit-linked" with no plan name is a generic explanation ("ULIPs have a 5-year lock-in"), not a claim
// about a named non-linked plan.
const GENERIC_LINKED = /\bULIPs?\b|unit[-\s]?linked|यूलिप|யூலிப்/i;
const LINKED_CLAIM = new RegExp([
  "market[-\\s]?linked", "\\block[-\\s]?in\\b", "\\bNAV\\b", "\\bfund value\\b", "\\bunits?\\b(?! of)",
  "market se jud", "बाज़ार से जुड़", "बाजार से जुड़", "मार्केट[-\\s]?लिंक्ड", "लॉक[-\\s]?इन", "फंड वैल्यू", "फ़ंड वैल्यू",
  "बाजाराशी (?:संलग्न|जोडलेल)", "சந்தை(?:யுடன்)? (?:சார்ந்த|இணைக்கப்பட்ட)", "லாக்[-\\s]?இன்",
].join("|"), "i");
const GUARANTEED_RETURN = new RegExp([
  "guaranteed (?:returns?|growth|profit)", "returns? (?:is|are) guaranteed", "assured returns?",
  "guaranteed? (?:return|returns|munafa)", "pakka return",
  "गारंटीड? (?:रिटर्न|रिटर्न्स|मुनाफ़ा|मुनाफा)", "निश्चित (?:रिटर्न|लाभ|मुनाफ़ा)", "हमी(?:चा)? परतावा", "உத்தரவாத (?:வருமானம்|லாபம்)",
].join("|"), "i");
// A sentence that denies the claim ("is not market-linked", "koi lock-in nahi") is right, not wrong.
const NEGATION = /\b(?:not|no|non[-\s]?linked|isn't|doesn't|don't|without|never|neither|nor|nahi|nahin|na)\b|नहीं|नही|न तो|बिना|नाही|नसलेल|இல்லை|அல்ல/i;

const FIX = {
  notLinked: {
    en: "{name} is not a market-linked plan and has no lock-in period.",
    hi: "{name} बाज़ार से जुड़ा प्लान नहीं है और इसमें कोई लॉक-इन अवधि नहीं है।",
    hinglish: "{name} market-linked plan nahi hai aur isme koi lock-in period nahi hai.",
    mr: "{name} ही बाजाराशी संलग्न योजना नाही आणि यात लॉक-इन कालावधी नाही.",
    ta: "{name} சந்தை சார்ந்த திட்டம் அல்ல, இதில் லாக்-இன் காலம் இல்லை.",
  },
  notGuaranteed: {
    en: "Returns on {name} depend on how its funds perform and are not guaranteed.",
    hi: "{name} में रिटर्न फंड के प्रदर्शन पर निर्भर करते हैं और गारंटीड नहीं हैं।",
    hinglish: "{name} mein returns fund ke performance par depend karte hain, guaranteed nahi hain.",
    mr: "{name} मधील परतावा फंडांच्या कामगिरीवर अवलंबून असतो आणि हमीचा नसतो.",
    ta: "{name} இல் வருமானம் நிதிகளின் செயல்திறனைப் பொறுத்தது, உத்தரவாதம் இல்லை.",
  },
};

export type ProductTypeCheck = { drop: boolean; fix?: string; detail?: string };

/**
 * Check one sentence of Disha's reply. `context` is the plan the reply was about so far (the last plan named in
 * an earlier sentence), used when this sentence names none ("It has a 5-year lock-in").
 */
export function checkProductType(sentence: string, lang: Lang, context?: ProductFact): ProductTypeCheck {
  if (NEGATION.test(sentence)) return { drop: false };
  const named = productsNamed(sentence);
  const generic = GENERIC_LINKED.test(sentence) && !named.some((p) => p.market_linked);
  const about = named.length ? named : context ? [context] : [];
  if (!about.length) return { drop: false };
  const linked = about.filter((p) => p.market_linked);
  const plain = about.filter((p) => !p.market_linked);
  // Only a sentence about non-linked plans alone can be wrong this way; one that also names a ULIP is a comparison.
  if (!linked.length && !generic && LINKED_CLAIM.test(sentence)) {
    const p = plain[0];
    return { drop: true, fix: T(lang, FIX.notLinked).replace("{name}", p.name), detail: `${p.id} called market-linked` };
  }
  if (!plain.length && GUARANTEED_RETURN.test(sentence)) {
    const p = linked[0];
    return { drop: true, fix: T(lang, FIX.notGuaranteed).replace("{name}", p.name), detail: `${p.id} returns called guaranteed` };
  }
  return { drop: false };
}
