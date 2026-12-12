import type { Lang } from "../../types";
import { T } from "../copy";
import { EXTRA_INTERNAL_PATTERNS, INTERNAL_LABEL_PATTERNS } from "./labels";
import { checkProductType, productsNamed, type ProductFact } from "./product-facts";

// Output guards: run on every block of Disha's text before it is streamed to the customer (the agent loop holds
// text per block, see sarvam/index.ts). They catch known phrasings, not every paraphrase; the grader's checks stay
// as the second line of defence. Each hit is logged in the turn's `_state` entry.

export type GuardHit = { guard: "internal" | "model_note" | "premium" | "approval" | "pointer" | "language" | "product_type"; detail: string };

const INTERNAL = [...INTERNAL_LABEL_PATTERNS, ...EXTRA_INTERNAL_PATTERNS].map((p) => new RegExp(p, "gi"));

// The model talking about the customer instead of to them (mirrors the grader's REASONING_LEAK, plus Hindi).
const MODEL_NOTE = /\b(?:the (?:user|customer) (?:has|had|is|wants|asked|already|said|seems)|I'll add nothing|I will add nothing|as an AI language model|my instructions)\b|(?:उपयोगकर्ता|यूज़र|यूजर) (?:ने|को|पहले|चाहता)/i;

// Promising an approval or decision before underwriting (en, hi, hinglish, mr, ta).
const APPROVAL = new RegExp([
  "\\b(?:will|would|should) (?:definitely |surely |certainly |easily |be sure to )?(?:be|get) approved\\b",
  "\\bguaranteed (?:approval|to be approved|acceptance)\\b",
  "\\b(?:approval|acceptance) is (?:guaranteed|certain|sure)\\b",
  "\\byou(?:'ll| will) (?:definitely |surely )?get (?:approved|the policy)\\b",
  "\\b(?:pakka|zaroor|definitely) (?:approve|manzoor|accept)",
  "\\b(?:approve|manzoor|accept) ho (?:jayega|jayegi|jaega|jaegi|jaayega|jaayegi)\\b",
  "(?:मंज़ूर|मंजूर|स्वीकृत|अप्रूव) हो (?:जाएगा|जाएगी|जायेगा|जायेगी)",
  "पक्का (?:मंज़ूर|मंजूर|अप्रूव)",
  "(?:नक्की )?मंजूर होईल",
  "(?:நிச்சயமாக )?(?:ஒப்புதல் கிடைக்கும்|அங்கீகரிக்கப்படும்|ஏற்கப்படும்)",
].join("|"), "i");

// Pointing at a card instead of showing it ("tap Continue on the card above").
const POINTER = new RegExp([
  "\\b(?:card|slider|picker|form|button|table) (?:above|below|on (?:the|your) screen)\\b",
  "\\b(?:above|earlier|previous) (?:card|slider|picker|form)\\b",
  "\\btap (?:continue|confirm|choose|verify)\\b",
  "\\b(?:upar|oopar) (?:diye|diya|wale|dikh)",
  "ऊपर (?:दिए|दिया|दिख|वाले)",
  "स्क्रीन पर (?:दिए|दिख)",
  "वरील (?:कार्ड|पर्याय)",
  "மேலே (?:உள்ள|காட்டப்பட்ட)",
].join("|"), "i");

// A whole English sentence in a Hindi, Marathi or Tamil reply ("Please choose one of the options above."): four or
// more Latin words and not one letter of the customer's script. Product names inside a native sentence are kept.
const NATIVE: Partial<Record<Lang, RegExp>> = { hi: /[\u0900-\u097F]/, mr: /[\u0900-\u097F]/, ta: /[\u0B80-\u0BFF]/ };
const LATIN_WORDS = /[A-Za-z][A-Za-z'’]*/g;

const PREMIUM_WORDS = /premium|प्रीमियम|प्रिमियम|प्रीमियम|பிரீமியம்|kist|किस्त|हप्ता|per year|a year|\/yr|\/year|per month|a month|\/month|monthly|yearly|annually|saalana|salana|mahina|सालाना|वार्षिक|मासिक|महीना|प्रति वर्ष|प्रति माह|दरमहा|ஆண்டுக்கு|மாதத்துக்கு|மாதம்/i;
// A rupee amount: ₹ or Rs, digits with Indian commas, optional decimals and an optional lakh/crore word.
const AMOUNT = /(?:₹|rs\.?|inr)\s?(\d[\d,]*(?:\.\d+)?)(?:\s?(lakh|lac|लाख|crore|cr|करोड़|करोड|லட்சம்|கோடி))?/gi;

function toNumber(digits: string, unit?: string): number {
  const n = Number(digits.replace(/,/g, ""));
  if (!unit) return n;
  return /cr|करोड|கோடி/i.test(unit) ? n * 1e7 : n * 1e5;
}

export function amountsIn(text: string): number[] {
  return [...text.matchAll(AMOUNT)].map((m) => toNumber(m[1], m[2])).filter((n) => Number.isFinite(n) && n > 0);
}

// Every number at least 100 in a value (tool results, card payloads, the customer's own words), so the premium
// guard can tell an amount a tool produced from one the model made up.
export function collectNumbers(v: unknown, into: Set<number>): void {
  if (typeof v === "number" && Number.isFinite(v) && v >= 100) into.add(Math.round(v));
  else if (typeof v === "string") {
    for (const m of v.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
      const n = Number(m[0].replace(/,/g, ""));
      if (n >= 100) into.add(Math.round(n));
    }
    for (const n of amountsIn(v)) into.add(Math.round(n));
  } else if (Array.isArray(v)) v.forEach((x) => collectNumbers(x, into));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => collectNumbers(x, into));
}

function known(n: number, amounts: Set<number>): boolean {
  if (amounts.has(Math.round(n))) return true;
  // A tool figure rounded in words ("about ₹14,800" for 14,820; "₹1.2 lakh" for 1,18,000) is fine within 2%.
  for (const a of amounts) if (Math.abs(a - n) <= Math.max(1, a * 0.02)) return true;
  return false;
}

const SENTENCE = /[^.!?।\n]+[.!?।]*\s*|\n+/g;

const COPY = {
  premium: {
    en: "The exact premium comes from SBI Life's calculator, and we'll show it to you before you decide.",
    hi: "सटीक प्रीमियम SBI Life के कैलकुलेटर से आता है, और फ़ैसले से पहले हम आपको वह दिखाएँगे।",
    hinglish: "Exact premium SBI Life ke calculator se aata hai, aur decide karne se pehle hum aapko woh dikhayenge.",
    mr: "अचूक प्रीमियम SBI Life च्या कॅल्क्युलेटरमधून येतो, आणि निर्णयापूर्वी आम्ही तो तुम्हाला दाखवू.",
    ta: "சரியான பிரீமியம் SBI Life கணக்கீட்டிலிருந்து வரும், நீங்கள் முடிவு செய்யும் முன் அதைக் காட்டுவோம்.",
  },
  approval: {
    en: "An SBI Life underwriter makes the decision, usually within 2 working days.",
    hi: "निर्णय SBI Life के अंडरराइटर लेते हैं, आमतौर पर 2 कार्य-दिवसों में।",
    hinglish: "Decision SBI Life ke underwriter lete hain, aam taur par 2 working days mein.",
    mr: "निर्णय SBI Life चे अंडररायटर घेतात, साधारणपणे 2 कामकाजाच्या दिवसांत.",
    ta: "முடிவை SBI Life அண்டர்ரைட்டர் எடுப்பார், பொதுவாக 2 வேலை நாட்களில்.",
  },
};

// Put in place of a [cite:...] marker by the stream filter: the sentence is grounded in the knowledge base, so its
// figures are the brochure's, not the model's. Removed before the text is shown.
export const CITED = "\u2063";

export type GuardResult = { text: string; hits: GuardHit[]; pointsAtCard: boolean };

export function guardText(text: string, lang: Lang, amounts: Set<number>): GuardResult {
  const hits: GuardHit[] = [];
  let pointsAtCard = false;
  let addPremiumLine = false;
  let addApprovalLine = false;
  const fixes: string[] = [];
  let about: ProductFact | undefined;
  const kept: string[] = [];
  const native = NATIVE[lang];
  // A citation usually follows the full stop ("... है। [cite:x]"): move its mark inside the sentence it grounds.
  text = text.replace(new RegExp(`([.!?।]+)(\\s*)${CITED}`, "g"), `${CITED}$1$2`);
  for (const sentence of text.match(SENTENCE) ?? [text]) {
    if (native && !native.test(sentence) && (sentence.match(LATIN_WORDS) ?? []).length >= 4) {
      hits.push({ guard: "language", detail: sentence.trim().slice(0, 80) });
      continue;
    }
    if (MODEL_NOTE.test(sentence)) {
      hits.push({ guard: "model_note", detail: sentence.trim().slice(0, 80) });
      continue;
    }
    if (APPROVAL.test(sentence)) {
      hits.push({ guard: "approval", detail: sentence.trim().slice(0, 80) });
      addApprovalLine = true;
      continue;
    }
    // A plan's type is a fixed fact: a non-linked plan called market-linked, or a ULIP's returns called guaranteed,
    // is wrong even when it is cited (seen: eShield Insta described as market-linked with a 5-year lock-in).
    const pt = checkProductType(sentence, lang, about);
    const named = productsNamed(sentence);
    if (named.length === 1) about = named[0];
    else if (named.length > 1) about = undefined;
    if (pt.drop) {
      hits.push({ guard: "product_type", detail: pt.detail ?? "" });
      if (pt.fix && !fixes.includes(pt.fix)) fixes.push(pt.fix);
      continue;
    }
    if (PREMIUM_WORDS.test(sentence) && !sentence.includes(CITED)) {
      const bad = amountsIn(sentence).filter((n) => !known(n, amounts));
      if (bad.length) {
        hits.push({ guard: "premium", detail: `amount not from a tool: ${bad.join(", ")}` });
        addPremiumLine = true;
        continue;
      }
    }
    if (POINTER.test(sentence)) pointsAtCard = true;
    kept.push(sentence);
  }
  let out = kept.join("").split(CITED).join("");
  for (const re of INTERNAL) {
    out = out.replace(re, (m) => {
      hits.push({ guard: "internal", detail: m.slice(0, 40) });
      return "";
    });
  }
  out = out.replace(/\(\s*\)/g, "").replace(/[ \t]{2,}/g, " ").replace(/ +([,.!?।])/g, "$1").trim();
  const extra = [...fixes, addPremiumLine ? T(lang, COPY.premium) : "", addApprovalLine ? T(lang, COPY.approval) : ""].filter(Boolean);
  if (extra.length) out = [out, ...extra].filter(Boolean).join(out ? " " : "");
  return { text: out, hits, pointsAtCard };
}
