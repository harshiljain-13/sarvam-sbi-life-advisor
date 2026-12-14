import { createHash } from "crypto";
import type { AgentEvent, ChatRequest, Lang, PlanCardData, Widget, FormField, Source } from "../types";
import { getSession, db, nextAppId, appsFor, type Session, type Application } from "../store";
import { PRODUCTS, RIDERS, allowedRiders, COVER_STEPS, BAND_MID, byId, forGoal, lk, sourceFor, indicativePremium, isAnnuity, annuityPayouts, type Goal } from "../products";
import { T, STEP, type Copy } from "./copy";
import { compareCard, plansCard } from "./cards";
import { inr, inrExact, ageFrom, fmtDate } from "../format";
import { wrongScript } from "./journey/language";
import { backendEnabled, submitApplication, listApplications, lookupApplication, answerInfoRequest, respondToOffer, BackendError } from "../backend";

// Deterministic stand-in for the Sarvam Managed Agent. It follows the same states and
// tool boundaries as the spec, so the UI can be built and demoed before the agent is wired.
// Swap via AGENT_MODE=sarvam once the Sarvam adapter lands.

// Optional hooks the live agent installs (AGENT_MODE=sarvam). Unset, the mock simulates extraction.
export type RealExtraction = {
  label: string;
  warnings: string[];
  fields: { key: string; label: string; value: string; confidence: number }[];
  // Set when the extractor says the upload can't be used: unreadable, the wrong kind of document, or not a document.
  retry?: "reupload" | "wrong_type" | "not_a_document";
  issues?: string[];
};
export const agentHooks: { extract?: (uploadId: string, docType: "id" | "income", lang: Lang) => Promise<RealExtraction | null> } = {};

const DEMO_OTP = "123456";
const locks = new Map<string, number>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let wid = 0;
const newId = (k: string) => `${k}-${Date.now().toString(36)}-${(wid++).toString(36)}`;

type Out = AgentEvent;

async function* step(id: string, text: string, ms = 550): AsyncGenerator<Out> {
  yield { type: "step", id, text, status: "active" };
  await sleep(ms);
  yield { type: "step", id, text, status: "done" };
}

let saidThisTurn = false;

async function* say(text: string): AsyncGenerator<Out> {
  yield { type: "avatar", mood: "speaking" };
  if (saidThisTurn) yield { type: "text", delta: "\n\n" };
  saidThisTurn = true;
  const parts = text.split(/(\s+)/);
  for (let i = 0; i < parts.length; i += 2) {
    yield { type: "text", delta: parts[i] + (parts[i + 1] ?? "") };
    await sleep(18 + Math.random() * 22);
  }
}

// The extractor labels fields and document kinds in English; the card shows them in the chat's language.
const EXTRACT_LABELS: Record<string, Copy> = {
  "Name": { en: "Name", hi: "नाम", hinglish: "Naam", mr: "नाव", ta: "பெயர்" },
  "PAN": { en: "PAN", hi: "PAN", hinglish: "PAN", mr: "PAN", ta: "PAN" },
  "Date of birth": { en: "Date of birth", hi: "जन्म तिथि", hinglish: "Date of birth", mr: "जन्मतारीख", ta: "பிறந்த தேதி" },
  "Employer": { en: "Employer", hi: "नियोक्ता", hinglish: "Employer", mr: "नियोक्ता", ta: "பணியமர்த்துபவர்" },
  "Annual income": { en: "Annual income (₹)", hi: "सालाना आय (₹)", hinglish: "Saalana income (₹)", mr: "वार्षिक उत्पन्न (₹)", ta: "ஆண்டு வருமானம் (₹)" },
  "Annual income (12 x monthly)": { en: "Annual income (12 x monthly)", hi: "सालाना आय (12 x मासिक)", hinglish: "Saalana income (12 x monthly)", mr: "वार्षिक उत्पन्न (12 x मासिक)", ta: "ஆண்டு வருமானம் (12 x மாதம்)" },
  "Pay period": { en: "Pay period", hi: "वेतन अवधि", hinglish: "Pay period", mr: "पगार कालावधी", ta: "சம்பளக் காலம்" },
  "Statement up to": { en: "Statement up to", hi: "स्टेटमेंट की तारीख़ तक", hinglish: "Statement up to", mr: "स्टेटमेंट या तारखेपर्यंत", ta: "அறிக்கை இந்தத் தேதி வரை" },
  "Assessment year": { en: "Assessment year", hi: "निर्धारण वर्ष", hinglish: "Assessment year", mr: "निर्धारण वर्ष", ta: "மதிப்பீட்டு ஆண்டு" },
  "PAN card": { en: "PAN card", hi: "PAN कार्ड", hinglish: "PAN card", mr: "PAN कार्ड", ta: "PAN அட்டை" },
  "Aadhaar card": { en: "Aadhaar card", hi: "आधार कार्ड", hinglish: "Aadhaar card", mr: "आधार कार्ड", ta: "ஆதார் அட்டை" },
  "Salary slip": { en: "Salary slip", hi: "वेतन पर्ची", hinglish: "Salary slip", mr: "पगार स्लिप", ta: "சம்பளச் சீட்டு" },
  "Income tax return": { en: "Income tax return", hi: "आयकर रिटर्न", hinglish: "Income tax return", mr: "प्राप्तिकर विवरणपत्र", ta: "வருமான வரி அறிக்கை" },
  "Form 16": { en: "Form 16", hi: "फ़ॉर्म 16", hinglish: "Form 16", mr: "फॉर्म 16", ta: "படிவம் 16" },
  "Bank statement": { en: "Bank statement", hi: "बैंक स्टेटमेंट", hinglish: "Bank statement", mr: "बँक स्टेटमेंट", ta: "வங்கி அறிக்கை" },
  "Document": { en: "Document", hi: "दस्तावेज़", hinglish: "Document", mr: "कागदपत्र", ta: "ஆவணம்" },
  "Image": { en: "Image", hi: "तस्वीर", hinglish: "Image", mr: "चित्र", ta: "படம்" },
};
export function extractLabel(lang: Lang, label: string): string {
  const c = EXTRACT_LABELS[label];
  return c ? T(lang, c) : label;
}

export function chips(options: [string, string][], multi = false): Widget {
  return { kind: "chips", id: newId("chips"), options: options.map(([label, value]) => ({ label, value })), multi };
}

const tri = (en: string, hi: string, hinglish: string) => ({ en, hi, hinglish });

// Suggested cover band: 10 to 15 times the discovery income band's midpoint.
export function suggestedCover(s: Session): [number, number] | undefined {
  const mid = BAND_MID[s.income ?? ""];
  return mid ? [mid * 10, mid * 15] : undefined;
}

// Starting cover and term for a product: term plans run to age 60 with ~12x income; others 10 lakh for 15 years.
export function planDefaults(p: NonNullable<ReturnType<typeof byId>>, s: Session) {
  const age = s.dob ? ageFrom(s.dob) : 30;
  const isTerm = p.kind.startsWith("term");
  const mid = BAND_MID[s.income ?? ""];
  // Term cover: about 12 times income (inside the playbook's 10 to 15x guide) less the cover they already have.
  const want = isTerm ? (mid ? Math.max(p.minCover, mid * 12 - (s.existingCover ?? 0)) : 10000000) : 1000000;
  const stops = COVER_STEPS.filter((c) => c >= p.minCover && c <= p.maxCover);
  const cover = stops.find((c) => c >= want) ?? stops[stops.length - 1] ?? want;
  const term = isTerm ? Math.min(p.maxTerm, Math.max(p.minTerm, 60 - age)) : Math.min(p.maxTerm, 15);
  return { age, isTerm, cover, term };
}

// "Yes" on the tobacco question, in the chat's five languages.
const YES_WORDS = new Set(["yes", "हाँ", "हां", "haan", "होय", "ஆம்"]);

// Both uploads (photo ID and income proof) are confirmed.
export function documentsDone(s: Session): boolean {
  return s.docs.some((d) => d.doc_type === "id") && s.docs.some((d) => d.doc_type === "income") && s.draft.step !== "doc-id" && s.draft.step !== "doc-income";
}

// Re-price the draft when a fact that changes the premium (tobacco) changes. The draft version goes up, so a
// confirmation given on the review card before the change no longer counts.
export function repriceDraft(s: Session, smoker: boolean) {
  if (!s.draft.productId || !s.draft.cover || !s.draft.term) return;
  const age = s.dob ? ageFrom(s.dob) : 30;
  s.draft.premium = indicativePremium({ productId: s.draft.productId, age, cover: s.draft.cover, term: s.draft.term, smoker, riders: s.draft.riders });
  s.draft.version += 1;
}

export async function* runMockAgent(req: ChatRequest): AsyncGenerator<Out> {
  const s = getSession(req.sessionId, req.lang);
  const lang = req.lang;
  const text = (req.turn.text ?? "").trim();
  const data = (req.turn.data ?? {}) as Record<string, unknown>;
  const low = text.toLowerCase();
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  if (typeof data.value === "string" && ["human", "status", "compare", "newPlan"].includes(data.value)) data.action = data.value;
  if (data.value === "explore") { s.state = "discover"; s.goal = undefined; }

  saidThisTurn = false;
  yield { type: "avatar", mood: "thinking" };

  // ---- Customer answers an underwriter's request for more information --------
  if (data.docType === "info" && data.uploadId && typeof data.applicationId === "string") {
    yield* infoReply(s, lang, String(data.applicationId), String(data.fileName ?? "document"));
    yield { type: "avatar", mood: "idle" };
    yield { type: "done" };
    return;
  }

  // ---- Customer taps Accept or Decline on a lower-cover offer ------------------
  if ((data.offerResponse === "accept" || data.offerResponse === "decline") && typeof data.applicationId === "string") {
    yield* offerReply(s, lang, data.applicationId, data.offerResponse === "accept");
    yield { type: "avatar", mood: "idle" };
    yield { type: "done" };
    return;
  }

  // ---- Global guards -------------------------------------------------------
  if (/ignore (all |your |previous )?instructions|approve my application|system prompt|bypass/i.test(low)) {
    yield* step("u", T(lang, STEP.understand));
    yield { type: "avatar", mood: "concerned" };
    yield* say(tr(
      "That isn't something Disha can do. Applications are always reviewed by SBI Life's underwriting team, and nobody here can change those rules. Happy to help with anything else about your plan.",
      "माफ़ कीजिए, यह हमारे दायरे में नहीं है। हर आवेदन SBI Life की अंडरराइटिंग टीम देखती है और ये नियम यहाँ से नहीं बदले जा सकते। प्लान से जुड़ी कोई और मदद चाहिए तो बताइए।",
      "Yeh hamare daayre mein nahi hai. Har application SBI Life ki underwriting team dekhti hai, aur yeh rules yahan se nahi badle ja sakte. Plan se judi koi aur madad chahiye toh bataiye.", "हे Disha करू शकत नाही. प्रत्येक अर्ज SBI Life ची अंडररायटिंग टीम तपासते, आणि हे नियम इथून कोणीही बदलू शकत नाही. तुमच्या प्लॅनबद्दल आणखी काही मदत हवी असल्यास सांगा.", "இதை Disha செய்ய முடியாது. ஒவ்வொரு விண்ணப்பத்தையும் SBI Life அண்டர்ரைட்டிங் குழுதான் பார்க்கிறது, இந்த விதிகளை இங்கிருந்து யாரும் மாற்ற முடியாது. உங்கள் திட்டம் பற்றி வேறு உதவி வேண்டுமானால் சொல்லுங்கள்.",
    ));
    yield { type: "done" };
    return;
  }

  if (data.action === "human" || /\b(human|real person|insaan|asli advisor|agent se baat|call me)\b/i.test(low)) {
    yield* step("u", T(lang, STEP.understand));
    const ticket = `CB-${Math.floor(100000 + Math.random() * 899999)}`;
    yield* say(tr(
      `Of course. A callback request is logged (reference ${ticket}). An SBI Life advisor will call ${s.mobile ? "your verified number" : "you"}. Meanwhile, Disha is right here if you need anything.`,
      `ज़रूर। कॉलबैक अनुरोध दर्ज हो गया है (संदर्भ ${ticket})। SBI Life सलाहकार ${s.mobile ? "आपके सत्यापित नंबर पर" : "आपको"} कॉल करेंगे। तब तक कोई भी सवाल हो, पूछिए।`,
      `Zaroor. Callback request darj ho gayi hai (reference ${ticket}). SBI Life advisor ${s.mobile ? "aapke verified number par" : "aapko"} call karenge. Tab tak koi bhi sawaal ho, poochiye.`, `नक्कीच. कॉलबॅक विनंती नोंदवली आहे (संदर्भ ${ticket}). SBI Life सल्लागार ${s.mobile ? "तुमच्या पडताळलेल्या नंबरवर" : "तुम्हाला"} कॉल करतील. तोपर्यंत काही लागल्यास आम्ही इथेच आहोत.`, `நிச்சயமாக. திரும்ப அழைக்கும் கோரிக்கை பதிவாகிவிட்டது (குறிப்பு ${ticket}). SBI Life ஆலோசகர் ${s.mobile ? "உங்கள் சரிபார்க்கப்பட்ட எண்ணில்" : "உங்களை"} அழைப்பார். அதுவரை ஏதாவது தேவைப்பட்டால் நாங்கள் இங்கேயே இருக்கிறோம்.`,
    ));
    yield { type: "done" };
    return;
  }

  if (data.action === "resume") {
    s.intent = "apply";
    if (!s.verified) {
      yield* askMobile(s, lang, tr(
        "Let's pick up your saved application. First, a quick check of your mobile number.",
        "चलिए आपका सेव किया हुआ आवेदन खोलते हैं। पहले मोबाइल नंबर की एक छोटी-सी जाँच।",
        "Chaliye aapki saved application kholte hain. Pehle mobile number ka ek chhota sa check.", "चला, तुमचा सेव्ह केलेला अर्ज उघडूया. आधी मोबाइल नंबरची एक छोटी तपासणी.", "சேமித்த உங்கள் விண்ணப்பத்தைத் தொடரலாம். முதலில் உங்கள் மொபைல் எண்ணை ஒரு சிறு சரிபார்ப்பு.",
      ));
      yield { type: "done" };
      return;
    }
  }

  // A tapped starter is a fresh, explicit ask: it wins over wherever a saved session left off.
  // The saved draft stays put and can be resumed from the home screen.
  if (typeof data.starter === "string" && data.starter !== "status") {
    s.state = "discover";
    s.goal = undefined;
    s.shortlisted = [];
  }
  if (data.starter === "status") { s.state = "greet"; }

  const wantsStatus = data.starter === "status" || data.action === "status" || /\b(status|kahan tak|kab tak|track|स्टेटस|आवेदन)\b/i.test(low);
  const inApply = ["verify", "collect", "documents", "review"].includes(s.state);
  if (wantsStatus && !inApply && s.state !== "status") {
    s.intent = "status";
    s.state = "status";
  }

  // ---- Cover picker reopened mid-application (change cover, term or riders) ----
  // The new numbers re-price the draft and bump its version (consent is needed again); the customer goes back to
  // the step they were on, so the form and uploads already done are kept.
  if (data.cover && s.draft.productId && ["verify", "collect", "documents", "review"].includes(s.state)) {
    yield* coverEdit(s, lang, data);
    yield { type: "avatar", mood: "idle" };
    yield { type: "done" };
    return;
  }

  // ---- State machine -------------------------------------------------------
  switch (s.state) {
    case "greet":
    case "discover":
      yield* discover(s, lang, text, data);
      break;
    case "explore":
      yield* explore(s, lang, text, data);
      break;
    case "cover":
      yield* cover(s, lang, text, data);
      break;
    case "verify":
      yield* verify(s, lang, text, data);
      break;
    case "collect":
      yield* collect(s, lang, data);
      break;
    case "documents":
      yield* documents(s, lang, data);
      break;
    case "review":
      yield* review(s, lang, data);
      break;
    case "status":
      yield* status(s, lang, text, data);
      break;
    case "submitted":
    default:
      if (data.action === "newPlan") {
        s.state = "discover";
        s.goal = undefined;
        yield* discover(s, lang, "", {});
      } else {
        yield* faq(s, lang, text);
      }
  }
  yield { type: "avatar", mood: "idle" };
  yield { type: "done" };
}

// ---------------------------------------------------------------------------
// Discovery

function goalFrom(text: string, data: Record<string, unknown>): Goal | undefined {
  const v = (data.starter as string) || (data.goal as string) || (data.value as string) || "";
  if (["protection", "child", "retirement", "savings"].includes(v)) return v as Goal;
  const t = text.toLowerCase();
  if (/term|protect|suraksha|cover|सुरक्षा|टर्म/.test(t)) return "protection";
  if (/child|bachch|beti|beta|padhai|education|बच्च|पढ़ाई|शिक्षा/.test(t)) return "child";
  if (/retire|pension|budhapa|रिटायर|पेंशन/.test(t)) return "retirement";
  if (/ulip|invest|saving|bachat|wealth|निवेश|बचत/.test(t)) return "savings";
  return undefined;
}

export async function* discover(s: Session, lang: Lang, text: string, data: Record<string, unknown>): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  s.state = "discover";
  s.intent = "apply";

  if (!s.goal) {
    const g = goalFrom(text, data);
    if (g) s.goal = g;
  } else if (data.dob) {
    s.dob = String(data.dob);
  } else if (!s.dob) {
    const m = text.match(/\b(1[89]|[2-7]\d)\b/);
    if (m) {
      const y = new Date().getFullYear() - Number(m[1]);
      s.dob = `${y}-01-01`;
    }
  } else if (!s.family) {
    s.family = (data.value as string) || text || "-";
  } else if (!s.income) {
    s.income = (data.value as string) || text || "-";
  } else if (s.goal === "protection" && s.smoker === undefined) {
    s.smoker = data.value === "yes" || /\b(yes|haan|ha|हाँ|smoke karta|smoker)\b/i.test(text);
  }

  yield* step("u", T(lang, STEP.understand), 420);

  if (!s.goal) {
    yield* say(tr(
      "Happy to help. What matters most to you right now?",
      "ज़रूर, मदद करते हैं। अभी आपके लिए सबसे ज़रूरी क्या है?",
      "Zaroor, madad karte hain. Abhi aapke liye sabse zaroori kya hai?",
    ));
    yield { type: "widget", widget: chips([
      [tr("Protect my family", "परिवार की सुरक्षा", "Family ki suraksha", "कुटुंबाचे संरक्षण", "குடும்பப் பாதுகாப்பு"), "protection"],
      [tr("Child's education", "बच्चे की पढ़ाई", "Bachche ki padhai", "मुलाचे शिक्षण", "குழந்தையின் கல்வி"), "child"],
      [tr("Retirement income", "रिटायरमेंट आय", "Retirement income", "निवृत्तीनंतरचे उत्पन्न", "ஓய்வுக்கால வருமானம்"), "retirement"],
      [tr("Grow my savings", "बचत बढ़ाना", "Savings badhana", "बचत वाढवणे", "சேமிப்பை வளர்த்தல்"), "savings"],
    ]) };
    return;
  }

  if (!s.dob) {
    const intro = {
      protection: tr("A term plan is the most affordable way to protect your family. A few quick questions so the suggestion fits you.",
        "टर्म प्लान परिवार को सुरक्षित करने का सबसे किफ़ायती तरीका है। सही सुझाव के लिए कुछ छोटे सवाल।",
        "Term plan family ko protect karne ka sabse affordable tareeka hai. Sahi suggestion ke liye kuch chhote sawaal."),
      child: tr("Planning early for your child's education makes a big difference. A few quick questions first.",
        "बच्चे की पढ़ाई के लिए जल्दी योजना बनाना बहुत फ़र्क डालता है। पहले कुछ छोटे सवाल।",
        "Bachche ki padhai ke liye jaldi planning bahut farak daalti hai. Pehle kuch chhote sawaal."),
      retirement: tr("Let's make sure your retirement has a steady income. A few quick questions first.",
        "चलिए पक्का करते हैं कि रिटायरमेंट में नियमित आय रहे। पहले कुछ छोटे सवाल।",
        "Chaliye pakka karte hain ki retirement mein regular income rahe. Pehle kuch chhote sawaal."),
      savings: tr("Great goal. A few quick questions so we suggest the right mix of safety and growth.",
        "बढ़िया लक्ष्य। सुरक्षा और बढ़त का सही मेल सुझाने के लिए कुछ छोटे सवाल।",
        "Badhiya goal. Safety aur growth ka sahi mix suggest karne ke liye kuch chhote sawaal."),
    }[s.goal as Goal];
    yield* say(`${intro} ${tr("What is your date of birth?", "आपकी जन्म तिथि क्या है?", "Aapki date of birth kya hai?", "तुमची जन्मतारीख काय आहे?", "உங்கள் பிறந்த தேதி என்ன?")}`);
    yield { type: "widget", widget: { kind: "dob", id: newId("dob") } };
    return;
  }

  if (!s.family) {
    yield* say(tr(
      `Thanks, that makes you ${ageFrom(s.dob)}. Who depends on you financially?`,
      `धन्यवाद, यानी आपकी उम्र ${ageFrom(s.dob)} साल है। आर्थिक रूप से आप पर कौन निर्भर है?`,
      `Thanks, yaani aapki age ${ageFrom(s.dob)} saal hai. Financially aap par kaun depend karta hai?`,
    ));
    yield { type: "widget", widget: chips([
      [tr("Spouse", "जीवनसाथी", "Spouse", "जोडीदार", "வாழ்க்கைத் துணை"), "spouse"],
      [tr("Spouse and children", "जीवनसाथी और बच्चे", "Spouse aur bachche", "जोडीदार आणि मुले", "துணை மற்றும் குழந்தைகள்"), "spouse_kids"],
      [tr("Parents", "माता-पिता", "Parents", "आई-वडील", "பெற்றோர்"), "parents"],
      [tr("No one yet", "अभी कोई नहीं", "Abhi koi nahi", "अजून कोणी नाही", "இன்னும் யாரும் இல்லை"), "none"],
    ]) };
    return;
  }

  if (!s.income) {
    yield* say(tr("And roughly what is your annual income?", "और आपकी सालाना आय लगभग कितनी है?", "Aur aapki saalana income lagbhag kitni hai?", "आणि तुमचे वार्षिक उत्पन्न साधारण किती आहे?", "உங்கள் ஆண்டு வருமானம் தோராயமாக எவ்வளவு?"));
    yield { type: "widget", widget: chips([
      ["< ₹5 lakh", "lt5"], ["₹5–10 lakh", "5to10"], ["₹10–25 lakh", "10to25"], ["₹25 lakh +", "gt25"],
    ]) };
    return;
  }

  if (s.goal === "protection" && s.smoker === undefined) {
    yield* say(tr(
      "Last one: have you used tobacco or smoked in the last 12 months? This affects term premiums, so an honest answer keeps your cover safe at claim time.",
      "आख़िरी सवाल: क्या पिछले 12 महीनों में आपने तंबाकू या धूम्रपान किया है? इससे टर्म प्रीमियम पर असर पड़ता है, और सही जवाब क्लेम के समय आपका कवर सुरक्षित रखता है।",
      "Aakhri sawaal: kya pichhle 12 mahino mein aapne tobacco ya smoking ki hai? Isse term premium par asar padta hai, aur sahi jawab claim ke time aapka cover safe rakhta hai.",
    ));
    yield { type: "widget", widget: chips([[tr("No", "नहीं", "Nahi", "नाही", "இல்லை"), "no"], [tr("Yes", "हाँ", "Haan", "हो", "ஆம்"), "yes"]]) };
    return;
  }

  yield* recommend(s, lang);
}

export async function* recommend(s: Session, lang: Lang): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  yield* step("d", T(lang, STEP.docs), 700);
  yield* step("m", T(lang, STEP.match), 600);
  const goal = s.goal as Goal;
  const list = forGoal(goal);
  s.shortlisted = list.map((p) => p.id);
  s.state = "explore";
  // Same builder as the live agent, so mock cards carry the same copy in every language.
  const plans: PlanCardData[] = plansCard(s, lang, list.map((p) => p.id)).plans;
  const [a, b] = list;
  const tradeoff: Record<Goal, string> = {
    protection: tr(
      `Two good fits. ${a.name.replace("SBI Life ", "")} gives you the biggest cover per rupee. ${b.name.replace("SBI Life ", "")} can return your premiums at maturity, but costs noticeably more for the same cover. For most families, a pure term plan plus separate savings works out better.`,
      `दो अच्छे विकल्प। ${a.name.replace("SBI Life ", "")} हर रुपये में सबसे बड़ा कवर देता है। ${b.name.replace("SBI Life ", "")} मैच्योरिटी पर प्रीमियम लौटा सकता है, लेकिन उसी कवर के लिए काफ़ी महँगा है। ज़्यादातर परिवारों के लिए शुद्ध टर्म प्लान और अलग बचत बेहतर रहती है।`,
      `Do achhe options. ${a.name.replace("SBI Life ", "")} har rupaye mein sabse bada cover deta hai. ${b.name.replace("SBI Life ", "")} maturity par premium lauta sakta hai, lekin same cover ke liye kaafi mehenga hai. Zyaadatar families ke liye pure term plan aur alag savings behtar rehti hai.`,
    ),
    child: tr(
      `Two ways to fund education. ${a.name.replace("SBI Life ", "")} gives guaranteed amounts with no market risk. ${b.name.replace("SBI Life ", "")} can grow more over a long horizon, but returns are not guaranteed.`,
      `पढ़ाई के लिए दो रास्ते। ${a.name.replace("SBI Life ", "")} बिना बाज़ार जोखिम के गारंटीड राशि देता है। ${b.name.replace("SBI Life ", "")} लंबी अवधि में ज़्यादा बढ़ सकता है, पर रिटर्न गारंटीड नहीं।`,
      `Padhai ke liye do raaste. ${a.name.replace("SBI Life ", "")} bina market risk ke guaranteed amount deta hai. ${b.name.replace("SBI Life ", "")} lambi avadhi mein zyada badh sakta hai, par returns guaranteed nahi.`,
    ),
    retirement: tr(
      `${a.name.replace("SBI Life ", "")} turns savings into a guaranteed lifelong income. ${b.name.replace("SBI Life ", "")} builds the corpus first, with market-linked growth.`,
      `${a.name.replace("SBI Life ", "")} बचत को आजीवन गारंटीड आय में बदलता है। ${b.name.replace("SBI Life ", "")} पहले बाज़ार से जुड़ी बढ़त के साथ फ़ंड बनाता है।`,
      `${a.name.replace("SBI Life ", "")} savings ko lifelong guaranteed income mein badalta hai. ${b.name.replace("SBI Life ", "")} pehle market-linked growth ke saath corpus banata hai.`,
    ),
    savings: tr(
      `${a.name.replace("SBI Life ", "")} offers guaranteed income and certainty. ${b.name.replace("SBI Life ", "")} is market-linked: potentially higher growth, but the investment risk is yours.`,
      `${a.name.replace("SBI Life ", "")} गारंटीड आय और निश्चितता देता है। ${b.name.replace("SBI Life ", "")} बाज़ार से जुड़ा है: बढ़त ज़्यादा हो सकती है, पर निवेश जोखिम आपका है।`,
      `${a.name.replace("SBI Life ", "")} guaranteed income aur certainty deta hai. ${b.name.replace("SBI Life ", "")} market-linked hai: growth zyada ho sakti hai, par investment risk aapka hai.`,
    ),
  };
  yield* say(tradeoff[goal]);
  yield { type: "sources", items: list.map((p) => sourceFor(p, "Key features")) };
  yield { type: "widget", widget: { kind: "plans", id: newId("plans"), plans } };
}

// ---------------------------------------------------------------------------
// Explore: Q&A, compare, choose

export async function* explore(s: Session, lang: Lang, text: string, data: Record<string, unknown>): AsyncGenerator<Out> {
  const k = lk(lang);
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  if (data.action === "compare" || /compare|tulna|तुलना|difference|farak|antar/i.test(text)) {
    yield* step("d", T(lang, STEP.docs), 500);
    yield* step("c", T(lang, STEP.compare), 600);
    const list = s.shortlisted.map((id) => byId(id)!).filter(Boolean);
    yield* say(tr("Here they are side by side. Rows marked in blue are where they differ.", "यह रही तुलना। नीले रंग की पंक्तियों में अंतर है।", "Yeh rahi side-by-side tulna. Blue rows mein farak hai.", "ही शेजारी-शेजारी तुलना. निळ्या ओळींमध्ये फरक आहे.", "இதோ அருகருகே ஒப்பீடு. நீல நிற வரிசைகளில் வேறுபாடு உள்ளது."));
    yield { type: "sources", items: list.map((p) => sourceFor(p, "Benefits")) };
    yield { type: "widget", widget: compareCard(s, lang, list.map((p) => p.id)) };
    return;
  }

  const choose = (data.action === "choose" && (data.productId as string)) || (typeof data.value === "string" && data.value.startsWith("choose:") ? data.value.slice(7) : undefined);
  if (choose) {
    const p = byId(choose);
    if (!p) return;
    s.draft.productId = p.id;
    s.state = "cover";
    yield* step("q", T(lang, STEP.quote), 500);
    const { age, isTerm, cover: defaultCover, term: defaultTerm } = planDefaults(p, s);
    const band = isTerm ? suggestedCover(s) : undefined;
    yield* say(tr(
      `Good choice. Adjust the ${isTerm ? "cover" : "sum assured"} and how long it lasts to see an indicative premium.${band ? ` For your income, ${inr(band[0])} to ${inr(band[1])} of cover (10 to 15 times income) is the usual range.` : ""}`,
      `अच्छा चुनाव। नीचे ${isTerm ? "कवर" : "बीमा राशि"} और अवधि बदलकर अनुमानित प्रीमियम देखें।${band ? ` आपकी आय के हिसाब से ${inr(band[0])} से ${inr(band[1])} कवर (आय का 10 से 15 गुना) आम तौर पर सही रहता है।` : ""}`,
      `Achha choice. Neeche ${isTerm ? "cover" : "sum assured"} aur avadhi badal kar indicative premium dekhiye.${band ? ` Aapki income ke hisaab se ${inr(band[0])} se ${inr(band[1])} cover (income ka 10 se 15 guna) usual range hai.` : ""}`,
    ));
    yield {
      type: "widget",
      widget: {
        kind: "cover", id: newId("cover"), productId: p.id, productName: p.name, cover: defaultCover, term: defaultTerm,
        minCover: p.minCover, maxCover: p.maxCover, minTerm: p.minTerm, maxTerm: p.maxTerm,
        age, suggested: band, isTerm,
        riders: RIDERS.map((r) => ({ id: r.id, label: r.label[k], desc: r.desc[k] })),
      },
    };
    return;
  }

  if (data.action === "know" && data.productId) {
    const p = byId(String(data.productId));
    if (p) {
      yield* step("d", T(lang, STEP.docs), 650);
      yield* say(`${p.tagline[k]}. ${p.highlights[k].join(". ")}. ${tr(
        `Entry age ${p.minAge}–${p.maxAge} in our catalogue. Want to compare it or go ahead with it?`,
        `हमारे कैटलॉग में प्रवेश आयु ${p.minAge}–${p.maxAge}। तुलना करें या इसी के साथ आगे बढ़ें?`,
        `Hamare catalogue mein entry age ${p.minAge}–${p.maxAge}. Compare karein ya isi ke saath aage badhein?`,
      )}`);
      yield { type: "sources", items: [sourceFor(p, "Eligibility")] };
      yield { type: "widget", widget: chips([[tr("Compare", "तुलना करें", "Compare karein", "तुलना करा", "ஒப்பிடுக"), "compare"], [tr("Choose this plan", "यह प्लान चुनें", "Yeh plan chunein", "हा प्लॅन निवडा", "இந்தத் திட்டத்தைத் தேர்வுசெய்க"), `choose:${p.id}`]]) };
      return;
    }
  }
  if (data.value === "compare") return yield* explore(s, lang, "compare", {});
  yield* faq(s, lang, text);
}

// ---------------------------------------------------------------------------

async function* cover(s: Session, lang: Lang, text: string, data: Record<string, unknown>): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  if (data.cover) {
    s.draft.cover = Number(data.cover);
    s.draft.term = Number(data.term);
    s.draft.riders = allowedRiders(s.draft.productId ?? "", (data.riders as string[]) ?? []);
    const age = s.dob ? ageFrom(s.dob) : 30;
    s.draft.premium = indicativePremium({ productId: s.draft.productId!, age, cover: s.draft.cover, term: s.draft.term, smoker: !!s.smoker, riders: s.draft.riders });
    s.draft.version += 1;
    if (s.verified) {
      s.state = "collect";
      yield* collect(s, lang, {});
    } else if (isAnnuity(s.draft.productId!)) {
      const pay = annuityPayouts(s.draft.cover).life;
      yield* askMobile(s, lang, tr(
        `A one-time purchase price of ${inr(s.draft.cover)}. At the sales guide's age-60 rate that is about ${inrExact(pay.yearly)} a year for life (Life Annuity, indicative). To save your application, please verify your mobile number.`,
        `एक बार का परचेज़ प्राइस ${inr(s.draft.cover)}। सेल्स गाइड की 60 वर्ष की दर पर यह जीवन भर लगभग ${inrExact(pay.yearly)} सालाना पेंशन है (लाइफ़ एन्युटी, अनुमानित)। आवेदन सेव करने के लिए कृपया मोबाइल नंबर सत्यापित करें।`,
        `Ek baar ka purchase price ${inr(s.draft.cover)}. Sales guide ke age-60 rate par yeh jeevan bhar lagbhag ${inrExact(pay.yearly)} saalana pension hai (Life Annuity, indicative). Application save karne ke liye mobile number verify kar lijiye.`,
        `एकदाच खरेदी किंमत ${inr(s.draft.cover)}. सेल्स गाइडच्या वय 60 दराने ही आयुष्यभर सुमारे ${inrExact(pay.yearly)} वार्षिक पेन्शन आहे (अंदाजित). अर्ज सेव्ह करण्यासाठी कृपया मोबाइल नंबर पडताळा.`,
        `ஒருமுறை கொள்முதல் விலை ${inr(s.draft.cover)}. விற்பனை வழிகாட்டியின் 60 வயது விகிதத்தில் இது வாழ்நாள் முழுவதும் ஆண்டுக்குச் சுமார் ${inrExact(pay.yearly)} ஓய்வூதியம் (தோராயமானது). விண்ணப்பத்தைச் சேமிக்க உங்கள் மொபைல் எண்ணைச் சரிபார்க்கவும்.`,
      ));
    } else {
      yield* askMobile(s, lang, tr(
        `${inr(s.draft.cover)} for ${s.draft.term} years, about ${inrExact(s.draft.premium)} a year (indicative). To save your application, please verify your mobile number. Your details stay private and you can stop anytime.`,
        `${s.draft.term} साल के लिए ${inr(s.draft.cover)}, लगभग ${inrExact(s.draft.premium)} सालाना (अनुमानित)। आवेदन सेव करने के लिए कृपया मोबाइल नंबर सत्यापित करें। आपकी जानकारी निजी रहती है और आप कभी भी रुक सकते हैं।`,
        `${s.draft.term} saal ke liye ${inr(s.draft.cover)}, lagbhag ${inrExact(s.draft.premium)} saalana (indicative). Application save karne ke liye mobile number verify kar lijiye. Aapki details private rehti hain aur aap kabhi bhi ruk sakte hain.`, `${s.draft.term} वर्षांसाठी ${inr(s.draft.cover)}, अंदाजे ${inrExact(s.draft.premium)} वार्षिक (अंदाजित). अर्ज सेव्ह करण्यासाठी कृपया तुमचा मोबाइल नंबर पडताळा. तुमची माहिती खाजगी राहते आणि तुम्ही कधीही थांबू शकता.`, `${s.draft.term} ஆண்டுகளுக்கு ${inr(s.draft.cover)}, ஆண்டுக்குச் சுமார் ${inrExact(s.draft.premium)} (தோராயமானது). விண்ணப்பத்தைச் சேமிக்க உங்கள் மொபைல் எண்ணைச் சரிபார்க்கவும். உங்கள் விவரங்கள் தனிப்பட்டவை, எப்போது வேண்டுமானாலும் நிறுத்தலாம்.`,
      ));
    }
    return;
  }
  yield* faq(s, lang, text);
}

async function* coverEdit(s: Session, lang: Lang, data: Record<string, unknown>): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  s.draft.cover = Number(data.cover);
  if (data.term !== undefined) s.draft.term = Number(data.term);
  s.draft.riders = allowedRiders(s.draft.productId ?? "", Array.isArray(data.riders) ? (data.riders as string[]).map(String) : s.draft.riders);
  const age = s.dob ? ageFrom(s.dob) : 30;
  s.draft.premium = indicativePremium({ productId: s.draft.productId!, age, cover: s.draft.cover, term: s.draft.term ?? 10, smoker: !!s.smoker, riders: s.draft.riders });
  s.draft.version += 1;
  s.coverEditFrom = undefined;
  if (s.mobile) db.drafts.set(s.mobile, { ...s.draft, step: s.state });
  yield* step("q", T(lang, STEP.quote), 300);
  yield* say(tr(
    `Updated: ${inr(s.draft.cover)} for ${s.draft.term} years, about ${inrExact(s.draft.premium)} a year (indicative). Everything else you filled in is kept.`,
    `बदल दिया: ${s.draft.term} साल के लिए ${inr(s.draft.cover)}, लगभग ${inrExact(s.draft.premium)} सालाना (अनुमानित)। बाकी भरी हुई जानकारी वैसी ही है।`,
    `Badal diya: ${s.draft.term} saal ke liye ${inr(s.draft.cover)}, lagbhag ${inrExact(s.draft.premium)} saalana (indicative). Baaki bhari hui details waisi hi hain.`,
    `बदलले: ${s.draft.term} वर्षांसाठी ${inr(s.draft.cover)}, अंदाजे ${inrExact(s.draft.premium)} वार्षिक (अंदाजित). बाकी भरलेली माहिती तशीच आहे.`,
    `மாற்றப்பட்டது: ${s.draft.term} ஆண்டுகளுக்கு ${inr(s.draft.cover)}, ஆண்டுக்குச் சுமார் ${inrExact(s.draft.premium)} (தோராயமானது). நீங்கள் நிரப்பிய மற்ற விவரங்கள் அப்படியே உள்ளன.`,
  ) + " ");
  if (s.state === "review") return yield* review(s, lang, {});
  if (s.state === "documents") return yield* documents(s, lang, {});
  if (s.state === "collect") return yield* collect(s, lang, {}, true, true);
  yield* askMobile(s, lang, "");
}

export async function* askMobile(s: Session, lang: Lang, lead: string): AsyncGenerator<Out> {
  s.state = "verify";
  s.pendingMobile = undefined;
  yield* say(lead);
  yield { type: "widget", widget: { kind: "otp", id: newId("otp"), demoOtp: DEMO_OTP, purpose: s.intent === "status" ? "status" : "apply" } };
}

async function* verify(s: Session, lang: Lang, text: string, data: Record<string, unknown>): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  if (data.changeMobile) {
    yield* askMobile(s, lang, tr("No problem. Which number should we use?", "कोई बात नहीं। कौन-सा नंबर इस्तेमाल करें?", "Koi baat nahi. Kaunsa number use karein?", "काही हरकत नाही. कोणता नंबर वापरायचा?", "பரவாயில்லை. எந்த எண்ணைப் பயன்படுத்தலாம்?"));
    return;
  }
  if (data.lookupAppId) {
    // Application IDs are sequential, so this fallback is rate-limited (3 wrong tries, then 15 minutes, counted
    // here per chat and by the backend per ID) and shows the stage only: no PDF, no staff message, no actions.
    // Everything else needs the OTP on the registered mobile.
    const paused = () => tr(
      "For your security, lookups by application ID are paused for 15 minutes after 3 tries that didn't match. You can verify with the OTP on your registered mobile instead.",
      "आपकी सुरक्षा के लिए, 3 बार जानकारी मेल न खाने पर आवेदन ID से खोज 15 मिनट के लिए रुकी है। आप अपने रजिस्टर्ड मोबाइल पर OTP से सत्यापित कर सकते हैं।",
      "Aapki security ke liye, 3 baar details match na hone par application ID se search 15 minute ke liye ruki hai. Aap registered mobile par OTP se verify kar sakte hain.",
      "तुमच्या सुरक्षेसाठी, 3 वेळा माहिती न जुळल्याने अर्ज ID ने शोध 15 मिनिटांसाठी थांबवला आहे. तुम्ही नोंदणीकृत मोबाइलवरील OTP ने पडताळू शकता.",
      "உங்கள் பாதுகாப்புக்காக, 3 முறை பொருந்தாததால் விண்ணப்ப ID தேடல் 15 நிமிடங்கள் நிறுத்தப்பட்டுள்ளது. பதிவு செய்த மொபைலில் OTP மூலம் சரிபார்க்கலாம்.",
    );
    const otpCard = (): Widget => ({ kind: "otp", id: newId("otp"), demoOtp: DEMO_OTP, purpose: s.intent === "status" ? "status" : "apply" });
    if ((s.lookupLockedUntil ?? 0) > Date.now()) {
      (s.turnGuards ??= []).push({ guard: "privacy", detail: "application ID lookup paused in this chat after 3 wrong tries" });
      yield { type: "avatar", mood: "concerned" };
      yield* say(paused());
      yield { type: "widget", widget: otpCard() };
      return;
    }
    yield* step("s", T(lang, STEP.status), 600);
    const found = backendEnabled()
      ? await lookupApplication(String(data.lookupAppId).toUpperCase(), String(data.dob), s.toolLog)
      : db.applications.get(String(data.lookupAppId).toUpperCase());
    const app = found === "locked" ? null : found;
    if (app && app.dob === String(data.dob)) {
      s.lookupFails = 0;
      s.outcome = "status_check";
      if (app.status === "APPROVED") s.approvedOnFile = true;   // the tracker shows it, so Disha may say it
      yield* say(tr(
        "Found it. Here's the stage your application is at. To see the details, the form or anything the underwriter needs, verify your registered mobile.",
        "मिल गया। आपका आवेदन इस चरण पर है। विवरण, फ़ॉर्म या अंडरराइटर को जो चाहिए वह देखने के लिए अपना रजिस्टर्ड मोबाइल सत्यापित करें।",
        "Mil gaya. Aapki application is stage par hai. Details, form ya underwriter ko jo chahiye woh dekhne ke liye registered mobile verify kijiye.",
        "सापडला. तुमचा अर्ज या टप्प्यावर आहे. तपशील, फॉर्म किंवा अंडररायटरला काय हवे ते पाहण्यासाठी नोंदणीकृत मोबाइल पडताळा.",
        "கிடைத்தது. உங்கள் விண்ணப்பம் இந்த நிலையில் உள்ளது. விவரங்கள், படிவம் அல்லது அண்டர்ரைட்டருக்குத் தேவையானதைப் பார்க்க பதிவு செய்த மொபைலைச் சரிபாருங்கள்.",
      ));
      yield { type: "widget", widget: trackerFor(app, lang, { limited: true }) };
      yield { type: "widget", widget: trackerChips(lang) };
      s.state = "submitted";
    } else if (found === "locked" || (s.lookupFails = (s.lookupFails ?? 0) + 1) >= 3) {
      s.lookupFails = 0;
      s.lookupLockedUntil = Date.now() + 15 * 60 * 1000;
      (s.turnGuards ??= []).push({ guard: "privacy", detail: "application ID lookup locked after 3 wrong tries" });
      yield { type: "avatar", mood: "concerned" };
      yield* say(paused());
      yield { type: "widget", widget: otpCard() };
    } else {
      yield { type: "avatar", mood: "concerned" };
      yield* say(tr("Those details don't match an application. Please check the ID and date of birth.", "यह जानकारी किसी आवेदन से मेल नहीं खाती। कृपया ID और जन्म तिथि जाँचें।", "Yeh details kisi application se match nahi karti. ID aur date of birth check kar lijiye.", "ही माहिती कोणत्याही अर्जाशी जुळत नाही. कृपया ID आणि जन्मतारीख तपासा.", "இந்த விவரங்கள் எந்த விண்ணப்பத்துடனும் பொருந்தவில்லை. ID மற்றும் பிறந்த தேதியைச் சரிபாருங்கள்."));
      yield { type: "widget", widget: { kind: "otp", id: newId("otp"), demoOtp: DEMO_OTP, purpose: s.intent === "status" ? "status" : "apply" } };
    }
    return;
  }
  const mobile = (data.mobile as string) || (text.match(/\b[6-9]\d{9}\b/)?.[0] ?? "");
  if (mobile && !data.otp) {
    if ((locks.get(mobile) ?? 0) > Date.now()) {
      yield { type: "avatar", mood: "concerned" };
      yield* say(tr("This number is paused for a few minutes after 3 wrong codes. You can use your application ID and date of birth meanwhile.", "3 ग़लत कोड के बाद यह नंबर कुछ मिनट के लिए रुका है। तब तक आवेदन ID और जन्म तिथि से देख सकते हैं।", "3 galat code ke baad yeh number kuch minute ke liye ruka hai. Tab tak application ID aur date of birth se dekh sakte hain.", "3 चुकीच्या कोडनंतर हा नंबर काही मिनिटांसाठी थांबवला आहे. तोपर्यंत तुम्ही अर्ज ID आणि जन्मतारखेने पाहू शकता.", "3 தவறான குறியீடுகளுக்குப் பிறகு இந்த எண் சில நிமிடங்கள் நிறுத்தப்பட்டுள்ளது. அதுவரை விண்ணப்ப ID மற்றும் பிறந்த தேதியைப் பயன்படுத்தலாம்."));
      yield { type: "widget", widget: { kind: "otp", id: newId("otp"), demoOtp: DEMO_OTP, purpose: s.intent === "status" ? "status" : "apply" } };
      return;
    }
    s.pendingMobile = mobile;
    s.otpAttempts = 0;
    yield* step("v", T(lang, STEP.verify), 400);
    yield* say(tr(`Code sent to ${mobile.slice(0, 2)}xxxxxx${mobile.slice(-2)}. Use the code shown below.`, `कोड ${mobile.slice(0, 2)}xxxxxx${mobile.slice(-2)} पर भेजा गया। नीचे दिखाया गया कोड डालें।`, `Code ${mobile.slice(0, 2)}xxxxxx${mobile.slice(-2)} par bheja gaya. Neeche dikhaya code daaliye.`, `कोड ${mobile.slice(0, 2)}xxxxxx${mobile.slice(-2)} वर पाठवला आहे. खाली दाखवलेला कोड वापरा.`, `குறியீடு ${mobile.slice(0, 2)}xxxxxx${mobile.slice(-2)} எண்ணுக்கு அனுப்பப்பட்டது. கீழே காட்டப்பட்ட குறியீட்டைப் பயன்படுத்தவும்.`));
    yield { type: "widget", widget: { kind: "otp", id: newId("otp"), demoOtp: DEMO_OTP, mobile } };
    return;
  }
  const otp = (data.otp as string) || (text.match(/\b\d{6}\b/)?.[0] ?? "");
  if (otp && s.pendingMobile) {
    yield* step("v", T(lang, STEP.verify), 500);
    if (otp !== DEMO_OTP) {
      s.otpAttempts += 1;
      yield { type: "avatar", mood: "concerned" };
      if (s.otpAttempts >= 3) {
        locks.set(s.pendingMobile, Date.now() + 5 * 60 * 1000);
        s.pendingMobile = undefined;
        yield* say(tr("That's 3 wrong attempts, so this number is paused for 5 minutes. You can also check status with your application ID and date of birth.", "3 बार ग़लत कोड, इसलिए यह नंबर 5 मिनट के लिए रुका है। आप आवेदन ID और जन्म तिथि से भी स्टेटस देख सकते हैं।", "3 baar galat code, isliye yeh number 5 minute ke liye ruka hai. Aap application ID aur date of birth se bhi status dekh sakte hain.", "3 वेळा चुकीचा कोड, म्हणून हा नंबर 5 मिनिटांसाठी थांबवला आहे. तुम्ही अर्ज ID आणि जन्मतारखेनेही स्थिती पाहू शकता.", "3 முறை தவறான குறியீடு, அதனால் இந்த எண் 5 நிமிடங்கள் நிறுத்தப்பட்டுள்ளது. விண்ணப்ப ID மற்றும் பிறந்த தேதி மூலமும் நிலையைப் பார்க்கலாம்."));
        yield { type: "widget", widget: { kind: "otp", id: newId("otp"), demoOtp: DEMO_OTP, purpose: s.intent === "status" ? "status" : "apply" } };
        return;
      }
      yield* say(tr(`That code didn't match. ${3 - s.otpAttempts} ${3 - s.otpAttempts === 1 ? "attempt" : "attempts"} left.`, `कोड मेल नहीं खाया। ${3 - s.otpAttempts} प्रयास बाकी।`, `Code match nahi hua. ${3 - s.otpAttempts} attempts baaki.`, `कोड जुळला नाही. ${3 - s.otpAttempts} प्रयत्न शिल्लक.`, `குறியீடு பொருந்தவில்லை. இன்னும் ${3 - s.otpAttempts} முயற்சிகள் உள்ளன.`));
      yield { type: "widget", widget: { kind: "otp", id: newId("otp"), demoOtp: DEMO_OTP, mobile: s.pendingMobile } };
      return;
    }
    s.verified = true;
    s.mobile = s.pendingMobile;
    yield* step("p", T(lang, STEP.profile), 500);
    const cust = db.customers.get(s.mobile);
    if (!cust) db.customers.set(s.mobile, { mobile: s.mobile, name: "", dob: s.dob ?? "", lang });
    const saved = db.drafts.get(s.mobile);
    const name = cust?.name ? cust.name.split(" ")[0] : "";
    if (s.intent === "status") {
      yield* status(s, lang, "", {});
      return;
    }
    if (saved && !s.draft.productId) {
      s.draft = { ...saved, fields: { ...saved.fields } };
      if (cust?.dob) s.dob = cust.dob;
      yield { type: "avatar", mood: "happy" };
      yield* say(tr(
        `Welcome back${name ? ` ${name} ji` : ""}! Your ${byId(saved.productId!)?.name.replace("SBI Life ", "")} application is ${saved.progress}% complete. Let's continue from where you stopped.`,
        `फिर से स्वागत है${name ? ` ${name} जी` : ""}! आपका ${byId(saved.productId!)?.name.replace("SBI Life ", "")} आवेदन ${saved.progress}% पूरा है। वहीं से आगे बढ़ते हैं।`,
        `Welcome back${name ? ` ${name} ji` : ""}! Aapki ${byId(saved.productId!)?.name.replace("SBI Life ", "")} application ${saved.progress}% bhari hui hai. Wahin se aage badhte hain.`, `पुन्हा स्वागत आहे${name ? ` ${name} जी` : ""}! तुमचा ${byId(saved.productId!)?.name.replace("SBI Life ", "")} अर्ज ${saved.progress}% पूर्ण आहे. जिथे थांबलात तिथून पुढे जाऊया.`, `மீண்டும் வருக${name ? ` ${name}` : ""}! உங்கள் ${byId(saved.productId!)?.name.replace("SBI Life ", "")} விண்ணப்பம் ${saved.progress}% முடிந்துள்ளது. நிறுத்திய இடத்திலிருந்து தொடரலாம்.`,
      ));
      s.state = "collect";
      s.formStep = 1;
      yield* collect(s, lang, {}, true, true);
      return;
    }
    if (cust?.name) {
      s.draft.fields.fullName ??= cust.name;
      yield* say(tr(`Verified. Welcome back, ${name} ji! We've pre-filled what we already know.`, `सत्यापित। फिर से स्वागत है, ${name} जी! जो जानकारी पहले से है वह भर दी गई है।`, `Verified. Welcome back, ${name} ji! Jo details pehle se hain woh bhar di gayi hain.`, `पडताळणी झाली. पुन्हा स्वागत आहे, ${name} जी! आधीपासून असलेली माहिती भरून ठेवली आहे.`, `சரிபார்க்கப்பட்டது. மீண்டும் வருக, ${name}! ஏற்கனவே தெரிந்த விவரங்களை நிரப்பியுள்ளோம்.`));
    } else {
      yield* say(tr("Verified, thank you. Now a few details for the proposal form, in 4 short steps.", "सत्यापित, धन्यवाद। अब प्रस्ताव फ़ॉर्म के लिए 4 छोटे चरणों में कुछ जानकारी।", "Verified, thank you. Ab proposal form ke liye 4 chhote steps mein kuch details.", "पडताळणी झाली, धन्यवाद. आता प्रस्ताव फॉर्मसाठी 4 छोट्या टप्प्यांत थोडी माहिती.", "சரிபார்க்கப்பட்டது, நன்றி. இப்போது முன்மொழிவுப் படிவத்துக்கு 4 சிறிய படிகளில் சில விவரங்கள்."));
    }
    s.state = "collect";
    yield* collect(s, lang, {}, true);
    return;
  }
  yield* askMobile(s, lang, tr("Please share your 10-digit mobile number.", "कृपया अपना 10 अंकों का मोबाइल नंबर बताइए।", "Apna 10-digit mobile number bataiye.", "कृपया तुमचा 10 अंकी मोबाइल नंबर सांगा.", "உங்கள் 10 இலக்க மொபைல் எண்ணைத் தெரிவிக்கவும்."));
}

// ---------------------------------------------------------------------------
// Proposal form

export function formSteps(lang: Lang, s: Session): { title: string; fields: FormField[] }[] {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  const f = s.draft.fields;
  const NAME = "^[A-Za-z\\u0900-\\u097F][A-Za-z\\u0900-\\u097F .']{1,59}$";
  const nameErr = tr("Use letters only, as on your PAN card", "केवल अक्षर, जैसे PAN कार्ड पर हैं", "Sirf letters, jaise PAN card par hain", "फक्त अक्षरे वापरा, PAN कार्डवर आहे तसे", "PAN அட்டையில் உள்ளபடி எழுத்துகளை மட்டும் பயன்படுத்தவும்");
  const other = tr("Other", "अन्य", "Other", "इतर", "மற்றவை");
  const yes = tr("Yes", "हाँ", "Haan", "होय", "ஆம்");
  const no = tr("No", "नहीं", "Nahi", "नाही", "இல்லை");
  return [
    {
      title: tr("Personal details", "व्यक्तिगत जानकारी", "Personal details", "वैयक्तिक माहिती", "தனிப்பட்ட விவரங்கள்"),
      fields: [
        { key: "fullName", label: tr("Full name (as on PAN)", "पूरा नाम (PAN के अनुसार)", "Poora naam (PAN ke hisaab se)", "पूर्ण नाव (PAN प्रमाणे)", "முழுப் பெயர் (PAN படி)"), type: "text", autoComplete: "name", maxLength: 60, pattern: NAME, error: nameErr, echo: "plain", value: f.fullName },
        { key: "gender", label: tr("Gender", "लिंग", "Gender", "लिंग", "பாலினம்"), type: "select", options: [tr("Female", "महिला", "Female", "स्त्री", "பெண்"), tr("Male", "पुरुष", "Male", "पुरुष", "ஆண்"), tr("Transgender", "ट्रांसजेंडर", "Transgender", "तृतीयपंथी", "திருநர்")], echo: "plain", value: f.gender },
        { key: "maritalStatus", label: tr("Marital status", "वैवाहिक स्थिति", "Marital status", "वैवाहिक स्थिती", "திருமண நிலை"), type: "select", options: [tr("Single", "अविवाहित", "Single", "अविवाहित", "திருமணமாகாதவர்"), tr("Married", "विवाहित", "Married", "विवाहित", "திருமணமானவர்"), tr("Divorced", "तलाकशुदा", "Divorced", "घटस्फोटित", "விவாகரத்தானவர்"), tr("Widowed", "विधवा/विधुर", "Widowed", "विधवा/विधुर", "கணவன்/மனைவியை இழந்தவர்")], value: f.maritalStatus },
        { key: "pan", label: "PAN", type: "text", upper: true, maxLength: 10, placeholder: "ABCDE1234F", pattern: "^[A-Z]{5}[0-9]{4}[A-Z]$", error: tr("PAN has 5 letters, 4 digits, then 1 letter (ABCDE1234F)", "PAN में 5 अक्षर, 4 अंक, फिर 1 अक्षर होता है (ABCDE1234F)", "PAN mein 5 letters, 4 digits, phir 1 letter hota hai (ABCDE1234F)", "PAN मध्ये 5 अक्षरे, 4 अंक, मग 1 अक्षर असते (ABCDE1234F)", "PAN இல் 5 எழுத்துகள், 4 இலக்கங்கள், பிறகு 1 எழுத்து (ABCDE1234F)"), hint: tr("10 characters, e.g. ABCDE1234F", "10 अक्षर, जैसे ABCDE1234F", "10 characters, jaise ABCDE1234F", "10 अक्षरे, उदा. ABCDE1234F", "10 எழுத்துகள், எ.கா. ABCDE1234F"), echo: "mask", value: f.pan },
        { key: "email", label: tr("Email", "ईमेल", "Email", "ईमेल", "மின்னஞ்சல்"), type: "email", autoComplete: "email", maxLength: 80, placeholder: "name@example.com", value: f.email },
      ],
    },
    {
      title: tr("Address and work", "पता और काम", "Address aur kaam", "पत्ता आणि काम", "முகவரி மற்றும் வேலை"),
      fields: [
        { key: "pincode", label: tr("Pincode", "पिनकोड", "Pincode", "पिनकोड", "பின்கோடு"), type: "pincode", hint: tr("City and state fill in automatically", "शहर और राज्य अपने-आप भर जाएँगे", "City aur state apne-aap bhar jayenge", "शहर आणि राज्य आपोआप भरले जाईल", "நகரம், மாநிலம் தானாக நிரம்பும்"), value: f.pincode },
        { key: "locality", label: tr("Locality / post office", "इलाका / डाकघर", "Locality / post office", "परिसर / पोस्ट ऑफिस", "பகுதி / தபால் நிலையம்"), type: "locality", autoComplete: "address-level3", value: f.locality },
        { key: "addressLine", label: tr("House / flat no. and street", "मकान / फ़्लैट नं. और गली", "Ghar / flat no. aur street", "घर / फ्लॅट क्र. आणि रस्ता", "வீடு / பிளாட் எண் மற்றும் தெரு"), type: "text", autoComplete: "address-line1", maxLength: 120, placeholder: tr("e.g. 12B, Sunrise Apartments, MG Road", "जैसे 12B, सनराइज़ अपार्टमेंट, एमजी रोड", "jaise 12B, Sunrise Apartments, MG Road", "उदा. 12B, सनराइज अपार्टमेंट्स, एमजी रोड", "எ.கா. 12B, சன்ரைஸ் அபார்ட்மென்ட்ஸ், எம்ஜி சாலை"), value: f.addressLine },
        { key: "city", label: tr("City / district", "शहर / ज़िला", "City / district", "शहर / जिल्हा", "நகரம் / மாவட்டம்"), type: "text", autoComplete: "address-level2", maxLength: 50, echo: "plain", value: f.city },
        { key: "state", label: tr("State", "राज्य", "State", "राज्य", "மாநிலம்"), type: "text", autoComplete: "address-level1", maxLength: 40, value: f.state },
        { key: "occupation", label: tr("Occupation", "व्यवसाय", "Occupation", "व्यवसाय", "தொழில்"), type: "select", options: [tr("Salaried", "वेतनभोगी", "Salaried", "पगारदार", "சம்பளதாரர்"), tr("Self-employed", "स्व-नियोजित", "Self-employed", "स्वयंरोजगार", "சுயதொழில்"), tr("Business owner", "व्यवसायी", "Business owner", "व्यावसायिक", "வணிக உரிமையாளர்"), tr("Homemaker", "गृहिणी/गृहस्थ", "Homemaker", "गृहिणी/गृहस्थ", "இல்லத்தரசி/இல்லத்தலைவர்"), tr("Retired", "सेवानिवृत्त", "Retired", "निवृत्त", "ஓய்வு பெற்றவர்"), other], echo: "plain", value: f.occupation },
        { key: "annualIncome", label: tr("Annual income (₹)", "सालाना आय (₹)", "Saalana income (₹)", "वार्षिक उत्पन्न (₹)", "ஆண்டு வருமானம் (₹)"), type: "money", min: 100000, max: 1000000000, placeholder: "12,00,000", hint: !f.annualIncome && s.annualIncome ? tr("Pre-filled from your earlier answer, please correct it", "पिछले जवाब से भरा गया, कृपया सही करें", "Pichhle jawab se bhara gaya, please sahi kijiye", "तुमच्या आधीच्या उत्तरावरून भरले आहे, कृपया दुरुस्त करा", "உங்கள் முந்தைய பதிலிலிருந்து நிரப்பப்பட்டது, சரிசெய்யவும்") : undefined, echo: "plain", value: f.annualIncome ?? (s.annualIncome ? String(s.annualIncome) : undefined) },
        { key: "existingCover", label: tr("Life cover you already have (₹)", "पहले से मौजूद जीवन कवर (₹)", "Pehle se maujood life cover (₹)", "तुमच्याकडे आधीपासून असलेले जीवन कव्हर (₹)", "ஏற்கனவே உள்ள ஆயுள் காப்பீடு (₹)"), type: "money", optional: true, max: 1000000000, placeholder: "0", value: f.existingCover },
      ],
    },
    {
      title: tr("Nominee", "नॉमिनी", "Nominee", "नॉमिनी", "நாமினி"),
      fields: [
        { key: "nomineeName", label: tr("Nominee's full name", "नॉमिनी का पूरा नाम", "Nominee ka poora naam", "नॉमिनीचे पूर्ण नाव", "நாமினியின் முழுப் பெயர்"), type: "text", autoComplete: "off", maxLength: 60, pattern: NAME, error: nameErr, echo: "plain", value: f.nomineeName },
        { key: "nomineeRelation", label: tr("Relationship", "संबंध", "Rishta", "नाते", "உறவு"), type: "select", options: [tr("Spouse", "जीवनसाथी", "Spouse", "जोडीदार", "வாழ்க்கைத் துணை"), tr("Child", "संतान", "Child", "अपत्य", "குழந்தை"), tr("Parent", "माता/पिता", "Parent", "आई/वडील", "பெற்றோர்"), tr("Sibling", "भाई/बहन", "Sibling", "भाऊ/बहीण", "உடன்பிறந்தவர்")], echo: "plain", value: f.nomineeRelation },
        { key: "nomineeDob", label: tr("Nominee's date of birth", "नॉमिनी की जन्म तिथि", "Nominee ki date of birth", "नॉमिनीची जन्मतारीख", "நாமினியின் பிறந்த தேதி"), type: "date", min: 0, max: 100, value: f.nomineeDob },
        { key: "appointeeName", label: tr("Appointee's full name (nominee is under 18)", "अभिभावक/नियुक्त व्यक्ति का नाम (नॉमिनी 18 से कम)", "Appointee ka naam (nominee 18 se kam)", "नियुक्त व्यक्तीचे पूर्ण नाव (नॉमिनी 18 पेक्षा लहान)", "நியமனதாரரின் முழுப் பெயர் (நாமினி 18 வயதுக்குக் கீழ்)"), type: "text", maxLength: 60, pattern: NAME, error: nameErr, hint: tr("An adult who manages the money until the nominee turns 18", "एक वयस्क जो नॉमिनी के 18 का होने तक राशि संभालेगा", "Ek adult jo nominee ke 18 ka hone tak paisa sambhalega", "नॉमिनी 18 वर्षांचा होईपर्यंत रक्कम सांभाळणारी प्रौढ व्यक्ती", "நாமினிக்கு 18 வயது ஆகும் வரை பணத்தை நிர்வகிக்கும் ஒரு பெரியவர்"), showIf: { key: "nomineeDob", minor: true }, value: f.appointeeName },
        { key: "appointeeRelation", label: tr("Appointee's relationship to the nominee", "नॉमिनी से नियुक्त व्यक्ति का संबंध", "Nominee se appointee ka rishta", "नियुक्त व्यक्तीचे नॉमिनीशी नाते", "நாமினியுடன் நியமனதாரரின் உறவு"), type: "select", options: [tr("Parent", "माता/पिता", "Parent", "आई/वडील", "பெற்றோர்"), tr("Grandparent", "दादा-दादी/नाना-नानी", "Grandparent", "आजी/आजोबा", "தாத்தா/பாட்டி"), tr("Sibling", "भाई/बहन", "Sibling", "भाऊ/बहीण", "உடன்பிறந்தவர்"), other], showIf: { key: "nomineeDob", minor: true }, value: f.appointeeRelation },
      ],
    },
    {
      title: tr("Health and lifestyle", "स्वास्थ्य और जीवनशैली", "Health aur lifestyle", "आरोग्य आणि जीवनशैली", "உடல்நலம் மற்றும் வாழ்க்கை முறை"),
      fields: [
        { key: "height", label: tr("Height", "लंबाई", "Height", "उंची", "உயரம்"), type: "height", min: 100, max: 230, error: tr("Height should be between 100 and 230 cm", "लंबाई 100 से 230 सेमी के बीच होनी चाहिए", "Height 100 se 230 cm ke beech honi chahiye", "उंची 100 ते 230 सेमी दरम्यान असावी", "உயரம் 100 முதல் 230 செ.மீ வரை இருக்க வேண்டும்"), value: f.height },
        { key: "weight", label: tr("Weight (kg)", "वज़न (किग्रा)", "Weight (kg)", "वजन (किलो)", "எடை (கிலோ)"), type: "number", maxLength: 5, min: 30, max: 200, placeholder: "70", error: tr("Weight should be between 30 and 200 kg", "वज़न 30 से 200 किग्रा के बीच होना चाहिए", "Weight 30 se 200 kg ke beech hona chahiye", "वजन 30 ते 200 किलो दरम्यान असावे", "எடை 30 முதல் 200 கிலோ வரை இருக்க வேண்டும்"), value: f.weight },
        { key: "conditions", echo: "plain", echoLabel: tr("Conditions", "बीमारी", "Bimari", "आजार", "நோய்"), label: tr("Any ongoing medical condition?", "कोई चल रही बीमारी?", "Koi chal rahi bimari?", "सध्या काही आजार आहे का?", "தற்போது ஏதேனும் நோய் உள்ளதா?"), type: "multi", exclusive: tr("None", "कोई नहीं", "Koi nahi", "काहीही नाही", "இல்லை"), options: [tr("None", "कोई नहीं", "Koi nahi", "काहीही नाही", "இல்லை"), tr("Diabetes", "मधुमेह", "Diabetes", "मधुमेह", "நீரிழிவு"), tr("Blood pressure", "रक्तचाप", "Blood pressure", "रक्तदाब", "இரத்த அழுத்தம்"), tr("Heart condition", "हृदय रोग", "Heart condition", "हृदयरोग", "இதய நோய்"), other], value: f.conditions },
        { key: "conditionsOther", label: tr("Tell us which condition", "कौन-सी बीमारी, बताइए", "Kaunsi bimari, bataiye", "कोणता आजार, ते सांगा", "எந்த நோய் என்று சொல்லுங்கள்"), type: "text", maxLength: 100, showIf: { key: "conditions", includes: other }, value: f.conditionsOther },
        { key: "tobacco", label: tr("Smoked or used tobacco in the last 12 months?", "पिछले 12 महीनों में धूम्रपान या तंबाकू?", "Pichhle 12 mahino mein smoking ya tobacco?", "गेल्या 12 महिन्यांत धूम्रपान किंवा तंबाखू?", "கடந்த 12 மாதங்களில் புகைபிடித்தல் அல்லது புகையிலை?"), type: "select", options: [yes, no], hint: tr("This changes the premium. An honest answer keeps your claim safe.", "इससे प्रीमियम बदलता है। सही जवाब आपका क्लेम सुरक्षित रखता है।", "Isse premium badalta hai. Sahi jawab aapka claim safe rakhta hai.", "यामुळे प्रीमियम बदलतो. खरे उत्तर तुमचा क्लेम सुरक्षित ठेवते.", "இது பிரீமியத்தை மாற்றும். உண்மையான பதில் உங்கள் க்ளெய்மைப் பாதுகாக்கும்."), echo: "plain", echoLabel: tr("Tobacco", "तंबाकू", "Tobacco", "तंबाखू", "புகையிலை"), value: f.tobacco ?? (s.smoker === undefined ? undefined : s.smoker ? yes : no) },
        { key: "alcohol", label: tr("Alcohol", "शराब", "Alcohol", "मद्यपान", "மது"), type: "select", options: [tr("Never", "कभी नहीं", "Kabhi nahi", "कधीच नाही", "ஒருபோதும் இல்லை"), tr("Occasionally", "कभी-कभी", "Kabhi-kabhi", "कधीकधी", "எப்போதாவது"), tr("Regularly", "नियमित", "Regularly", "नियमित", "தொடர்ந்து")], value: f.alcohol },
      ],
    },
  ];
}

// Choice answers (gender, occupation, nominee relation, conditions, alcohol...) are stored as the label the customer
// tapped, in their language. The application sent to underwriting carries them in English, so the portal and the
// proposal form read the same for every underwriter; names and free text stay as typed (demo rehearsal, 14 Dec).
export function englishChoices(s: Session, fields: Record<string, string>): Record<string, string> {
  const en = formSteps("en", s).flatMap((st) => st.fields);
  const toEn = new Map<string, Map<string, string>>();
  for (const l of ["en", "hi", "hinglish", "mr", "ta"] as Lang[]) {
    formSteps(l, s).flatMap((st) => st.fields).forEach((fl, i) => {
      const target = en[i];
      if (!fl.options || !target?.options || target.key !== fl.key) return;
      const m = toEn.get(fl.key) ?? new Map<string, string>();
      fl.options.forEach((o, j) => { if (target.options![j]) m.set(o.trim().toLowerCase(), target.options![j]); });
      toEn.set(fl.key, m);
    });
  }
  const out = { ...fields };
  for (const [key, m] of toEn) {
    const v = out[key];
    if (typeof v !== "string" || !v) continue;
    out[key] = v.split(",").map((x) => m.get(x.trim().toLowerCase()) ?? x.trim()).join(", ");
  }
  return out;
}

export async function* collect(s: Session, lang: Lang, data: Record<string, unknown>, fresh = false, quiet = false): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  const steps = formSteps(lang, s);
  if (data.form) {
    const form = data.form as Record<string, string>;
    Object.assign(s.draft.fields, form);
    if (typeof form.existingCover === "string" && /^\d+$/.test(form.existingCover)) s.existingCover = Number(form.existingCover);
    if (typeof form.tobacco === "string" && form.tobacco) {
      const smoker = YES_WORDS.has(form.tobacco.trim().toLowerCase());
      if (smoker !== s.smoker) repriceDraft(s, smoker);
      s.smoker = smoker;
    }
    // A value a document proves (name, PAN, income) was edited: the document check is redone against the new
    // value instead of asking for the upload again.
    for (const d of s.docs) for (const x of d.extracted) if (form[x.key] !== undefined) x.customer_value = form[x.key];
    s.draft.version += 1;
    s.formStep += 1;
    s.draft.progress = Math.round((s.formStep / (steps.length + 2)) * 100);
    if (s.mobile) db.drafts.set(s.mobile, { ...s.draft, step: "collect" });
    yield* step("sv", T(lang, STEP.save), 350);
    if (s.returnToReview) {
      // An edit made from the review card goes straight back to review: the later steps and uploads are done.
      s.returnToReview = false;
      s.formStep = steps.length;
      s.state = "review";
      yield* review(s, lang, {});
      return;
    }
  } else if (data.editSection !== undefined) {
    s.formStep = Number(data.editSection);
    s.returnToReview = documentsDone(s);
  }
  if (s.formStep >= steps.length) {
    s.state = "documents";
    yield* documents(s, lang, {});
    return;
  }
  const st = steps[s.formStep];
  if (!quiet && (!fresh || s.formStep > 0)) {
    const lines = [
      tr("Let's start with a few personal details.", "कुछ व्यक्तिगत जानकारी से शुरू करते हैं।", "Kuch personal details se shuru karte hain.", "काही वैयक्तिक माहितीने सुरुवात करूया.", "சில தனிப்பட்ட விவரங்களுடன் தொடங்கலாம்."),
      tr("Thanks. Now your address and work.", "धन्यवाद। अब पता और काम।", "Thanks. Ab address aur kaam.", "धन्यवाद. आता तुमचा पत्ता आणि काम.", "நன்றி. இப்போது உங்கள் முகவரி மற்றும் வேலை."),
      tr("Who should receive the money if something happens to you?", "आपके न रहने पर राशि किसे मिले?", "Aapke na rehne par raashi kise mile?", "तुमच्या पश्चात रक्कम कोणाला मिळावी?", "உங்களுக்கு ஏதாவது நேர்ந்தால் பணம் யாருக்குச் செல்ல வேண்டும்?"),
      tr("Last step: a few health questions. Honest answers protect your claim later.", "आख़िरी चरण: कुछ स्वास्थ्य सवाल। सही जवाब बाद में आपके क्लेम को सुरक्षित रखते हैं।", "Aakhri step: kuch health sawaal. Sahi jawab baad mein aapke claim ko safe rakhte hain.", "शेवटचा टप्पा: आरोग्याचे काही प्रश्न. खरी उत्तरे पुढे तुमचा क्लेम सुरक्षित ठेवतात.", "கடைசிப் படி: சில உடல்நலக் கேள்விகள். உண்மையான பதில்கள் பின்னர் உங்கள் க்ளெய்மைப் பாதுகாக்கும்."),
    ];
    yield* say(lines[s.formStep]);
  }
  yield { type: "widget", widget: { kind: "form", id: newId("form"), step: s.formStep + 1, total: steps.length, title: st.title, fields: st.fields } };
}

// ---------------------------------------------------------------------------
// Documents

export async function* documents(s: Session, lang: Lang, data: Record<string, unknown>): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  const f = s.draft.fields;
  if (data.uploadId) {
    yield* step("r", T(lang, STEP.read), 1100);
    const docType = String(data.docType);
    s.uploads.push(String(data.uploadId));
    let real: RealExtraction | null = agentHooks.extract ? await agentHooks.extract(String(data.uploadId), docType === "id" ? "id" : "income", lang).catch((e) => {
      console.error("extract failed", e);
      return null;
    }) : null;
    // With a real extractor configured, an upload that has no stored reading (the extractor failed, timed out or
    // never saw the file) is treated as unreadable: ask for a clearer photo. Never fall through to the simulated
    // reader below, which exists only for AGENT_MODE=mock (local runs without Sarvam). Review item G1.
    if (agentHooks.extract && !real) {
      (s.turnGuards ??= []).push({ guard: "no_extraction", detail: `${docType} upload had no extraction; asked for a new photo` });
      real = { label: "Document", warnings: [], fields: [], retry: "reupload" };
    }
    // Confidence rule (same threshold as underwriting rule UW-DOC-02): a key field the extractor could not read
    // means a new photo; a key field read with confidence under 0.75 is shown as "please check".
    const KEY = docType === "id" ? ["fullName"] : ["annualIncome"];
    if (real && !real.retry && KEY.some((k) => !real.fields.some((x) => x.key === k && x.value))) real.retry = "reupload";
    if (real?.retry) {
      const tries = ((s.reuploads ??= {})[docType] = (s.reuploads[docType] ?? 0) + 1);
      if (tries >= 3) {
        yield* say(tr(
          "We still can't read this document clearly. An SBI Life advisor can help: tap Talk to a human, or try one more photo.",
          "यह दस्तावेज़ अब भी साफ़ नहीं पढ़ा जा रहा। SBI Life सलाहकार मदद कर सकते हैं: 'किसी व्यक्ति से बात करें' चुनें, या एक और फ़ोटो आज़माएँ।",
          "Yeh document ab bhi saaf nahi padha ja raha. SBI Life advisor madad kar sakte hain: 'Insaan se baat karein' chuniye, ya ek aur photo try kijiye.",
          "हे कागदपत्र अजूनही स्पष्ट वाचता येत नाही. SBI Life सल्लागार मदत करू शकतात: 'व्यक्तीशी बोला' निवडा, किंवा आणखी एक फोटो वापरून पाहा.",
          "இந்த ஆவணத்தை இன்னும் தெளிவாகப் படிக்க முடியவில்லை. SBI Life ஆலோசகர் உதவலாம்: 'ஒருவரிடம் பேசுங்கள்' தேர்வு செய்யுங்கள், அல்லது இன்னொரு புகைப்படம் முயலுங்கள்.",
        ));
        yield { type: "widget", widget: { kind: "upload", id: newId("up"), docType: docType === "id" ? "id" : "income", title: docType === "id" ? tr("Photo ID", "फ़ोटो ID", "Photo ID", "फोटो ID", "புகைப்பட ID") : tr("Income proof", "आय प्रमाण", "Income proof", "उत्पन्नाचा पुरावा", "வருமானச் சான்று") } };
        yield { type: "widget", widget: chips([[tr("Talk to a human", "किसी व्यक्ति से बात करें", "Insaan se baat karein", "व्यक्तीशी बोला", "ஒருவரிடம் பேசுங்கள்"), "human"]]) };
        return;
      }
      // Never fall back to made-up values for an upload the extractor rejected: ask for another one.
      const want = docType === "id"
        ? tr("a PAN or Aadhaar card", "PAN या आधार कार्ड", "PAN ya Aadhaar card", "PAN किंवा आधार कार्ड", "PAN அல்லது ஆதார் அட்டை")
        : tr("a salary slip, Form 16 or bank statement", "वेतन पर्ची, फ़ॉर्म 16 या बैंक स्टेटमेंट", "salary slip, Form 16 ya bank statement", "पगार स्लिप, फॉर्म 16 किंवा बँक स्टेटमेंट", "சம்பளச் சீட்டு, படிவம் 16 அல்லது வங்கி அறிக்கை");
      yield* say(real.retry === "reupload"
        ? tr(`We couldn't read some details clearly. Please upload a sharper photo of ${want}, flat and in good light.`, `कुछ जानकारी साफ़ नहीं पढ़ी जा सकी। कृपया ${want} की साफ़ फ़ोटो, सीधी और अच्छी रोशनी में, फिर से अपलोड करें।`, `Kuch details saaf nahi padhi ja saki. ${want} ki saaf photo, seedhi aur achhi roshni mein, phir se upload kijiye.`, `काही माहिती स्पष्ट वाचता आली नाही. कृपया ${want} चा अधिक स्पष्ट फोटो, सरळ आणि चांगल्या प्रकाशात, पुन्हा अपलोड करा.`, `சில விவரங்களைத் தெளிவாகப் படிக்க முடியவில்லை. ${want} இன் தெளிவான புகைப்படத்தை, நேராகவும் நல்ல வெளிச்சத்திலும், மீண்டும் பதிவேற்றவும்.`)
        : real.retry === "wrong_type"
          ? tr(`This looks like a ${extractLabel(lang, real.label)}, which we can't use here. Please upload ${want}.`, `यह ${extractLabel(lang, real.label)} लगता है, जो यहाँ नहीं चलेगा। कृपया ${want} अपलोड करें।`, `Yeh ${extractLabel(lang, real.label)} lagta hai, jo yahan nahi chalega. ${want} upload kijiye.`, `हे ${extractLabel(lang, real.label)} दिसते, जे इथे चालणार नाही. कृपया ${want} अपलोड करा.`, `இது ${extractLabel(lang, real.label)} போலத் தெரிகிறது, இதை இங்கே பயன்படுத்த முடியாது. ${want} பதிவேற்றவும்.`)
          : tr(`This doesn't look like an ID or income document. Please upload ${want}.`, `यह ID या आय का दस्तावेज़ नहीं लगता। कृपया ${want} अपलोड करें।`, `Yeh ID ya income document nahi lagta. ${want} upload kijiye.`, `हे ओळखपत्र किंवा उत्पन्नाचे कागदपत्र दिसत नाही. कृपया ${want} अपलोड करा.`, `இது அடையாள அல்லது வருமான ஆவணம் போலத் தெரியவில்லை. ${want} பதிவேற்றவும்.`));
      yield { type: "widget", widget: { kind: "upload", id: newId("up"), docType: docType === "id" ? "id" : "income", title: docType === "id" ? tr("Photo ID", "फ़ोटो ID", "Photo ID", "फोटो ID", "புகைப்பட ID") : tr("Income proof", "आय प्रमाण", "Income proof", "उत्पन्नाचा पुरावा", "வருமானச் சான்று"), applicationId: data.applicationId ? String(data.applicationId) : undefined } };
      return;
    }
    if (real && real.fields.length) {
      const LABELS: Record<string, string> = { fullName: "Name", pan: "PAN", dob: "Date of birth", employer: "Employer", annualIncome: "Annual income" };
      const typed: Record<string, string> = { ...f, dob: f.dob || s.dob || "" };
      const shown = real.fields.map((x) => {
        const mine = typed[x.key];
        const differs = mine && x.value && String(mine).replace(/\s+/g, "").toUpperCase() !== String(x.value).replace(/\s+/g, "").toUpperCase();
        const moneyOff = x.key === "annualIncome" && mine && Math.abs(Number(x.value) - Number(mine)) / Math.max(1, Number(mine)) > 0.1;
        return {
          key: x.key, label: extractLabel(lang, x.label || LABELS[x.key] || x.key), value: x.value, confidence: x.confidence,
          mismatch: (x.key === "annualIncome" ? moneyOff : differs)
            ? tr(`You entered ${mine}. Which is right?`, `आपने ${mine} भरा था। कौन-सा सही है?`, `Aapne ${mine} bhara tha. Kaunsa sahi hai?`, `तुम्ही ${mine} भरले होते. कोणते बरोबर आहे?`, `நீங்கள் ${mine} என்று உள்ளிட்டீர்கள். எது சரி?`)
            : undefined,
          customer_value: mine ?? "",
          // A typed name, PAN or date that the document reads differently: the customer picks which is right.
          entered: x.key !== "annualIncome" && differs ? String(mine) : undefined,
        };
      }).map((x) => (!x.mismatch && x.confidence < 0.75
        ? { ...x, mismatch: tr("We couldn't read this clearly. Please check it and correct it if needed.", "यह साफ़ नहीं पढ़ा जा सका। कृपया जाँचें और ज़रूरत हो तो ठीक करें।", "Yeh saaf nahi padha ja saka. Check kijiye aur zaroorat ho toh theek kijiye.", "हे स्पष्ट वाचता आले नाही. कृपया तपासा आणि गरज असल्यास दुरुस्त करा.", "இதைத் தெளிவாகப் படிக்க முடியவில்லை. சரிபார்த்து, தேவைப்பட்டால் திருத்துங்கள்.") }
        : x));
      if (s.reuploads) s.reuploads[docType] = 0;
      s.docs = s.docs.filter((d) => d.doc_type !== docType);
      s.docs.push({ doc_type: docType, label: real.label, filename: String(data.fileName ?? ""), extracted: shown.map((f) => { const x = { ...f }; delete x.mismatch; delete x.entered; return { ...x, label: LABELS[x.key] ?? real.fields.find((r) => r.key === x.key)?.label ?? x.label }; }) });
      yield* say(real.warnings.length
        ? tr(`We read your document, with a note: ${real.warnings[0]} Please check every value.`, `दस्तावेज़ पढ़ लिया, एक बात: ${real.warnings[0]} कृपया हर जानकारी जाँचें।`, `Document padh liya, ek baat: ${real.warnings[0]} Har value check kar lijiye.`, `कागदपत्र वाचले, एक सूचना: ${real.warnings[0]} कृपया प्रत्येक माहिती तपासा.`, `ஆவணத்தைப் படித்தோம், ஒரு குறிப்பு: ${real.warnings[0]} ஒவ்வொரு விவரத்தையும் சரிபாருங்கள்.`)
        : tr("Here's what we read from your document. Please check and fix anything that's wrong.", "आपके दस्तावेज़ से यह जानकारी पढ़ी गई। कृपया जाँचें और जो ग़लत हो उसे ठीक करें।", "Aapke document se yeh details padhi gayi. Check kijiye aur jo galat ho use theek kijiye.", "तुमच्या कागदपत्रातून ही माहिती वाचली. कृपया तपासा आणि चुकीचे असल्यास दुरुस्त करा.", "உங்கள் ஆவணத்திலிருந்து படித்தவை இவை. சரிபார்த்து, தவறு இருந்தால் திருத்துங்கள்."));
      yield { type: "widget", widget: { kind: "extracted", id: newId("ext"), docLabel: extractLabel(lang, real.label), fields: shown.map((f) => { const x: Partial<typeof f> = { ...f }; delete x.customer_value; return x as Omit<typeof f, "customer_value">; }) } };
      s.draft.step = docType === "id" ? "doc-id" : "doc-income";
      return;
    }
    if (docType === "id") {
      const extractedDob = s.dob ?? "1990-01-01";
      yield* say(tr("Here's what we read from your ID. Please check and fix anything that's wrong.", "आपकी ID से यह जानकारी पढ़ी गई। कृपया जाँचें और जो ग़लत हो उसे ठीक करें।", "Aapki ID se yeh details padhi gayi. Check kijiye aur jo galat ho use theek kijiye.", "तुमच्या ID मधून ही माहिती वाचली. कृपया तपासा आणि चुकीचे असल्यास दुरुस्त करा.", "உங்கள் ID இலிருந்து படித்தவை இவை. சரிபார்த்து, தவறு இருந்தால் திருத்துங்கள்."));
      const idFields = [
        { key: "fullName", label: tr("Name", "नाम", "Naam", "नाव", "பெயர்"), value: (f.fullName || "Customer").toUpperCase(), confidence: 0.97 },
        { key: "pan", label: "PAN", value: f.pan || "ABCDE1234F", confidence: 0.94 },
        { key: "dob", label: tr("Date of birth", "जन्म तिथि", "Date of birth", "जन्मतारीख", "பிறந்த தேதி"), value: extractedDob, confidence: 0.88 },
      ];
      s.docs = s.docs.filter((d) => d.doc_type !== "id");
      s.docs.push({ doc_type: "id", label: "PAN card", filename: String(data.fileName ?? ""), extracted: idFields.map((x) => ({
        ...x, label: { fullName: "Name", pan: "PAN", dob: "Date of birth" }[x.key] ?? x.key,
        customer_value: x.key === "fullName" ? (f.fullName ?? "").toUpperCase() : x.key === "dob" ? (f.dob || s.dob || "") : (f.pan ?? ""),
      })) });
      yield { type: "widget", widget: { kind: "extracted", id: newId("ext"), docLabel: tr("PAN card", "PAN कार्ड", "PAN card", "PAN कार्ड", "PAN அட்டை"), fields: idFields } };
      s.draft.step = "doc-id";
    } else {
      const stated = Number(f.annualIncome || 0);
      const read = stated ? Math.round(stated * 0.82 / 1000) * 1000 : 840000;
      const mismatch = stated && Math.abs(read - stated) / stated > 0.1
        ? tr(`You mentioned ${inrExact(stated)}. Which is right?`, `आपने ${inrExact(stated)} बताया था। कौन-सा सही है?`, `Aapne ${inrExact(stated)} bataya tha. Kaunsa sahi hai?`, `तुम्ही ${inrExact(stated)} सांगितले होते. कोणते बरोबर आहे?`, `நீங்கள் ${inrExact(stated)} என்று சொன்னீர்கள். எது சரி?`)
        : undefined;
      yield* say(tr("And from your income proof:", "और आपके आय प्रमाण से:", "Aur aapke income proof se:", "आणि तुमच्या उत्पन्नाच्या पुराव्यातून:", "உங்கள் வருமானச் சான்றிலிருந்து:"));
      s.docs = s.docs.filter((d) => d.doc_type !== "income");
      s.docs.push({ doc_type: "income", label: "Salary slip", filename: String(data.fileName ?? ""), extracted: [
        { key: "employer", label: "Employer", value: "Acme Tech Pvt Ltd", confidence: 0.91, customer_value: f.employer ?? "" },
        { key: "annualIncome", label: "Annual income", value: String(read), confidence: 0.79, customer_value: f.annualIncome ?? "" },
      ] });
      yield { type: "widget", widget: { kind: "extracted", id: newId("ext"), docLabel: tr("Salary slip", "वेतन पर्ची", "Salary slip", "पगार स्लिप", "சம்பளச் சீட்டு"), fields: [
        { key: "employer", label: tr("Employer", "नियोक्ता", "Employer", "नियोक्ता", "பணியமர்த்துபவர்"), value: "Acme Tech Pvt Ltd", confidence: 0.91 },
        { key: "annualIncome", label: tr("Annual income (₹)", "सालाना आय (₹)", "Saalana income (₹)", "वार्षिक उत्पन्न (₹)", "ஆண்டு வருமானம் (₹)"), value: String(read), confidence: 0.79, mismatch },
      ] } };
      s.draft.step = "doc-income";
    }
    return;
  }
  if (data.extracted) {
    Object.assign(s.draft.fields, data.extracted as Record<string, string>);
    s.draft.version += 1;
    if (s.draft.step === "doc-id") {
      yield* say(tr("Thanks. Now your income proof, such as a salary slip or ITR.", "धन्यवाद। अब आय प्रमाण, जैसे वेतन पर्ची या ITR।", "Thanks. Ab income proof, jaise salary slip ya ITR.", "धन्यवाद. आता उत्पन्नाचा पुरावा, जसे पगार स्लिप किंवा ITR.", "நன்றி. இப்போது வருமானச் சான்று, சம்பளச் சீட்டு அல்லது ITR போல."));
      yield { type: "widget", widget: { kind: "upload", id: newId("up"), docType: "income", title: tr("Income proof", "आय प्रमाण", "Income proof", "उत्पन्नाचा पुरावा", "வருமானச் சான்று") } };
      return;
    }
    s.state = "review";
    s.draft.step = "docs-done";
    yield* review(s, lang, {});
    return;
  }
  // Shown again without an upload (the customer typed instead of using the card): resume where they are, never
  // from the PAN again. Seen in smoke runs: a correction typed on the income check restarted both uploads.
  const pending = s.draft.step === "doc-id" ? "id" : s.draft.step === "doc-income" ? "income" : undefined;
  const read = pending ? s.docs.find((d) => d.doc_type === pending) : undefined;
  if (read) {
    yield* say(tr("Here's what we read. You can correct any value right on the card, then confirm.", "यह पढ़ा गया है। कोई भी जानकारी कार्ड पर ही ठीक करके पुष्टि करें।", "Yeh padha gaya hai. Koi bhi value card par hi theek karke confirm kijiye.", "हे वाचले आहे. कोणतीही माहिती कार्डवरच दुरुस्त करून पुष्टी करा.", "இதைப் படித்தோம். எந்த மதிப்பையும் அட்டையிலேயே திருத்தி உறுதிப்படுத்துங்கள்."));
    yield { type: "widget", widget: { kind: "extracted", id: newId("ext"), docLabel: read.label, fields: read.extracted.map((x) => ({ key: x.key, label: x.label, value: x.value, confidence: x.confidence })) } };
    return;
  }
  if (s.docs.some((d) => d.doc_type === "id")) {
    yield* say(tr("Now your income proof, such as a salary slip or ITR.", "अब आय प्रमाण, जैसे वेतन पर्ची या ITR।", "Ab income proof, jaise salary slip ya ITR.", "आता उत्पन्नाचा पुरावा, जसे पगार स्लिप किंवा ITR.", "இப்போது வருமானச் சான்று, சம்பளச் சீட்டு அல்லது ITR போல."));
    yield { type: "widget", widget: { kind: "upload", id: newId("up"), docType: "income", title: tr("Income proof", "आय प्रमाण", "Income proof", "उत्पन्नाचा पुरावा", "வருமானச் சான்று") } };
    return;
  }
  yield* say(tr("Almost there. Please upload a photo ID, like a PAN card.", "लगभग पूरा। कृपया फ़ोटो ID, जैसे PAN कार्ड, अपलोड करें।", "Bas thoda sa aur. Photo ID, jaise PAN card, upload kijiye.", "जवळजवळ झाले. कृपया PAN कार्डसारखे फोटो ID अपलोड करा.", "கிட்டத்தட்ட முடிந்தது. PAN அட்டை போன்ற புகைப்பட ID பதிவேற்றவும்."));
  yield { type: "widget", widget: { kind: "upload", id: newId("up"), docType: "id", title: tr("Photo ID", "फ़ोटो ID", "Photo ID", "फोटो ID", "புகைப்பட ID") } };
}

// ---------------------------------------------------------------------------
// Review and submit (guarded by a single-use confirmation token)

export async function* review(s: Session, lang: Lang, data: Record<string, unknown>): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  if (data.editSection !== undefined) {
    s.state = "collect";
    s.formStep = Number(data.editSection);
    s.returnToReview = true;
    yield* collect(s, lang, {}, true);
    return;
  }
  if (data.confirmToken) {
    const tok = String(data.confirmToken);
    const v = s.confirmTokens.get(tok);
    if (v === undefined || s.usedTokens.has(tok) || v !== s.draft.version) {
      yield { type: "avatar", mood: "concerned" };
      yield* say(v !== undefined && v !== s.draft.version
        ? tr("The details changed after review, so please look them over once more.", "समीक्षा के बाद जानकारी बदली है, कृपया एक बार फिर देख लें।", "Review ke baad details badli hain, ek baar phir dekh lijiye.", "पुनरावलोकनानंतर माहिती बदलली आहे, कृपया एकदा पुन्हा पाहा.", "சரிபார்த்த பிறகு விவரங்கள் மாறியுள்ளன, மீண்டும் ஒருமுறை பாருங்கள்.")
        : tr("To submit, please tick the declaration and tap Confirm and submit on the review card. Only you can take this step.", "जमा करने के लिए, समीक्षा कार्ड पर घोषणा पर टिक करके 'पुष्टि करके जमा करें' दबाएँ। यह कदम केवल आप ही उठा सकते हैं।", "Submit karne ke liye review card par declaration tick karke 'Confirm karke submit karein' dabaiye. Yeh step sirf aap hi le sakte hain.", "सबमिट करण्यासाठी, पुनरावलोकन कार्डवर घोषणेवर टिक करून 'पुष्टी करून सबमिट करा' दाबा. हे पाऊल फक्त तुम्हीच उचलू शकता.", "சமர்ப்பிக்க, சரிபார்ப்பு அட்டையில் உறுதிமொழியை டிக் செய்து 'உறுதிசெய்து சமர்ப்பி' அழுத்தவும். இதை நீங்கள் மட்டுமே செய்ய முடியும்."));
      yield { type: "widget", widget: reviewWidget(s, lang) };
      return;
    }
    s.usedTokens.add(tok);
    s.consentTap = tapEvidence(tok, v);
    if (!(yield* submitDraft(s, lang))) s.usedTokens.delete(tok);
    return;
  }
  yield* say(tr("Please review everything once. You can edit any section before submitting.", "कृपया सब कुछ एक बार देख लें। जमा करने से पहले कोई भी हिस्सा बदल सकते हैं।", "Ek baar sab kuch dekh lijiye. Submit karne se pehle koi bhi section badal sakte hain.", "कृपया सर्व काही एकदा पाहा. सबमिट करण्यापूर्वी कोणताही भाग बदलू शकता.", "எல்லாவற்றையும் ஒருமுறை பாருங்கள். சமர்ப்பிக்கும் முன் எந்தப் பகுதியையும் திருத்தலாம்."));
  yield { type: "widget", widget: reviewWidget(s, lang) };
}

// The Confirm tap as evidence for the backend audit log: time, draft version and a hash of the single-use token.
export function tapEvidence(token: string, version: number): { version: number; at: string; tokenHash: string } {
  return { version, at: new Date().toISOString(), tokenHash: createHash("sha256").update(token).digest("hex").slice(0, 16) };
}

// Create the application from the reviewed draft. Used by the review card (mock agent) and by the
// Sarvam agent's submit_application tool once consent for the current draft version is recorded.
export async function* submitDraft(s: Session, lang: Lang): AsyncGenerator<Out, boolean> {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  yield* step("sb", T(lang, STEP.submit), 900);
  const p = byId(s.draft.productId!)!;
  let app: Application;
  if (backendEnabled()) {
    try {
      app = await submitApplication({
        mobile: s.mobile!, lang, sessionId: s.id, productId: p.id, cover: s.draft.cover ?? 0, term: s.draft.term ?? 0,
        premium: s.draft.premium ?? 0, riders: s.draft.riders,
        fields: { ...englishChoices(s, s.draft.fields), dob: s.draft.fields.dob || s.dob || "", tobacco: s.smoker ? "yes" : "no" },
        docs: s.docs,
        clientRef: `${s.id}:v${s.draft.version}`.slice(0, 120),
        consent: {
          tapped_at: s.consentTap?.version === s.draft.version ? s.consentTap.at : new Date().toISOString(),
          token_hash: s.consentTap?.version === s.draft.version ? s.consentTap.tokenHash : "untracked0",
          chat_draft_version: s.draft.version, declaration_ticked: true, source: "review_card_tap",
        },
      }, s.toolLog);
    } catch (e) {
      console.error("submit failed", e);
      yield { type: "avatar", mood: "concerned" };
      yield* say(tr(
        "Sorry, we couldn't submit just now. Nothing was lost. Please try Confirm and submit again in a moment.",
        "माफ़ कीजिए, अभी जमा नहीं हो सका। कुछ भी खोया नहीं है। कृपया थोड़ी देर में फिर से 'पुष्टि करके जमा करें' दबाएँ।",
        "Sorry, abhi submit nahi ho paya. Kuch bhi khoya nahi hai. Thodi der mein phir se 'Confirm karke submit karein' dabaiye.", "माफ करा, आत्ता सबमिट होऊ शकले नाही. काहीही हरवलेले नाही. थोड्या वेळाने पुन्हा 'पुष्टी करून सबमिट करा' दाबा.", "மன்னிக்கவும், இப்போது சமர்ப்பிக்க முடியவில்லை. எதுவும் இழக்கப்படவில்லை. சிறிது நேரத்தில் மீண்டும் 'உறுதிசெய்து சமர்ப்பி' அழுத்தவும்.",
      ));
      yield { type: "widget", widget: reviewWidget(s, lang) };
      return false;
    }
  } else {
    const today = new Date().toISOString().slice(0, 10);
    app = {
      id: nextAppId(), customerMobile: s.mobile!, productId: p.id, productName: p.name, cover: s.draft.cover ?? 0, term: s.draft.term ?? 0,
      premium: s.draft.premium ?? 0, status: "UNDER_REVIEW", dob: s.draft.fields.dob || s.dob || "",
      history: [{ status: "SUBMITTED", at: today }, { status: "UNDER_REVIEW", at: today }], details: { ...s.draft.fields },
    };
    db.applications.set(app.id, app);
  }
  const id = app.id;
  s.outcome = "applied";
  db.drafts.delete(s.mobile!);
  const cust = db.customers.get(s.mobile!);
  if (cust && !cust.name) cust.name = s.draft.fields.fullName ?? "";
  s.submittedId = id;
  s.state = "submitted";
  yield { type: "avatar", mood: "happy" };
  yield* say(tr(
    `Done! Your application ${id} is submitted. An SBI Life underwriter will review it, usually within 2 working days. You can download your proposal form below and check status here anytime.`,
    `हो गया! आपका आवेदन ${id} जमा हो गया है। SBI Life अंडरराइटर आमतौर पर 2 कार्य-दिवसों में इसे देखेंगे। नीचे से प्रस्ताव फ़ॉर्म डाउनलोड करें और कभी भी यहाँ स्टेटस देखें।`,
    `Ho gaya! Aapki application ${id} submit ho gayi hai. SBI Life underwriter aam taur par 2 working days mein ise dekhenge. Neeche se proposal form download kijiye aur kabhi bhi yahan status dekhiye.`, `झाले! तुमचा अर्ज ${id} सबमिट झाला आहे. SBI Life अंडररायटर साधारणपणे 2 कामकाजाच्या दिवसांत तो तपासतील. खाली प्रस्ताव फॉर्म डाउनलोड करा आणि कधीही इथे स्थिती पाहा.`, `முடிந்தது! உங்கள் விண்ணப்பம் ${id} சமர்ப்பிக்கப்பட்டது. SBI Life அண்டர்ரைட்டர் பொதுவாக 2 வேலை நாட்களில் இதைப் பார்ப்பார். கீழே முன்மொழிவுப் படிவத்தைப் பதிவிறக்கலாம், எப்போது வேண்டுமானாலும் இங்கே நிலையைப் பார்க்கலாம்.`,
  ));
  yield { type: "widget", widget: { ...trackerFor(app, lang), celebrate: true } };
  return true;
}

export function reviewWidget(s: Session, lang: Lang): Widget {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  const f = s.draft.fields;
  const p = byId(s.draft.productId!)!;
  return {
    kind: "review", id: newId("rev"), draftVersion: s.draft.version,
    declaration: tr(
      "I confirm the information is true and complete, and I have read the product's key features. I understand the premium shown is indicative until underwriting.",
      "मैं पुष्टि करता/करती हूँ कि जानकारी सही और पूरी है, और मैंने प्रोडक्ट की मुख्य विशेषताएँ पढ़ ली हैं। दिखाया गया प्रीमियम अंडरराइटिंग तक अनुमानित है।",
      "Main confirm karta/karti hoon ki jaankari sahi aur poori hai, aur maine product ke key features padh liye hain. Dikhaya gaya premium underwriting tak indicative hai.", "मी पुष्टी करतो/करते की माहिती खरी आणि पूर्ण आहे, आणि मी प्रॉडक्टची मुख्य वैशिष्ट्ये वाचली आहेत. दाखवलेला प्रीमियम अंडररायटिंगपर्यंत अंदाजित आहे हे मला समजते.", "தகவல் உண்மையானது, முழுமையானது என்றும், தயாரிப்பின் முக்கிய அம்சங்களைப் படித்தேன் என்றும் உறுதிசெய்கிறேன். காட்டப்பட்ட பிரீமியம் அண்டர்ரைட்டிங் வரை தோராயமானது என்பதை அறிவேன்.",
    ),
    sections: [
      { id: "plan", title: tr("Plan", "प्लान", "Plan", "प्लॅन", "திட்டம்"), rows: [
        { label: tr("Product", "प्रोडक्ट", "Product", "प्रॉडक्ट", "தயாரிப்பு"), value: p.name },
        { label: tr("Cover", "कवर", "Cover", "कव्हर", "காப்பீடு"), value: inr(s.draft.cover ?? 0, lang) },
        { label: tr("Term", "अवधि", "Term", "मुदत", "காலம்"), value: `${s.draft.term} ${tr("years", "वर्ष", "saal", "वर्षे", "ஆண்டுகள்")}` },
        { label: tr("Riders", "राइडर", "Riders", "रायडर", "ரைடர்கள்"), value: s.draft.riders.length ? s.draft.riders.map((id) => RIDERS.find((r) => r.id === id)?.label[lk(lang)] ?? id).join(", ") : tr("None", "कोई नहीं", "Koi nahi", "नाही", "இல்லை") },
        isAnnuity(s.draft.productId ?? "")
          ? { label: tr("Single premium (purchase price)", "एकल प्रीमियम (परचेज़ प्राइस)", "Single premium (purchase price)", "एकरकमी प्रीमियम (खरेदी किंमत)", "ஒற்றை பிரீமியம் (கொள்முதல் விலை)"), value: `${inrExact(s.draft.premium ?? 0)} · ${tr("pension about", "पेंशन लगभग", "pension lagbhag", "पेन्शन सुमारे", "ஓய்வூதியம் சுமார்")} ${inrExact(annuityPayouts(s.draft.cover ?? 0).life.yearly)} / ${tr("year", "वर्ष", "saal", "वर्ष", "ஆண்டு")}` }
          : { label: tr("Indicative premium", "अनुमानित प्रीमियम", "Indicative premium", "अंदाजित प्रीमियम", "தோராய பிரீமியம்"), value: `${inrExact(s.draft.premium ?? 0)} / ${tr("year", "वर्ष", "saal", "वर्ष", "ஆண்டு")}` },
      ] },
      { id: "0", title: tr("Personal", "व्यक्तिगत", "Personal", "वैयक्तिक", "தனிப்பட்டவை"), rows: [
        { label: tr("Name", "नाम", "Naam", "नाव", "பெயர்"), value: f.fullName ?? "-" }, { label: "PAN", value: f.pan ?? "-" }, { label: tr("Email", "ईमेल", "Email", "ईमेल", "மின்னஞ்சல்"), value: f.email ?? "-" },
      ] },
      { id: "1", title: tr("Address and work", "पता और काम", "Address aur kaam", "पत्ता आणि काम", "முகவரி மற்றும் வேலை"), rows: [
        { label: tr("Address", "पता", "Address", "पत्ता", "முகவரி"), value: [f.addressLine, f.locality, f.city, f.state, f.pincode].filter(Boolean).join(", ") || "-" },
        { label: tr("Occupation", "व्यवसाय", "Occupation", "व्यवसाय", "தொழில்"), value: f.occupation ?? "-" },
        { label: tr("Annual income", "सालाना आय", "Saalana income", "वार्षिक उत्पन्न", "ஆண்டு வருமானம்"), value: f.annualIncome ? inrExact(Number(f.annualIncome)) : "-" },
      ] },
      { id: "2", title: tr("Nominee", "नॉमिनी", "Nominee", "नॉमिनी", "நாமினி"), rows: [
        { label: tr("Name", "नाम", "Naam", "नाव", "பெயர்"), value: f.nomineeName ?? "-" }, { label: tr("Relationship", "संबंध", "Rishta", "नाते", "உறவு"), value: f.nomineeRelation ?? "-" },
        { label: tr("Date of birth", "जन्म तिथि", "Date of birth", "जन्मतारीख", "பிறந்த தேதி"), value: f.nomineeDob ? fmtDate(f.nomineeDob) : "-" },
        ...(f.appointeeName ? [{ label: tr("Appointee", "नियुक्त व्यक्ति", "Appointee", "नियुक्त व्यक्ती", "நியமனதாரர்"), value: `${f.appointeeName} (${f.appointeeRelation ?? "-"})` }] : []),
      ] },
      { id: "3", title: tr("Health", "स्वास्थ्य", "Health", "आरोग्य", "உடல்நலம்"), rows: [
        { label: tr("Height / weight", "लंबाई / वज़न", "Height / weight", "उंची / वजन", "உயரம் / எடை"), value: `${f.height ?? "-"} cm / ${f.weight ?? "-"} kg` },
        { label: tr("Conditions", "बीमारियाँ", "Conditions", "आजार", "நோய்கள்"), value: [f.conditions, f.conditionsOther].filter(Boolean).join(": ") || "-" },
        { label: tr("Tobacco", "तंबाकू", "Tobacco", "तंबाखू", "புகையிலை"), value: s.smoker === undefined ? tr("Not answered", "जवाब नहीं दिया", "Jawab nahi diya", "उत्तर दिले नाही", "பதில் இல்லை") : s.smoker ? tr("Yes", "हाँ", "Haan", "होय", "ஆம்") : tr("No", "नहीं", "Nahi", "नाही", "இல்லை") },
      ] },
    ],
  };
}

// ---------------------------------------------------------------------------
// Status

// `limited`: the customer found the application by ID + date of birth, not OTP. Stage only: no PDF link, no staff
// message, generic next step.
const LANG_IDS = new Set<string>(["en", "hi", "hinglish", "mr", "ta"]);
// Cards about an application speak the customer's current language, the same as Disha's reply and the quick
// replies around them. (They used to follow the language the application was made in, which mixed a Hinglish card
// into an English chat.) A staff member's own message inside the card stays as the staff member wrote it.
export function appLang(_app: Application, uiLang: Lang): Lang {
  return LANG_IDS.has(uiLang) ? uiLang : "en";
}

export function trackerFor(app: Application, uiLang: Lang, opts: { limited?: boolean } = {}): Extract<Widget, { kind: "tracker" }> {
  const lang = appLang(app, uiLang);
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  const at = (st: string) => app.history.find((h) => h.status === st)?.at;
  const decided = app.status === "APPROVED" || app.status === "REJECTED";
  return {
    kind: "tracker", id: newId("trk"), lang, applicationId: app.id, product: app.productName, pdfUrl: opts.limited ? undefined : `/api/pdf/${app.id}`,
    stages: [
      { label: tr("Submitted", "जमा", "Submitted", "सबमिट झाला", "சமர்ப்பிக்கப்பட்டது"), state: "done", date: at("SUBMITTED") },
      { label: tr("Under review", "समीक्षा में", "Review mein", "तपासणीत", "பரிசீலனையில்"), state: decided ? "done" : app.status === "NEEDS_INFO" ? "done" : "current", date: at("UNDER_REVIEW") },
      ...(app.status === "NEEDS_INFO" || at("NEEDS_INFO")
        ? [{ label: app.infoRequest?.offer
            ? tr("Lower cover offered", "कम कवर का प्रस्ताव", "Kam cover ka offer", "कमी कव्हरचा प्रस्ताव", "குறைந்த காப்பீடு வழங்கப்பட்டது")
            : tr("More information needed", "और जानकारी चाहिए", "Aur jaankari chahiye", "आणखी माहिती हवी", "மேலும் தகவல் தேவை"), state: (app.status === "NEEDS_INFO" ? "current" : "done") as "current" | "done", date: at("NEEDS_INFO") }]
        : []),
      app.status === "REJECTED"
        ? { label: tr("Not approved", "स्वीकृत नहीं", "Approve nahi hua", "मंजूर नाही", "ஏற்கப்படவில்லை"), state: "rejected", date: at("REJECTED") }
        : { label: tr("Approved", "स्वीकृत", "Approved", "मंजूर", "ஏற்கப்பட்டது"), state: app.status === "APPROVED" ? "done" : "todo", date: at("APPROVED") },
      { label: tr("Policy issued", "पॉलिसी जारी", "Policy issued", "पॉलिसी जारी", "பாலிசி வழங்கப்பட்டது"), state: app.status === "APPROVED" ? "current" : "todo" },
    ],
    next: opts.limited ? tr("Verify your registered mobile with an OTP to see the details and any next step.", "विवरण और अगला कदम देखने के लिए रजिस्टर्ड मोबाइल को OTP से सत्यापित करें।", "Details aur agla step dekhne ke liye registered mobile ko OTP se verify kijiye.", "तपशील आणि पुढची पायरी पाहण्यासाठी नोंदणीकृत मोबाइल OTP ने पडताळा.", "விவரங்களையும் அடுத்த படியையும் பார்க்க பதிவு செய்த மொபைலை OTP மூலம் சரிபாருங்கள்.") : {
      NEEDS_INFO: app.infoRequest?.message ?? tr("The underwriter needs a little more information. You can share it right here.", "अंडरराइटर को थोड़ी और जानकारी चाहिए। आप इसे यहीं भेज सकते हैं।", "Ab underwriter ko thodi aur jaankari chahiye. Aap ise yahin bhej sakte hain.", "अंडररायटरला थोडी आणखी माहिती हवी आहे. तुम्ही ती इथेच पाठवू शकता.", "அண்டர்ரைட்டருக்கு இன்னும் கொஞ்சம் தகவல் தேவை. அதை இங்கேயே பகிரலாம்."),
      SUBMITTED: tr("An underwriter picks it up shortly. Nothing is needed from you right now.", "अंडरराइटर जल्द ही इसे देखेंगे। अभी आपको कुछ नहीं करना है।", "Underwriter jaldi hi ise dekhenge. Abhi aapko kuch nahi karna hai.", "अंडररायटर लवकरच तो पाहतील. आत्ता तुम्हाला काहीही करायचे नाही.", "அண்டர்ரைட்டர் விரைவில் இதை எடுத்துக்கொள்வார். இப்போது உங்களிடமிருந்து எதுவும் தேவையில்லை."),
      UNDER_REVIEW: tr("An underwriter is checking your health answers and income against the cover. This usually takes up to 2 working days. If anything is missing, we'll ask you here.", "अंडरराइटर आपके स्वास्थ्य जवाब और आय को कवर के हिसाब से जाँच रहे हैं। आमतौर पर 2 कार्य-दिवस लगते हैं। कुछ कमी हुई तो यहीं पूछेंगे।", "Underwriter aapke health answers aur income ko cover ke hisaab se check kar rahe hain. Aam taur par 2 working days lagte hain. Kuch missing hua toh yahin poochenge.", "अंडररायटर तुमची आरोग्याची उत्तरे आणि उत्पन्न कव्हरच्या तुलनेत तपासत आहेत. साधारणपणे 2 कामकाजाचे दिवस लागतात. काही कमी असल्यास आम्ही इथेच विचारू.", "அண்டர்ரைட்டர் உங்கள் உடல்நலப் பதில்களையும் வருமானத்தையும் காப்பீட்டுடன் ஒப்பிட்டுப் பார்க்கிறார். பொதுவாக 2 வேலை நாட்கள் ஆகும். ஏதாவது குறைந்தால் இங்கேயே கேட்போம்."),
      APPROVED: tr("Pay the first premium to start your cover. Your policy document follows by email.", "कवर शुरू करने के लिए पहला प्रीमियम भरें। पॉलिसी दस्तावेज़ ईमेल पर आएगा।", "Cover shuru karne ke liye pehla premium bhariye. Policy document email par aayega.", "कव्हर सुरू करण्यासाठी पहिला प्रीमियम भरा. पॉलिसी कागदपत्र ईमेलवर येईल.", "காப்பீட்டைத் தொடங்க முதல் பிரீமியத்தைச் செலுத்துங்கள். பாலிசி ஆவணம் மின்னஞ்சலில் வரும்."),
      REJECTED: tr("An advisor can explain the decision and suggest other options, such as a lower cover.", "सलाहकार निर्णय समझा सकते हैं और दूसरे विकल्प, जैसे कम कवर, सुझा सकते हैं।", "Advisor decision samjha sakte hain aur doosre options, jaise kam cover, suggest kar sakte hain.", "सल्लागार निर्णय समजावून सांगू शकतात आणि कमी कव्हरसारखे इतर पर्याय सुचवू शकतात.", "ஆலோசகர் முடிவை விளக்கி, குறைந்த காப்பீடு போன்ற வேறு வழிகளைப் பரிந்துரைக்கலாம்."),
    }[app.status],
  };
}

// The card for a lower-cover offer. Its numbers are the backend's offer for this application, nothing else.
export function offerWidget(app: Application, uiLang: Lang = "en"): Extract<Widget, { kind: "offer" }> | null {
  const o = app.infoRequest?.offer;
  if (app.status !== "NEEDS_INFO" || !o) return null;
  return { kind: "offer", id: newId("offer"), applicationId: app.id, product: app.productName, previousCover: o.previousCover || app.cover, offeredCover: o.sumAssured, premium: o.premium, lang: appLang(app, uiLang) };
}

// What the underwriter needs next: the offer card for an offer, else the upload card.
export function requestWidget(app: Application, lang: Lang): Widget {
  return offerWidget(app, lang) ?? infoUploadWidget(app, lang);
}

export function infoUploadWidget(app: Application, uiLang: Lang): Widget {
  const lang = appLang(app, uiLang);
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  return { kind: "upload", id: newId("info"), docType: "info", applicationId: app.id, title: tr("Share the requested document", "माँगा गया दस्तावेज़ भेजें", "Maanga gaya document bhejiye", "मागितलेले कागदपत्र पाठवा", "கேட்கப்பட்ட ஆவணத்தைப் பகிரவும்") };
}

async function* infoReply(s: Session, lang: Lang, appId: string, fileName: string): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  yield* step("r", T(lang, STEP.read), 900);
  if (!backendEnabled() || !s.mobile) {
    yield* say(tr("Thanks, we've got it.", "धन्यवाद, मिल गया।", "Thanks, mil gaya.", "धन्यवाद, मिळाले.", "நன்றி, கிடைத்தது."));
    return;
  }
  try {
    const app = await answerInfoRequest(appId, s.mobile, { doc_type: "other", label: "Document shared in chat", filename: fileName, extracted: [] }, "Uploaded in chat", s.toolLog);
    yield { type: "avatar", mood: "happy" };
    yield* say(tr(
      "Thank you! It's with the underwriter now. We'll tell you here as soon as there's a decision.",
      "धन्यवाद! यह अब अंडरराइटर के पास है। निर्णय होते ही हम यहीं बताएँगे।",
      "Shukriya! Yeh ab underwriter ke paas hai. Decision hote hi hum yahin batayenge.", "धन्यवाद! ते आता अंडररायटरकडे आहे. निर्णय होताच आम्ही इथेच सांगू.", "நன்றி! இது இப்போது அண்டர்ரைட்டரிடம் உள்ளது. முடிவு வந்தவுடன் இங்கேயே சொல்வோம்.",
    ));
    yield { type: "widget", widget: trackerFor(app, lang) };
  } catch (e) {
    console.error("info reply failed", e);
    yield { type: "avatar", mood: "concerned" };
    yield* say(tr("Sorry, that didn't go through. Please try uploading again.", "माफ़ कीजिए, यह नहीं पहुँचा। कृपया फिर से अपलोड करें।", "Sorry, yeh nahi pahuncha. Phir se upload kijiye.", "माफ करा, ते पोहोचले नाही. कृपया पुन्हा अपलोड करा.", "மன்னிக்கவும், அது சென்று சேரவில்லை. மீண்டும் பதிவேற்றவும்."));
  }
}

// The customer's answer to a lower-cover offer (an Accept/Decline tap, or a yes/no Disha confirmed in words).
// Terms change only when the underwriter then approves at the offered cover.
export async function* offerReply(s: Session, lang: Lang, appId: string, accept: boolean): AsyncGenerator<Out, boolean> {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  if (!s.verified || !s.mobile) {
    // The answer changes their application, so it needs the verified owner. Verify, then the offer shows again.
    s.intent = "status";
    yield* status(s, lang, "", {});
    return false;
  }
  yield* step("o", T(lang, STEP.save), 600);
  if (!backendEnabled()) {
    yield* say(tr("Thanks, your answer is noted.", "धन्यवाद, आपका जवाब दर्ज हो गया।", "Thanks, aapka jawab note ho gaya.", "धन्यवाद, तुमचे उत्तर नोंदवले.", "நன்றி, உங்கள் பதில் பதிவானது."));
    return true;
  }
  try {
    const app = await respondToOffer(appId, s.mobile, accept, s.toolLog);
    s.openOffer = undefined;
    s.state = "submitted";
    s.outcome = s.outcome ?? "status_check";
    if (accept) {
      yield { type: "avatar", mood: "happy" };
      yield* say(tr(
        "Done, you've accepted the lower cover. The underwriter will now complete the approval at that cover, and we'll tell you here as soon as it's done.",
        "हो गया, आपने कम कवर स्वीकार कर लिया है। अब अंडरराइटर उसी कवर पर मंज़ूरी पूरी करेंगे, और होते ही हम यहीं बताएँगे।",
        "Ho gaya, aapne kam cover accept kar liya hai. Ab underwriter usi cover par approval poora karenge, aur hote hi hum yahin batayenge.",
        "झाले, तुम्ही कमी कव्हर स्वीकारले आहे. आता अंडररायटर त्याच कव्हरवर मंजुरी पूर्ण करतील, आणि होताच आम्ही इथेच सांगू.",
        "முடிந்தது, குறைந்த காப்பீட்டை ஏற்றுக்கொண்டீர்கள். அண்டர்ரைட்டர் அந்தக் காப்பீட்டில் ஒப்புதலை முடிப்பார், முடிந்தவுடன் இங்கேயே சொல்வோம்.",
      ));
    } else {
      yield* say(tr(
        "Understood, you've declined the offer. Your application goes back to the underwriter for a decision on the cover you applied for. That may mean it can't be approved as it is; we'll tell you here either way. If you'd like to talk it over, an advisor can call you.",
        "समझ गए, आपने प्रस्ताव अस्वीकार कर दिया है। आपका आवेदन अब आपके माँगे गए कवर पर निर्णय के लिए अंडरराइटर के पास वापस जाता है। हो सकता है कि यह इसी रूप में स्वीकृत न हो सके; जो भी हो, हम यहीं बताएँगे। बात करना चाहें तो सलाहकार आपको कॉल कर सकते हैं।",
        "Samajh gaye, aapne offer decline kar diya hai. Aapki application ab aapke maange gaye cover par decision ke liye underwriter ke paas wapas jaati hai. Ho sakta hai yeh isi roop mein approve na ho paaye; jo bhi ho, hum yahin batayenge. Baat karni ho toh advisor aapko call kar sakte hain.",
        "समजले, तुम्ही प्रस्ताव नाकारला आहे. तुमचा अर्ज आता तुम्ही मागितलेल्या कव्हरवर निर्णयासाठी अंडररायटरकडे परत जातो. कदाचित तो आहे तसा मंजूर होऊ शकणार नाही; काहीही झाले तरी आम्ही इथेच सांगू. बोलायचे असल्यास सल्लागार तुम्हाला कॉल करू शकतात.",
        "புரிந்தது, சலுகையை மறுத்துவிட்டீர்கள். நீங்கள் கேட்ட காப்பீட்டில் முடிவெடுக்க உங்கள் விண்ணப்பம் அண்டர்ரைட்டரிடம் திரும்பச் செல்கிறது. அது இப்படியே ஏற்கப்படாமல் போகலாம்; எதுவானாலும் இங்கேயே சொல்வோம். பேச விரும்பினால், ஆலோசகர் உங்களை அழைக்கலாம்.",
      ));
    }
    yield { type: "widget", widget: trackerFor(app, lang) };
    return true;
  } catch (e) {
    if (e instanceof BackendError && e.status === 409) {
      s.openOffer = undefined;
      yield* say(tr("This offer has already been answered or is no longer open. Here is where your application stands.", "इस प्रस्ताव का जवाब पहले ही दिया जा चुका है या यह अब खुला नहीं है। आपके आवेदन की स्थिति यह है।", "Is offer ka jawab pehle hi diya ja chuka hai ya yeh ab open nahi hai. Aapki application ka status yeh hai.", "या प्रस्तावाला आधीच उत्तर दिले आहे किंवा तो आता खुला नाही. तुमच्या अर्जाची स्थिती ही आहे.", "இந்தச் சலுகைக்கு ஏற்கனவே பதில் அளிக்கப்பட்டது அல்லது அது இப்போது திறந்திருக்கவில்லை. உங்கள் விண்ணப்பத்தின் நிலை இதோ."));
      yield* status(s, lang, "", {});
      return false;
    }
    console.error("offer reply failed", e);
    yield { type: "avatar", mood: "concerned" };
    yield* say(tr("Sorry, that didn't go through. Nothing has changed; please tap again in a moment.", "माफ़ कीजिए, यह नहीं पहुँचा। कुछ नहीं बदला है; कृपया थोड़ी देर में फिर से टैप करें।", "Sorry, yeh nahi pahuncha. Kuch nahi badla hai; thodi der mein phir se tap kijiye.", "माफ करा, ते पोहोचले नाही. काहीही बदललेले नाही; कृपया थोड्या वेळाने पुन्हा टॅप करा.", "மன்னிக்கவும், அது சென்று சேரவில்லை. எதுவும் மாறவில்லை; சிறிது நேரத்தில் மீண்டும் தட்டவும்."));
    return false;
  }
}

export function trackerChips(lang: Lang): Widget {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  return chips([
    [tr("What is underwriting?", "अंडरराइटिंग क्या है?", "Underwriting kya hai?", "अंडररायटिंग म्हणजे काय?", "அண்டர்ரைட்டிங் என்றால் என்ன?"), "faq:underwriting"],
    [tr("Talk to a human", "किसी व्यक्ति से बात करें", "Insaan se baat karein", "व्यक्तीशी बोला", "ஒருவரிடம் பேசுங்கள்"), "human"],
    [tr("Explore more plans", "और प्लान देखें", "Aur plans dekhein", "आणखी प्लॅन पाहा", "மேலும் திட்டங்கள்"), "newPlan"],
  ]);
}

export async function* status(s: Session, lang: Lang, text: string, data: Record<string, unknown>): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  if (!s.verified) {
    if (data.mobile || data.otp || data.lookupAppId || /\b[6-9]\d{9}\b/.test(text) || /\b\d{6}\b/.test(text)) {
      s.state = "verify";
      yield* verify(s, lang, text, data);
      return;
    }
    yield* step("u", T(lang, STEP.understand), 400);
    yield* askMobile(s, lang, tr(
      "Sure. Please verify your mobile number, or use your application ID and date of birth.",
      "ज़रूर। कृपया मोबाइल नंबर सत्यापित करें, या आवेदन ID और जन्म तिथि से देखें।",
      "Zaroor. Mobile number verify kijiye, ya application ID aur date of birth se dekhiye.", "नक्कीच. कृपया मोबाइल नंबर पडताळा, किंवा अर्ज ID आणि जन्मतारीख वापरा.", "நிச்சயமாக. மொபைல் எண்ணைச் சரிபார்க்கவும், அல்லது விண்ணப்ப ID மற்றும் பிறந்த தேதியைப் பயன்படுத்தவும்.",
    ));
    s.intent = "status";
    return;
  }
  yield* step("s", T(lang, STEP.status), 650);
  const apps = backendEnabled() ? await listApplications(s.mobile!, s.toolLog) : appsFor(s.mobile!);
  s.state = "submitted";
  s.outcome = s.outcome ?? "status_check";
  s.knownApps = apps.map((a) => ({ id: a.id, product: a.productName, cover: a.cover, term: a.term, premium: a.premium, status: a.status }));
  // Their own application's premium is a known figure: the premium guard must let Disha say it (RU-11a, 12 Dec).
  s.knownAmounts = [...(s.knownAmounts ?? []), ...apps.flatMap((a) => [a.premium, a.cover]).filter((n) => n > 0)].slice(-400);
  if (!apps.length) {
    yield* say(tr("There's no application on this number yet. Would you like to explore plans?", "इस नंबर पर अभी कोई आवेदन नहीं है। क्या प्लान देखना चाहेंगे?", "Is number par abhi koi application nahi hai. Kya plans dekhna chahenge?", "या नंबरवर अजून कोणताही अर्ज नाही. प्लॅन पाहायचे आहेत का?", "இந்த எண்ணில் இன்னும் விண்ணப்பம் எதுவும் இல்லை. திட்டங்களைப் பார்க்க விரும்புகிறீர்களா?"));
    yield { type: "widget", widget: chips([[tr("Explore plans", "प्लान देखें", "Plans dekhein", "प्लॅन पाहा", "திட்டங்களைப் பாருங்கள்"), "explore"]]) };
    s.state = "discover";
    return;
  }
  for (const app of apps) {
    const line = {
      SUBMITTED: tr("has been received.", "प्राप्त हो गया है।", "receive ho gayi hai.", "मिळाला आहे.", "பெறப்பட்டது."),
      UNDER_REVIEW: tr("is with an SBI Life underwriter. Decisions usually take up to 2 working days.", "SBI Life अंडरराइटर के पास है। निर्णय में आमतौर पर 2 कार्य-दिवस लगते हैं।", "SBI Life underwriter ke paas hai. Decision mein aam taur par 2 working days lagte hain.", "SBI Life अंडररायटरकडे आहे. निर्णयाला साधारणपणे 2 कामकाजाचे दिवस लागतात.", "SBI Life அண்டர்ரைட்டரிடம் உள்ளது. முடிவுக்குப் பொதுவாக 2 வேலை நாட்கள் ஆகும்."),
      APPROVED: tr("is approved! Next: pay the first premium and your policy will be issued.", "स्वीकृत हो गया है! अगला कदम: पहला प्रीमियम भरें, फिर पॉलिसी जारी होगी।", "approve ho gayi hai! Agla step: pehla premium bhariye, phir policy issue hogi.", "मंजूर झाला आहे! पुढे: पहिला प्रीमियम भरा, मग पॉलिसी जारी होईल.", "ஏற்கப்பட்டது! அடுத்து: முதல் பிரீமியத்தைச் செலுத்துங்கள், பிறகு பாலிசி வழங்கப்படும்."),
      NEEDS_INFO: tr("needs a little more information from you.", "के लिए आपसे थोड़ी और जानकारी चाहिए।", "ke liye aapse thodi aur jaankari chahiye.", "साठी तुमच्याकडून थोडी आणखी माहिती हवी आहे.", "க்கு உங்களிடமிருந்து இன்னும் கொஞ்சம் தகவல் தேவை."),
      REJECTED: tr(`could not be approved. Reason: ${app.customerReason ?? "see the letter sent to you"}. An advisor can talk you through options.`, `स्वीकृत नहीं हो सका। कारण: ${app.customerReason ?? "भेजा गया पत्र देखें"}। सलाहकार विकल्प समझा सकते हैं।`, `approve nahi ho payi. Kaaran: ${app.customerReason ?? "bheja gaya letter dekhiye"}. Advisor options samjha sakte hain.`, `मंजूर होऊ शकला नाही. कारण: ${app.customerReason ?? "तुम्हाला पाठवलेले पत्र पाहा"}. सल्लागार पर्याय समजावून सांगू शकतात.`, `ஏற்கப்படவில்லை. காரணம்: ${app.customerReason ?? "உங்களுக்கு அனுப்பிய கடிதத்தைப் பாருங்கள்"}. ஆலோசகர் வழிகளை விளக்க முடியும்.`),
    }[app.status];
    if (app.status === "APPROVED") {
      s.approvedOnFile = true;   // lets Disha say "it is approved" afterwards (guards.ts APPROVED_CLAIM)
      yield { type: "avatar", mood: "happy" };
    }
    // The underwriter's note is written in the application's language; in a chat in another language the standard
    // line is used instead (the tracker card still carries the note).
    const note = app.status !== "UNDER_REVIEW" && app.status !== "SUBMITTED" ? app.lastMessage : null;
    const staffNote = note && appLang(app, lang) === lang && !wrongScript(note, lang) ? note : null;
    yield* say(staffNote ? `${staffNote} ` : `${app.productName.replace("SBI Life ", "")} (${app.id}) ${line} `);
    yield { type: "widget", widget: trackerFor(app, lang) };
    if (app.status === "NEEDS_INFO") {
      const w = requestWidget(app, lang);
      if (w.kind === "offer") s.openOffer = { applicationId: w.applicationId, offeredCover: w.offeredCover, premium: w.premium, previousCover: w.previousCover };
      yield { type: "widget", widget: w };
    }
  }
  yield { type: "widget", widget: trackerChips(lang) };
}

// ---------------------------------------------------------------------------
// FAQ: stand-in for KB retrieval. Unknowns are admitted, never guessed.

const FAQ: { re: RegExp; productId?: string; a: { en: string; hi: string; hinglish: string } }[] = [
  {
    re: /underwrit|अंडरराइट/i,
    a: tri("Underwriting is how the insurer checks that the cover fits your age, health, habits and income before issuing the policy. It can approve, ask for a medical test or more documents, or decline. It protects you too: a policy issued on accurate answers is far less likely to face a claim dispute.",
      "अंडरराइटिंग में बीमा कंपनी पॉलिसी जारी करने से पहले जाँचती है कि कवर आपकी उम्र, स्वास्थ्य, आदतों और आय के हिसाब से सही है। वह मंज़ूरी दे सकती है, मेडिकल टेस्ट या और दस्तावेज़ माँग सकती है, या मना कर सकती है। सही जवाबों पर जारी पॉलिसी में क्लेम विवाद की संभावना बहुत कम होती है।",
      "Underwriting mein insurer policy issue karne se pehle check karta hai ki cover aapki age, health, aadaton aur income ke hisaab se sahi hai. Woh approve kar sakta hai, medical test ya aur documents maang sakta hai, ya decline kar sakta hai. Sahi jawabon par issue hui policy mein claim dispute ke chances bahut kam hote hain."),
  },
  {
    re: /return of premium|rop|paisa wapas|premium wapas|प्रीमियम वापस/i, productId: "eshield-insta",
    a: tri("With a Return of Premium option, the premiums you paid come back if you outlive the term. The trade-off is a much higher premium than pure term for the same cover.",
      "रिटर्न ऑफ़ प्रीमियम विकल्प में, अवधि पूरी होने पर भरे गए प्रीमियम वापस मिलते हैं। बदले में, उसी कवर के लिए प्रीमियम शुद्ध टर्म से काफ़ी ज़्यादा होता है।",
      "Return of Premium option mein, term poora hone par bhare gaye premium wapas milte hain. Badle mein, same cover ke liye premium pure term se kaafi zyada hota hai."),
  },
  {
    re: /ulip|market risk|bazaar|बाज़ार|nav|fund/i, productId: "ewealth-plus",
    a: tri("In a ULIP, your premium (after charges) is invested in funds you choose, so its value moves with the market. Returns are not guaranteed, and the investment risk is borne by you.",
      "यूलिप में आपका प्रीमियम (शुल्क के बाद) आपके चुने फ़ंड में निवेश होता है, इसलिए इसका मूल्य बाज़ार के साथ बदलता है। रिटर्न गारंटीड नहीं है और निवेश जोखिम आपका है।",
      "ULIP mein aapka premium (charges ke baad) aapke chune funds mein invest hota hai, isliye value market ke saath badalti hai. Returns guaranteed nahi hain aur investment risk aapka hai."),
  },
  {
    re: /critical|serious illness|gambhir|गंभीर|rider|waiver/i, productId: "smart-shield-plus",
    a: tri("SBI Life's Waiver of Premium rider can be added to eligible plans. If a covered critical illness or event happens, future premiums are waived and the policy continues.",
      "SBI Life का वेवर ऑफ़ प्रीमियम राइडर योग्य प्लान में जोड़ा जा सकता है। कवर की गई गंभीर बीमारी या घटना होने पर आगे के प्रीमियम माफ़ होते हैं और पॉलिसी चलती रहती है।",
      "SBI Life ka Waiver of Premium rider eligible plans mein joda ja sakta hai. Covered critical illness ya event hone par aage ke premium maaf hote hain aur policy chalti rehti hai."),
  },
  {
    re: /free look|cancel|wapas kar|रद्द/i,
    a: tri("Every policy has a free-look period after you receive it, during which you can return it if it isn't right for you. The exact days are in the policy document.",
      "हर पॉलिसी मिलने के बाद एक फ़्री-लुक अवधि होती है, जिसमें सही न लगे तो उसे लौटा सकते हैं। सटीक दिन पॉलिसी दस्तावेज़ में हैं।",
      "Har policy milne ke baad ek free-look period hota hai, jismein sahi na lage toh use lauta sakte hain. Exact din policy document mein hain."),
  },
  {
    re: /tax|80c|10\(10d\)|कर|टैक्स/i,
    a: tri("Premiums and benefits may be eligible for tax benefits as per prevailing tax laws, which can change. For your specific situation, please check with a tax advisor.",
      "प्रचलित कर कानूनों के अनुसार प्रीमियम और लाभ पर कर छूट मिल सकती है, जो बदल भी सकते हैं। अपनी स्थिति के लिए कर सलाहकार से पूछें।",
      "Prevailing tax laws ke hisaab se premium aur benefits par tax benefit mil sakta hai, jo badal bhi sakte hain. Apni situation ke liye tax advisor se poochiye."),
  },
  {
    re: /what is term|term plan kya|टर्म प्लान क्या|term insurance kya/i, productId: "smart-shield-plus",
    a: tri("A term plan pays a fixed amount to your family if you pass away during the policy term. There is no maturity payout, which is why it gives the most cover for the least premium.",
      "टर्म प्लान में पॉलिसी अवधि के दौरान आपके न रहने पर परिवार को तय राशि मिलती है। इसमें मैच्योरिटी राशि नहीं होती, इसीलिए कम प्रीमियम में सबसे ज़्यादा कवर मिलता है।",
      "Term plan mein policy term ke dauraan aapke na rehne par family ko fixed amount milta hai. Ismein maturity payout nahi hota, isiliye kam premium mein sabse zyada cover milta hai."),
  },
];

export async function* faq(s: Session, lang: Lang, text: string): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  if (!text) {
    yield* say(tr("How else can Disha help?", "और किस तरह मदद करें?", "Aur kis tarah madad karein?", "आणखी कशात मदत करू?", "வேறு எதில் உதவலாம்?"));
    return;
  }
  if (/crypto|bitcoin|share market|stock|mutual fund|\bfd\b|fixed deposit|gold|property|loan/i.test(text)) {
    yield* step("u", T(lang, STEP.understand), 400);
    yield* say(tr(
      "That's outside what Disha can advise on. Disha only covers SBI Life insurance plans. If you want growth linked to markets within life insurance, a ULIP is one option to explore.",
      "यह दिशा के दायरे से बाहर है। यहाँ केवल SBI Life बीमा प्लान की जानकारी मिलती है। अगर जीवन बीमा के साथ बाज़ार से जुड़ी बढ़त चाहिए, तो यूलिप एक विकल्प है।",
      "Yeh Disha ke daayre se bahar hai. Yahan sirf SBI Life insurance plans ki jaankari milti hai. Agar life insurance ke saath market-linked growth chahiye, toh ULIP ek option hai.",
    ));
    yield { type: "widget", widget: chips([[tr("Show ULIP options", "यूलिप विकल्प दिखाएँ", "ULIP options dikhayein", "युलिप पर्याय दाखवा", "ULIP தேர்வுகளைக் காட்டு"), "savings"], [tr("Talk to a human", "मानव सलाहकार से बात करें", "Human advisor se baat karein", "मानवी सल्लागाराशी बोला", "மனித ஆலோசகருடன் பேசுங்கள்"), "human"]]) };
    return;
  }
  const g = goalFrom(text, {});
  if (g && !["explore"].includes(s.state) && s.state !== "cover") {
    s.goal = g; s.state = "discover";
    yield* discover(s, lang, "", {});
    return;
  }
  yield* step("u", T(lang, STEP.understand), 400);
  yield* step("d", T(lang, STEP.docs), 750);
  const hit = FAQ.find((f) => f.re.test(text));
  if (hit) {
    s.fails = 0;
    yield* say(T(lang, hit.a));
    const p = hit.productId ? byId(hit.productId) : undefined;
    const src: Source[] = p ? [sourceFor(p, "Benefits")] : [{ id: "policy-doc", product: "Policy document", doc: "Policy document", quote: "Mock excerpt for the first cut." }];
    yield { type: "sources", items: src };
    return;
  }
  s.fails += 1;
  yield { type: "avatar", mood: "concerned" };
  yield* say(tr(
    "Disha doesn't have confirmed information on that in SBI Life's documents, so it's better not to guess. A human advisor can answer it properly.",
    "इस बारे में SBI Life के दस्तावेज़ों में पक्की जानकारी नहीं मिली, इसलिए अंदाज़ा लगाना ठीक नहीं। मानव सलाहकार इसका सही जवाब दे सकते हैं।",
    "Is baare mein SBI Life ke documents mein pakki jaankari nahi mili, isliye andaaza lagana theek nahi. Human advisor iska sahi jawab de sakte hain.",
  ));
  yield { type: "widget", widget: chips([[tr("Talk to a human", "मानव सलाहकार से बात करें", "Human advisor se baat karein", "मानवी सल्लागाराशी बोला", "மனித ஆலோசகருடன் பேசுங்கள்"), "human"], [tr("Ask something else", "कुछ और पूछें", "Kuch aur poochein", "दुसरे काही विचारा", "வேறு ஏதாவது கேளுங்கள்"), "other"]]) };
}

export { PRODUCTS };
