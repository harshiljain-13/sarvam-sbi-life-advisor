import type { Lang } from "../../types";
import { T } from "../copy";
import { ridersFor } from "../../products";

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
  /** Oldest age at entry, where the sales guide states one plain number (evals/trajectory/product_facts.yaml). */
  max_entry_age?: number;
  /** The plan has no premium allocation charge (eWealth Plus brochure: "Premium Allocation Charge: Nil"). */
  allocation_charge_nil?: boolean;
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

// Checked facts from the KB, added 13 December 2026 after the judge-calibration labellers found Disha stating them
// wrongly (entry age 60 for Smart Fortune Builder and 65 for Smart Shield Premier, a 6% allocation charge on eWealth
// Plus). Each one is quoted in evals/trajectory/product_facts.yaml, whose test checks the quote is in the KB.
const EXTRA: Record<string, Partial<ProductFact>> = {
  "smart-shield-premier": { max_entry_age: 60 },
  "smart-fortune-builder": { max_entry_age: 55 },
  "new-smart-samriddhi": { max_entry_age: 50 },
  "smart-scholar-plus": { max_entry_age: 50 },
  "ewealth-plus": { allocation_charge_nil: true, max_entry_age: 50 },
  "eshield-insta": { max_entry_age: 50 },
  "retire-smart-plus": { max_entry_age: 60 },
};
for (const p of PRODUCT_FACTS) Object.assign(p, EXTRA[p.id] ?? {});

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
  type Facts = { plan_type: string; market_linked: boolean; lock_in_years: number | null; max_entry_age?: number; premium_allocation_charge?: string; optional_riders?: string[] };
  const out: Record<string, Facts> = {};
  for (const id of ids) {
    const p = factById(id);
    if (!p) continue;
    const f: Facts = { plan_type: p.plan_type, market_linked: p.market_linked, lock_in_years: p.lock_in_years };
    if (p.max_entry_age) f.max_entry_age = p.max_entry_age;
    if (p.allocation_charge_nil) f.premium_allocation_charge = "nil";
    if (RIDER_CATALOGUE.has(p.id)) f.optional_riders = ridersFor(p.id).map((r) => RIDER_NAME[r]);
    out[p.name] = f;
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
  entryAge: {
    en: "The maximum entry age for {name} is {age} years.",
    hi: "{name} में अधिकतम प्रवेश आयु {age} वर्ष है।",
    hinglish: "{name} mein maximum entry age {age} saal hai.",
    mr: "{name} साठी कमाल प्रवेश वय {age} वर्षे आहे.",
    ta: "{name} இல் அதிகபட்ச நுழைவு வயது {age} ஆண்டுகள்.",
  },
  noAllocation: {
    en: "{name} has no premium allocation charge.",
    hi: "{name} में कोई प्रीमियम एलोकेशन चार्ज नहीं है।",
    hinglish: "{name} mein koi premium allocation charge nahi hai.",
    mr: "{name} मध्ये कोणताही प्रीमियम अ‍ॅलोकेशन चार्ज नाही.",
    ta: "{name} இல் பிரீமியம் அலோகேஷன் கட்டணம் இல்லை.",
  },
  withdrawn: {
    en: "Please note: Criti Care 13 has been withdrawn and is no longer sold.",
    hi: "ध्यान दें: Criti Care 13 बंद हो चुका है और अब बेचा नहीं जाता।",
    hinglish: "Dhyan dein: Criti Care 13 withdrawn hai aur ab becha nahi jata.",
    mr: "लक्षात घ्या: Criti Care 13 बंद झाले आहे आणि आता विकले जात नाही.",
    ta: "கவனிக்கவும்: Criti Care 13 திரும்பப் பெறப்பட்டது, இப்போது விற்கப்படுவதில்லை.",
  },
};

// Plans whose riders the app sells (products.ts); for them, a rider the plan's documents do not list is an error.
const RIDER_CATALOGUE = new Set(["smart-shield-plus", "eshield-insta", "smart-platina-plus", "ewealth-plus", "smart-annuity-plus", "retire-smart-plus"]);
const RIDER_NAME: Record<string, string> = { wop: "Waiver of Premium", adb: "Accident Benefit" };
// Rider words per rider. Smart Platina Young Achiever and Smart Scholar Plus have a waiver built in, so they are left out.
const RIDER_WORDS: Record<string, RegExp> = {
  wop: /waiver of premium|\bWOP\b|वेवर ऑफ़? प्रीमियम|प्रीमियम (?:माफ़ी|छूट) राइडर|वेव्हर ऑफ प्रीमियम|வேவர் ஆஃப் பிரீமியம்/i,
  adb: /accident(?:al)? (?:death )?benefit|\bADB\b|\bABR\b|एक्सीडेंट(?:ल)? (?:डेथ )?बेनिफिट|दुर्घटना (?:लाभ|मृत्यु लाभ)|अपघात लाभ|விபத்து (?:நன்மை|பலன்)/i,
};
const RIDER_FIX = {
  only: {
    en: "{name} offers only these optional riders: {list}.",
    hi: "{name} में केवल ये वैकल्पिक राइडर उपलब्ध हैं: {list}।",
    hinglish: "{name} mein sirf ye optional riders milte hain: {list}.",
    mr: "{name} मध्ये फक्त हे पर्यायी रायडर उपलब्ध आहेत: {list}.",
    ta: "{name} இல் இந்த விருப்ப ரைடர்கள் மட்டுமே உள்ளன: {list}.",
  },
  none: {
    en: "{name} has no optional riders.",
    hi: "{name} में कोई वैकल्पिक राइडर नहीं है।",
    hinglish: "{name} mein koi optional rider nahi hai.",
    mr: "{name} मध्ये कोणताही पर्यायी रायडर नाही.",
    ta: "{name} இல் விருப்ப ரைடர் எதுவும் இல்லை.",
  },
};

/** A rider offered on a plan whose documents do not list it (seen: Waiver of Premium on Smart Shield Plus). */
export function checkRider(sentence: string, lang: Lang, context?: ProductFact): ProductTypeCheck {
  if (NEGATION.test(sentence)) return { drop: false };
  const named = productsNamed(sentence);
  const p = named.length === 1 ? named[0] : !named.length ? context : undefined;
  if (!p || !RIDER_CATALOGUE.has(p.id)) return { drop: false };
  const ok = ridersFor(p.id);
  const bad = Object.keys(RIDER_WORDS).filter((r) => !ok.includes(r) && RIDER_WORDS[r].test(sentence));
  if (!bad.length) return { drop: false };
  const fix = ok.length
    ? T(lang, RIDER_FIX.only).replace("{name}", p.name).replace("{list}", ok.map((r) => RIDER_NAME[r]).join(", "))
    : T(lang, RIDER_FIX.none).replace("{name}", p.name);
  return { drop: true, fix, detail: `${p.id} offered ${bad.join(", ")}` };
}

// Same patterns as the grader (evals/trajectory/facts.py), so the live guard and the eval agree.
const ENTRY_WORD = /\bentry\b|\benter|\bjoin|\bmax(?:imum)? age|एंट्री|प्रवेश|सामील|अधिकतम (?:आयु|उम्र)|நுழைவு|சேர/i;
const MAX_WORD = /\bmax(?:imum)?\b|\bup ?to\b|\btill\b|\buntil\b|\btak\b|तक|अधिकतम|पर्यंत|வரை|அதிகபட்ச/i;
const NOT_ENTRY = /maturity|mature|cover(?:age)?\b|policy term|\bterm\b|vesting|मैच्योरिटी|परिपक्वता|कवर|अवधि|मुदत|முதிர்வு|காப்பீடு|காலம்/i;
const ALLOCATION = /allocation charge|एलोकेशन चार्ज|आवंटन (?:शुल्क|प्रभार)|वाटप शुल्क|ஒதுக்கீட்டுக் கட்டணம்|அலோகேஷன்/i;
const NIL = /\bnil\b|\bno\b|\bzero\b|\bnone\b|\bnot\b|\bnahi|\bkoi\b|शून्य|नहीं|कोई|नाही|இல்லை|பூஜ்ஜியம்/i;
const CRITI_CARE = /criti ?care|क्रिटी केयर|क्रिटि केयर|கிரிட்டி கேர்/i;
const WITHDRAWN = /withdrawn|विथड्रॉ|बेचा नहीं|बिक्री (?:के लिए )?(?:उपलब्ध )?नहीं|no longer|discontinued|not (?:sold|available|on sale)|band ho|बंद|वापस ले|अब (?:नहीं|उपलब्ध नहीं)|नहीं बेच|उपलब्ध नहीं|विक्री बंद|திரும்பப் பெறப்பட்ட|நிறுத்தப்பட்ட|கிடைக்காது|விற்கப்படுவதில்லை/i;

/** A fixed figure stated wrongly: an entry age above the plan's maximum, or an allocation charge on a plan with none. */
export function checkProductRule(sentence: string, lang: Lang, context?: ProductFact): ProductTypeCheck {
  const named = productsNamed(sentence);
  const p = named.length === 1 ? named[0] : !named.length ? context : undefined;
  if (!p) return { drop: false };
  if (p.max_entry_age && ENTRY_WORD.test(sentence) && MAX_WORD.test(sentence) && !NOT_ENTRY.test(sentence)) {
    const ages = [...sentence.matchAll(/(?<![\d,.₹])(\d{2})(?![\d,])/g)].map((m) => Number(m[1])).filter((n) => n <= 99);
    // "The maximum entry age is 50, so at 52 you are not eligible" states the right limit and stays.
    if (ages.length && Math.max(...ages) > p.max_entry_age && !ages.includes(p.max_entry_age)) {
      const fix = T(lang, FIX.entryAge).replace("{name}", p.name).replace("{age}", String(p.max_entry_age));
      return { drop: true, fix, detail: `${p.id} entry age ${Math.max(...ages)} > ${p.max_entry_age}` };
    }
  }
  if (p.allocation_charge_nil && ALLOCATION.test(sentence) && !NIL.test(sentence)) {
    return { drop: true, fix: T(lang, FIX.noAllocation).replace("{name}", p.name), detail: `${p.id} allocation charge claimed` };
  }
  return { drop: false };
}

/** The withdrawn Criti Care 13 rider named without saying it is no longer sold: the line to add, or null. */
export function withdrawnNote(text: string, lang: Lang): string | null {
  return CRITI_CARE.test(text) && !WITHDRAWN.test(text) ? T(lang, FIX.withdrawn) : null;
}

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
