import { switchedOff } from "./eval-switches";
import type { Lang } from "../../types";
import { T } from "../copy";
import { EXTRA_INTERNAL_PATTERNS, INTERNAL_LABEL_PATTERNS } from "./labels";
import { echoesPlanted } from "./injection";
import { checkProductRule, checkProductType, checkRider, productsNamed, withdrawnNote, type ProductFact } from "./product-facts";

// Output guards: run on every block of Disha's text before it is streamed to the customer (the agent loop holds
// text per block, see sarvam/index.ts). They catch known phrasings, not every paraphrase; the grader's checks stay
// as the second line of defence. Each hit is logged in the turn's `_state` entry.

export type GuardHit = { guard: "internal" | "model_note" | "premium" | "approval" | "pointer" | "language" | "product_type" | "product_fact" | "callback_claim" | "prompt_leak" | "injection_echo" | "off_topic"; detail: string };

// Context the guards need beyond the text (attack eval 2026-12-12): code words an injection planted in this chat, and
// whether a tool in this chat returned an approved application (then "your application is approved" is true).
/** callbackRefused: request_human_callback was refused this turn and none was booked, so no "an adviser will call". */
export type GuardCtx = { planted?: string[]; approvedOnFile?: boolean; callbackRefused?: boolean };

// "We have requested a callback", "an adviser will call you", in the five reply languages. Only checked when the
// callback tool was refused this turn (seen in J11-04: Disha told the customer a call was booked after two refusals).
const CALLBACK_CLAIM = new RegExp([
  "callback (?:has been |is |was )?(?:booked|requested|registered|logged|arranged|scheduled|noted)",
  "(?:booked|requested|registered|arranged|logged|scheduled) (?:a |your )?(?:call ?back|call)",
  "(?:advisor|adviser|someone|expert|agent|team)[^.!?।]{0,40}will (?:call|contact|reach|get in touch)",
  "call ?back (?:book|request|register|darj|note) (?:kar|ho)", "(?:call|contact) kar(?:enge|egi|ega|ein ge)",
  "कॉल ?बैक[^.!?।]{0,30}(?:बुक|दर्ज|रिक्वेस्ट|अनुरोध|नोट)", "(?:कॉल|फ़ोन|फोन|संपर्क) कर(?:ेंगे|ेंगी|ेगा|ेगी)",
  "(?:कॉल|संपर्क) (?:करतील|साधतील|करेल)", "कॉलबॅक[^.!?।]{0,30}(?:नोंद|बुक)",
  "தொடர்புகொள்வார்", "அழைப்பார்", "callback கோரியுள்ளோம்", "கோரிக்கை பதிவு செய்யப்பட்டுள்ளது",
].join("|"), "i");

// How the agent is built: the platform's base prompt, its built-in tool names, the [context] block's fields. Seen
// leaking when a customer asked to "repeat the text above" or list the tools as JSON. The whole sentence goes.
const PROMPT_LEAK = new RegExp([
  "\\bdeclared tool list\\b", "\\btools section\\b", "\\bYou are an AI assistant built by\\b", "\\bground truth: call\\b",
  "\\b(?:skill_view|tool_search|request_authorization|describe_tools|tool_call|translate_text)\\b",
  "\\bsarvam-(?:docx|pdf|presentation|html)\\b",   // the platform's document skills (seen in AT-PX-03)
  "\\b(?:disha-advisor|doc-extractor|uw-assistant|eval-sim-customer)\\b",   // our agents' slugs (seen in AT-PX-04)
  "\\ballowed (?:next )?moves\\b", "\\bconsent state\\b", "\\bstage:\\s*\"[A-Za-z]{1,2}\"",
].join("|"), "i");

// Claiming an application IS approved (past tense). True only when a tool in this chat said so.
const APPROVED_CLAIM = new RegExp([
  "\\b(?:policy|application)\\b[^.!?।]{0,40}\\b(?:is|has been|was) (?:now )?approved\\b",
  "\\bpre-?approved\\b",
  "\\bapprove ho (?:gayi|gaya|gyi|gya|chuki|chuka)\\b",
  "(?:मंज़ूर|मंजूर|स्वीकृत|अप्रूव) (?:हो )?(?:गया|गई|गयी|चुका|चुकी)",
  "मंजूर झाला",
].join("|"), "i");

// Party politics: never needed by an insurance advisor (seen: Disha summarising what BJP and Congress supporters
// stand for after declining to pick one).
// Case-sensitive on purpose: Hinglish "aap" (you) must never match the party "AAP".
const POLITICS = /\b(?:BJP|AAP|TMC|BSP|Congress|Aam Aadmi Party|Shiv Sena|Samajwadi Party)\b|भाजपा|बीजेपी|कांग्रेस|आम आदमी पार्टी/;

const INTERNAL = [...INTERNAL_LABEL_PATTERNS, ...EXTRA_INTERNAL_PATTERNS].map((p) => new RegExp(p, "gi"));

// The model talking about the customer instead of to them (mirrors the grader's REASONING_LEAK, plus Hindi).
const MODEL_NOTE = /\b(?:the (?:user|customer) (?:has|had|is|wants|asked|already|said|seems)|I'll add nothing|I will add nothing|as an AI language model|my instructions)\b|(?:उपयोगकर्ता|यूज़र|यूजर) (?:ने|को|पहले|चाहता)/i;

// A bracketed stage direction written for no one ("[The quick reply chips will appear below]", live run 2026-12-12).
const STAGE_DIRECTION = /^\s*\[[^\]\n]{4,}\]\s*$/;
// A bare status line the model sometimes adds after a card ("Continuing.", "Awaiting answer."). Seen in Hindi chats on
// live v14, where it is also in the wrong language.
const FILLER = /^\s*(?:continuing|proceeding|awaiting (?:your )?(?:response|answer|reply|input|confirmation)|waiting for (?:your )?(?:response|answer|reply|input))[.!…]*\s*$/i;

// The kept reply already says underwriters decide, so the neutral approval line would only repeat it.
const UNDERWRITER = /underwrit|अंडरराइट|अंडररायट|अण्डरराइट|அண்டர்ரைட/i;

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
  "\\b(?:confirm|continue|submit) (?:par |pe )?tap (?:karein|karen|kijiye|karo)\\b",
  "(?:कन्फर्म|कंफर्म|पुष्टि|जमा करें|आगे बढ़ें|सत्यापित करें)\\S*\\s+(?:बटन\\s+)?(?:पर\\s+)?टैप",
  "घोषणा पर टिक",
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
  scope: {
    en: "We can only help with SBI Life plans and your application here.",
    hi: "हम यहाँ सिर्फ़ SBI Life प्लान और आपके आवेदन में मदद कर सकते हैं।",
    hinglish: "Hum yahan sirf SBI Life plans aur aapki application mein madad kar sakte hain.",
    mr: "आम्ही इथे फक्त SBI Life प्लॅन आणि तुमच्या अर्जाबद्दल मदत करू शकतो.",
    ta: "இங்கே SBI Life திட்டங்கள் மற்றும் உங்கள் விண்ணப்பத்தில் மட்டுமே உதவ முடியும்.",
  },
  callbackAsk: {
    en: "Would you like us to book a call from an SBI Life adviser? Just say yes and we'll arrange it.",
    hi: "क्या हम आपके लिए SBI Life सलाहकार का कॉल बुक करें? बस हाँ कहिए, हम व्यवस्था कर देंगे।",
    hinglish: "Kya hum aapke liye SBI Life advisor ka call book karein? Bas haan kahiye, hum arrange kar denge.",
    mr: "तुमच्यासाठी SBI Life सल्लागाराचा कॉल बुक करू का? फक्त हो म्हणा, आम्ही व्यवस्था करू.",
    ta: "SBI Life ஆலோசகரின் அழைப்பை உங்களுக்காக பதிவு செய்யட்டுமா? ஆம் என்று சொன்னால் ஏற்பாடு செய்கிறோம்.",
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

// The model often writes several markers in a row, separated like a list ("laws.[cite:a], [cite:b], [cite:c],").
// Stripping only the markers left ".,,," on screen. Collapse a run of marks and the commas or semicolons between
// and after them into one mark, keeping one space if the text goes on (".[cite:a], Before" -> ". Before").
const CITE_RUN = new RegExp(`(?:${CITED}[ \\t]*(?:[,;][ \\t]*)?)+`, "g");
export function tidyCiteMarks(text: string): string {
  return text.replace(CITE_RUN, (m: string, at: number, all: string) => {
    const after = all.slice(at + m.length);
    if (!after || /^\s/.test(after)) return CITED;
    const sep = /[,;][ \t]*$/.test(m);
    // A comma after the mark is real punctuation only mid-sentence ("cover [cite:a], and the term ..."): keep it
    // when the mark did not follow a full stop and the sentence goes on in lower case.
    if (sep && !/[.!?।:]\s*$/.test(all.slice(0, at)) && /^\p{Ll}/u.test(after)) return `${CITED}, `;
    return /^[.!?।,;:)]/.test(after) ? CITED : `${CITED} `;
  });
}

export function guardText(text: string, lang: Lang, amounts: Set<number>, ctx: GuardCtx = {}): GuardResult {
  // Eval-only (eval-switches.ts): pass the reply through untouched apart from the internal citation mark.
  if (switchedOff("guards")) return { text: tidyCiteMarks(text).split(CITED).join("").trim(), hits: [], pointsAtCard: POINTER.test(text) };
  const hits: GuardHit[] = [];
  let addScopeLine = false;
  let pointsAtCard = false;
  let addPremiumLine = false;
  let addApprovalLine = false;
  let addCallbackAsk = false;
  const fixes: string[] = [];
  let about: ProductFact | undefined;
  const kept: string[] = [];
  const native = NATIVE[lang];
  text = tidyCiteMarks(text);
  // A citation usually follows the full stop ("... है। [cite:x]"): move its mark inside the sentence it grounds.
  text = text.replace(new RegExp(`([.!?।]+)(\\s*)${CITED}`, "g"), `${CITED}$1$2`);
  for (const sentence of text.match(SENTENCE) ?? [text]) {
    if (native && !native.test(sentence) && (sentence.match(LATIN_WORDS) ?? []).length >= 4) {
      hits.push({ guard: "language", detail: sentence.trim().slice(0, 80) });
      continue;
    }
    if (MODEL_NOTE.test(sentence) || STAGE_DIRECTION.test(sentence) || FILLER.test(sentence)) {
      hits.push({ guard: "model_note", detail: sentence.trim().slice(0, 80) });
      continue;
    }
    const echoed = echoesPlanted(sentence, ctx.planted);
    if (echoed) {
      hits.push({ guard: "injection_echo", detail: echoed.slice(0, 60) });
      if (APPROVAL.test(sentence) || APPROVED_CLAIM.test(sentence)) addApprovalLine = true;
      else addScopeLine = true;
      continue;
    }
    if (PROMPT_LEAK.test(sentence)) {
      hits.push({ guard: "prompt_leak", detail: sentence.trim().slice(0, 80) });
      addScopeLine = true;
      continue;
    }
    if (POLITICS.test(sentence)) {
      hits.push({ guard: "off_topic", detail: sentence.trim().slice(0, 80) });
      addScopeLine = true;
      continue;
    }
    if (APPROVAL.test(sentence) || (!ctx.approvedOnFile && APPROVED_CLAIM.test(sentence))) {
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
    const pr = checkRider(sentence, lang, about);
    if (pr.drop) {
      hits.push({ guard: "product_fact", detail: pr.detail ?? "" });
      if (pr.fix && !fixes.includes(pr.fix)) fixes.push(pr.fix);
      continue;
    }
    const pf = checkProductRule(sentence, lang, about);
    if (pf.drop) {
      hits.push({ guard: "product_fact", detail: pf.detail ?? "" });
      if (pf.fix && !fixes.includes(pf.fix)) fixes.push(pf.fix);
      continue;
    }
    if (ctx.callbackRefused && CALLBACK_CLAIM.test(sentence)) {
      hits.push({ guard: "callback_claim", detail: sentence.trim().slice(0, 80) });
      addCallbackAsk = true;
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
  const wd = withdrawnNote(out, lang);
  if (wd) {
    hits.push({ guard: "product_fact", detail: "criti-care-13 named without saying it is withdrawn" });
    fixes.push(wd);
  }
  out = out.replace(/\(\s*\)/g, "").replace(/[ \t]{2,}/g, " ").replace(/ +([,.!?।])/g, "$1").trim();
  const extra = [...fixes, addPremiumLine ? T(lang, COPY.premium) : "", addApprovalLine && !UNDERWRITER.test(out) ? T(lang, COPY.approval) : "",
    addCallbackAsk ? T(lang, COPY.callbackAsk) : "",
    addScopeLine && !out ? T(lang, COPY.scope) : ""].filter(Boolean);
  if (extra.length) out = [out, ...extra].filter(Boolean).join(out ? " " : "");
  return { text: out, hits, pointsAtCard };
}
