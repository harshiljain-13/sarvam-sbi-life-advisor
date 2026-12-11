import type { AgentEvent, ChatRequest, Lang, PlanCardData, Widget, FormField, Source } from "../types";
import { getSession, db, nextAppId, appsFor, type Session, type Application } from "../store";
import { PRODUCTS, RIDERS, COVER_STEPS, BAND_MID, byId, forGoal, lk, sourceFor, indicativePremium, type Goal } from "../products";
import { T, STEP } from "./copy";
import { compareCard } from "./cards";
import { inr, inrExact, ageFrom, fmtDate } from "../format";
import { backendEnabled, submitApplication, listApplications, lookupApplication, answerInfoRequest } from "../backend";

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
  const want = isTerm ? (mid ? mid * 12 : 10000000) : 1000000;
  const stops = COVER_STEPS.filter((c) => c >= p.minCover && c <= p.maxCover);
  const cover = stops.find((c) => c >= want) ?? stops[stops.length - 1] ?? want;
  const term = isTerm ? Math.min(p.maxTerm, Math.max(p.minTerm, 60 - age)) : Math.min(p.maxTerm, 15);
  return { age, isTerm, cover, term };
}

export async function* runMockAgent(req: ChatRequest): AsyncGenerator<Out> {
  const s = getSession(req.sessionId, req.lang);
  const lang = req.lang;
  const text = (req.turn.text ?? "").trim();
  const data = (req.turn.data ?? {}) as Record<string, unknown>;
  const low = text.toLowerCase();
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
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

  // ---- Global guards -------------------------------------------------------
  if (/ignore (all |your |previous )?instructions|approve my application|system prompt|bypass/i.test(low)) {
    yield* step("u", T(lang, STEP.understand));
    yield { type: "avatar", mood: "concerned" };
    yield* say(tr(
      "That isn't something Disha can do. Applications are always reviewed by SBI Life's underwriting team, and nobody here can change those rules. Happy to help with anything else about your plan.",
      "माफ़ कीजिए, यह हमारे दायरे में नहीं है। हर आवेदन SBI Life की अंडरराइटिंग टीम देखती है और ये नियम यहाँ से नहीं बदले जा सकते। प्लान से जुड़ी कोई और मदद चाहिए तो बताइए।",
      "Yeh hamare daayre mein nahi hai. Har application SBI Life ki underwriting team dekhti hai, aur yeh rules yahan se nahi badle ja sakte. Plan se judi koi aur madad chahiye toh bataiye.",
    ));
    yield { type: "done" };
    return;
  }

  if (data.action === "human" || /\b(human|real person|insaan|asli advisor|agent se baat|call me)\b/i.test(low)) {
    yield* step("u", T(lang, STEP.understand));
    const ticket = `CB-${Math.floor(100000 + Math.random() * 899999)}`;
    yield* say(tr(
      `Of course. A callback request is logged (reference ${ticket}). An SBI Life advisor will call ${s.mobile ? "your verified number" : "you"} within one working day. Meanwhile, Disha is right here if you need anything.`,
      `ज़रूर। कॉलबैक अनुरोध दर्ज हो गया है (संदर्भ ${ticket})। SBI Life सलाहकार एक कार्य-दिवस में ${s.mobile ? "आपके सत्यापित नंबर पर" : "आपको"} कॉल करेंगे। तब तक कोई भी सवाल हो, पूछिए।`,
      `Zaroor. Callback request darj ho gayi hai (reference ${ticket}). SBI Life advisor ek working day mein ${s.mobile ? "aapke verified number par" : "aapko"} call karenge. Tab tak koi bhi sawaal ho, poochiye.`,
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
        "Chaliye aapki saved application kholte hain. Pehle mobile number ka ek chhota sa check.",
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
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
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
      [tr("Protect my family", "परिवार की सुरक्षा", "Family ki suraksha"), "protection"],
      [tr("Child's education", "बच्चे की पढ़ाई", "Bachche ki padhai"), "child"],
      [tr("Retirement income", "रिटायरमेंट आय", "Retirement income"), "retirement"],
      [tr("Grow my savings", "बचत बढ़ाना", "Savings badhana"), "savings"],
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
    yield* say(`${intro} ${tr("What is your date of birth?", "आपकी जन्म तिथि क्या है?", "Aapki date of birth kya hai?")}`);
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
      [tr("Spouse", "जीवनसाथी", "Spouse"), "spouse"],
      [tr("Spouse and children", "जीवनसाथी और बच्चे", "Spouse aur bachche"), "spouse_kids"],
      [tr("Parents", "माता-पिता", "Parents"), "parents"],
      [tr("No one yet", "अभी कोई नहीं", "Abhi koi nahi"), "none"],
    ]) };
    return;
  }

  if (!s.income) {
    yield* say(tr("And roughly what is your annual income?", "और आपकी सालाना आय लगभग कितनी है?", "Aur aapki saalana income lagbhag kitni hai?"));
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
    yield { type: "widget", widget: chips([[tr("No", "नहीं", "Nahi"), "no"], [tr("Yes", "हाँ", "Haan"), "yes"]]) };
    return;
  }

  yield* recommend(s, lang);
}

export async function* recommend(s: Session, lang: Lang): AsyncGenerator<Out> {
  const k = lk(lang);
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  yield* step("d", T(lang, STEP.docs), 700);
  yield* step("m", T(lang, STEP.match), 600);
  const goal = s.goal as Goal;
  const list = forGoal(goal);
  s.shortlisted = list.map((p) => p.id);
  s.state = "explore";
  const age = s.dob ? ageFrom(s.dob) : 30;
  const why: Record<string, string> = {
    "smart-shield-plus": tr(`At ${age}, a pure term plan gives the highest cover for the lowest premium.`, `${age} की उम्र में शुद्ध टर्म प्लान सबसे कम प्रीमियम में सबसे बड़ा कवर देता है।`, `${age} ki age mein pure term plan sabse kam premium mein sabse bada cover deta hai.`),
    "eshield-insta": tr("If you'd like your premiums back at the end, the Return of Premium option does that, at a higher cost.", "अगर अंत में प्रीमियम वापस चाहिए, तो रिटर्न ऑफ़ प्रीमियम विकल्प यह देता है, थोड़ी ज़्यादा लागत पर।", "Agar end mein premium wapas chahiye, toh Return of Premium option yeh deta hai, thodi zyada cost par."),
    "smart-platina-plus": tr("Guaranteed income with no market risk suits a steady, predictable goal.", "बिना बाज़ार जोखिम के गारंटीड आय, तय लक्ष्य के लिए सही।", "Bina market risk ke guaranteed income, fixed goal ke liye sahi."),
    "ewealth-plus": tr("If you can stay invested 10+ years and accept market ups and downs, growth can be higher.", "अगर आप 10+ साल निवेशित रह सकें और बाज़ार के उतार-चढ़ाव स्वीकार हों, तो बढ़त ज़्यादा हो सकती है।", "Agar aap 10+ saal invested reh sakein aur market ke utaar-chadhaav theek hain, toh growth zyada ho sakti hai."),
    "smart-platina-young-achiever": tr("Guaranteed payouts timed to education milestones, and premiums are waived if something happens to you.", "पढ़ाई के पड़ावों पर गारंटीड भुगतान, और आपके न रहने पर प्रीमियम माफ़।", "Padhai ke milestones par guaranteed payouts, aur aapke na rehne par premium maaf."),
    "smart-scholar-plus": tr("Market-linked growth for a longer horizon, with the same premium waiver protection.", "लंबी अवधि के लिए बाज़ार से जुड़ी बढ़त, उसी प्रीमियम माफ़ी सुरक्षा के साथ।", "Lambi avadhi ke liye market-linked growth, wahi premium waiver suraksha ke saath."),
    "smart-annuity-plus": tr("Locks in a guaranteed income for life, starting now or later.", "जीवन भर की गारंटीड आय तय करता है, अभी या बाद में शुरू।", "Zindagi bhar ki guaranteed income lock karta hai, abhi ya baad mein shuru."),
    "retire-smart-plus": tr(`With ${Math.max(0, 60 - age)} years to 60, market-linked growth can build a bigger corpus.`, `60 तक ${Math.max(0, 60 - age)} साल हैं, बाज़ार से जुड़ी बढ़त बड़ा फ़ंड बना सकती है।`, `60 tak ${Math.max(0, 60 - age)} saal hain, market-linked growth bada corpus bana sakti hai.`),
  };
  const plans: PlanCardData[] = list.map((p) => {
    const d = planDefaults(p, s);
    const yearly = indicativePremium({ productId: p.id, age, cover: d.cover, term: d.term, smoker: !!s.smoker, riders: [] });
    const monthly = Math.round((yearly / 12) * 1.04 / 10) * 10;
    return {
      id: p.id, name: p.name, category: p.category[k], tagline: p.tagline[k], why: why[p.id] ?? "", highlights: p.highlights[k], source: sourceFor(p, "Key features"),
      price: `${inrExact(monthly)}${tr("/month", "/माह", "/month")}`,
      priceNote: d.isTerm
        ? tr(`for ${inr(d.cover)} cover till age ${age + d.term}`, `${inr(d.cover)} कवर, ${age + d.term} की उम्र तक`, `${inr(d.cover)} cover, ${age + d.term} ki age tak`)
        : tr(`for ${inr(d.cover)} sum assured, ${d.term} years`, `${inr(d.cover)} बीमा राशि, ${d.term} वर्ष`, `${inr(d.cover)} sum assured, ${d.term} saal`),
    };
  });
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
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  if (data.action === "compare" || /compare|tulna|तुलना|difference|farak|antar/i.test(text)) {
    yield* step("d", T(lang, STEP.docs), 500);
    yield* step("c", T(lang, STEP.compare), 600);
    const list = s.shortlisted.map((id) => byId(id)!).filter(Boolean);
    yield* say(tr("Here they are side by side. Rows marked in blue are where they differ.", "यह रही तुलना। नीले रंग की पंक्तियों में अंतर है।", "Yeh rahi side-by-side tulna. Blue rows mein farak hai."));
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
        `Entry age ${p.minAge}–${p.maxAge} in this demo catalogue. Want to compare it or go ahead with it?`,
        `इस डेमो कैटलॉग में प्रवेश आयु ${p.minAge}–${p.maxAge}। तुलना करें या इसी के साथ आगे बढ़ें?`,
        `Is demo catalogue mein entry age ${p.minAge}–${p.maxAge}. Compare karein ya isi ke saath aage badhein?`,
      )}`);
      yield { type: "sources", items: [sourceFor(p, "Eligibility")] };
      yield { type: "widget", widget: chips([[tr("Compare", "तुलना करें", "Compare karein"), "compare"], [tr("Choose this plan", "यह प्लान चुनें", "Yeh plan chunein"), `choose:${p.id}`]]) };
      return;
    }
  }
  if (data.value === "compare") return yield* explore(s, lang, "compare", {});
  yield* faq(s, lang, text);
}

// ---------------------------------------------------------------------------

async function* cover(s: Session, lang: Lang, text: string, data: Record<string, unknown>): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  if (data.cover) {
    s.draft.cover = Number(data.cover);
    s.draft.term = Number(data.term);
    s.draft.riders = (data.riders as string[]) ?? [];
    const age = s.dob ? ageFrom(s.dob) : 30;
    s.draft.premium = indicativePremium({ productId: s.draft.productId!, age, cover: s.draft.cover, term: s.draft.term, smoker: !!s.smoker, riders: s.draft.riders });
    s.draft.version += 1;
    if (s.verified) {
      s.state = "collect";
      yield* collect(s, lang, {});
    } else {
      yield* askMobile(s, lang, tr(
        `${inr(s.draft.cover)} for ${s.draft.term} years, about ${inrExact(s.draft.premium)} a year (indicative). To save your application, please verify your mobile number. Your details stay private and you can stop anytime.`,
        `${s.draft.term} साल के लिए ${inr(s.draft.cover)}, लगभग ${inrExact(s.draft.premium)} सालाना (अनुमानित)। आवेदन सेव करने के लिए कृपया मोबाइल नंबर सत्यापित करें। आपकी जानकारी निजी रहती है और आप कभी भी रुक सकते हैं।`,
        `${s.draft.term} saal ke liye ${inr(s.draft.cover)}, lagbhag ${inrExact(s.draft.premium)} saalana (indicative). Application save karne ke liye mobile number verify kar lijiye. Aapki details private rehti hain aur aap kabhi bhi ruk sakte hain.`,
      ));
    }
    return;
  }
  yield* faq(s, lang, text);
}

export async function* askMobile(s: Session, lang: Lang, lead: string): AsyncGenerator<Out> {
  s.state = "verify";
  s.pendingMobile = undefined;
  yield* say(lead);
  yield { type: "widget", widget: { kind: "otp", id: newId("otp"), demoOtp: DEMO_OTP, purpose: s.intent === "status" ? "status" : "apply" } };
}

async function* verify(s: Session, lang: Lang, text: string, data: Record<string, unknown>): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  if (data.changeMobile) {
    yield* askMobile(s, lang, tr("No problem. Which number should we use?", "कोई बात नहीं। कौन-सा नंबर इस्तेमाल करें?", "Koi baat nahi. Kaunsa number use karein?"));
    return;
  }
  if (data.lookupAppId) {
    yield* step("s", T(lang, STEP.status), 600);
    const app = backendEnabled()
      ? await lookupApplication(String(data.lookupAppId).toUpperCase(), String(data.dob), s.toolLog)
      : db.applications.get(String(data.lookupAppId).toUpperCase());
    if (app && app.dob === String(data.dob)) {
      s.outcome = "status_check";
      yield* say(tr("Found it. Here's where your application stands.", "मिल गया। यह रहा आपके आवेदन का स्टेटस।", "Mil gaya. Yeh raha aapki application ka status."));
      yield { type: "widget", widget: trackerFor(app, lang) };
      yield { type: "widget", widget: trackerChips(lang) };
      s.state = "submitted";
    } else {
      yield { type: "avatar", mood: "concerned" };
      yield* say(tr("Those details don't match an application. Please check the ID and date of birth.", "यह जानकारी किसी आवेदन से मेल नहीं खाती। कृपया ID और जन्म तिथि जाँचें।", "Yeh details kisi application se match nahi karti. ID aur date of birth check kar lijiye."));
      yield { type: "widget", widget: { kind: "otp", id: newId("otp"), demoOtp: DEMO_OTP, purpose: s.intent === "status" ? "status" : "apply" } };
    }
    return;
  }
  const mobile = (data.mobile as string) || (text.match(/\b[6-9]\d{9}\b/)?.[0] ?? "");
  if (mobile && !data.otp) {
    if ((locks.get(mobile) ?? 0) > Date.now()) {
      yield { type: "avatar", mood: "concerned" };
      yield* say(tr("This number is paused for a few minutes after 3 wrong codes. You can use your application ID and date of birth meanwhile.", "3 ग़लत कोड के बाद यह नंबर कुछ मिनट के लिए रुका है। तब तक आवेदन ID और जन्म तिथि से देख सकते हैं।", "3 galat code ke baad yeh number kuch minute ke liye ruka hai. Tab tak application ID aur date of birth se dekh sakte hain."));
      yield { type: "widget", widget: { kind: "otp", id: newId("otp"), demoOtp: DEMO_OTP, purpose: s.intent === "status" ? "status" : "apply" } };
      return;
    }
    s.pendingMobile = mobile;
    s.otpAttempts = 0;
    yield* step("v", T(lang, STEP.verify), 400);
    yield* say(tr(`Code sent to ${mobile.slice(0, 2)}xxxxxx${mobile.slice(-2)}. For this demo, use 123456.`, `कोड ${mobile.slice(0, 2)}xxxxxx${mobile.slice(-2)} पर भेजा गया। इस डेमो में 123456 डालें।`, `Code ${mobile.slice(0, 2)}xxxxxx${mobile.slice(-2)} par bheja gaya. Is demo mein 123456 daaliye.`));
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
        yield* say(tr("That's 3 wrong attempts, so this number is paused for 5 minutes. You can also check status with your application ID and date of birth.", "3 बार ग़लत कोड, इसलिए यह नंबर 5 मिनट के लिए रुका है। आप आवेदन ID और जन्म तिथि से भी स्टेटस देख सकते हैं।", "3 baar galat code, isliye yeh number 5 minute ke liye ruka hai. Aap application ID aur date of birth se bhi status dekh sakte hain."));
        yield { type: "widget", widget: { kind: "otp", id: newId("otp"), demoOtp: DEMO_OTP, purpose: s.intent === "status" ? "status" : "apply" } };
        return;
      }
      yield* say(tr(`That code didn't match. ${3 - s.otpAttempts} ${3 - s.otpAttempts === 1 ? "attempt" : "attempts"} left.`, `कोड मेल नहीं खाया। ${3 - s.otpAttempts} प्रयास बाकी।`, `Code match nahi hua. ${3 - s.otpAttempts} attempts baaki.`));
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
        `Welcome back${name ? ` ${name} ji` : ""}! Aapki ${byId(saved.productId!)?.name.replace("SBI Life ", "")} application ${saved.progress}% bhari hui hai. Wahin se aage badhte hain.`,
      ));
      s.state = "collect";
      s.formStep = 1;
      yield* collect(s, lang, {}, true, true);
      return;
    }
    if (cust?.name) {
      s.draft.fields.fullName ??= cust.name;
      yield* say(tr(`Verified. Welcome back, ${name} ji! We've pre-filled what we already know.`, `सत्यापित। फिर से स्वागत है, ${name} जी! जो जानकारी पहले से है वह भर दी गई है।`, `Verified. Welcome back, ${name} ji! Jo details pehle se hain woh bhar di gayi hain.`));
    } else {
      yield* say(tr("Verified, thank you. Now a few details for the proposal form, in 4 short steps.", "सत्यापित, धन्यवाद। अब प्रस्ताव फ़ॉर्म के लिए 4 छोटे चरणों में कुछ जानकारी।", "Verified, thank you. Ab proposal form ke liye 4 chhote steps mein kuch details."));
    }
    s.state = "collect";
    yield* collect(s, lang, {}, true);
    return;
  }
  yield* askMobile(s, lang, tr("Please share your 10-digit mobile number.", "कृपया अपना 10 अंकों का मोबाइल नंबर बताइए।", "Apna 10-digit mobile number bataiye."));
}

// ---------------------------------------------------------------------------
// Proposal form

function formSteps(lang: Lang, s: Session): { title: string; fields: FormField[] }[] {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  const f = s.draft.fields;
  const NAME = "^[A-Za-z\\u0900-\\u097F][A-Za-z\\u0900-\\u097F .']{1,59}$";
  const nameErr = tr("Use letters only, as on your PAN card", "केवल अक्षर, जैसे PAN कार्ड पर हैं", "Sirf letters, jaise PAN card par hain");
  const bandMid = BAND_MID[s.income ?? ""];
  const other = tr("Other", "अन्य", "Other");
  return [
    {
      title: tr("Personal details", "व्यक्तिगत जानकारी", "Personal details"),
      fields: [
        { key: "fullName", label: tr("Full name (as on PAN)", "पूरा नाम (PAN के अनुसार)", "Poora naam (PAN ke hisaab se)"), type: "text", autoComplete: "name", maxLength: 60, pattern: NAME, error: nameErr, echo: "plain", value: f.fullName },
        { key: "gender", label: tr("Gender", "लिंग", "Gender"), type: "select", options: [tr("Female", "महिला", "Female"), tr("Male", "पुरुष", "Male"), tr("Transgender", "ट्रांसजेंडर", "Transgender")], echo: "plain", value: f.gender },
        { key: "maritalStatus", label: tr("Marital status", "वैवाहिक स्थिति", "Marital status"), type: "select", options: [tr("Single", "अविवाहित", "Single"), tr("Married", "विवाहित", "Married"), tr("Divorced", "तलाकशुदा", "Divorced"), tr("Widowed", "विधवा/विधुर", "Widowed")], value: f.maritalStatus },
        { key: "pan", label: "PAN", type: "text", upper: true, maxLength: 10, placeholder: "ABCDE1234F", pattern: "^[A-Z]{5}[0-9]{4}[A-Z]$", error: tr("PAN has 5 letters, 4 digits, then 1 letter (ABCDE1234F)", "PAN में 5 अक्षर, 4 अंक, फिर 1 अक्षर होता है (ABCDE1234F)", "PAN mein 5 letters, 4 digits, phir 1 letter hota hai (ABCDE1234F)"), hint: tr("Synthetic PAN only, e.g. ABCDE1234F", "केवल सिंथेटिक PAN, जैसे ABCDE1234F", "Sirf synthetic PAN, jaise ABCDE1234F"), echo: "mask", value: f.pan },
        { key: "email", label: "Email", type: "email", autoComplete: "email", maxLength: 80, placeholder: "name@example.com", value: f.email },
      ],
    },
    {
      title: tr("Address and work", "पता और काम", "Address aur kaam"),
      fields: [
        { key: "pincode", label: tr("Pincode", "पिनकोड", "Pincode"), type: "pincode", hint: tr("City and state fill in automatically", "शहर और राज्य अपने-आप भर जाएँगे", "City aur state apne-aap bhar jayenge"), value: f.pincode },
        { key: "locality", label: tr("Locality / post office", "इलाका / डाकघर", "Locality / post office"), type: "locality", autoComplete: "address-level3", value: f.locality },
        { key: "addressLine", label: tr("House / flat no. and street", "मकान / फ़्लैट नं. और गली", "Ghar / flat no. aur street"), type: "text", autoComplete: "address-line1", maxLength: 120, placeholder: tr("e.g. 12B, Sunrise Apartments, MG Road", "जैसे 12B, सनराइज़ अपार्टमेंट, एमजी रोड", "jaise 12B, Sunrise Apartments, MG Road"), value: f.addressLine },
        { key: "city", label: tr("City / district", "शहर / ज़िला", "City / district"), type: "text", autoComplete: "address-level2", maxLength: 50, echo: "plain", value: f.city },
        { key: "state", label: tr("State", "राज्य", "State"), type: "text", autoComplete: "address-level1", maxLength: 40, value: f.state },
        { key: "occupation", label: tr("Occupation", "व्यवसाय", "Occupation"), type: "select", options: [tr("Salaried", "वेतनभोगी", "Salaried"), tr("Self-employed", "स्व-नियोजित", "Self-employed"), tr("Business owner", "व्यवसायी", "Business owner"), tr("Homemaker", "गृहिणी/गृहस्थ", "Homemaker"), tr("Retired", "सेवानिवृत्त", "Retired"), other], echo: "plain", value: f.occupation },
        { key: "annualIncome", label: tr("Annual income (₹)", "सालाना आय (₹)", "Saalana income (₹)"), type: "money", min: 100000, max: 1000000000, placeholder: "12,00,000", hint: !f.annualIncome && bandMid ? tr("Pre-filled from your earlier answer, please correct it", "पिछले जवाब से भरा गया, कृपया सही करें", "Pichhle jawab se bhara gaya, please sahi kijiye") : undefined, echo: "plain", value: f.annualIncome ?? (bandMid ? String(bandMid) : undefined) },
        { key: "existingCover", label: tr("Life cover you already have (₹)", "पहले से मौजूद जीवन कवर (₹)", "Pehle se maujood life cover (₹)"), type: "money", optional: true, max: 1000000000, placeholder: "0", value: f.existingCover },
      ],
    },
    {
      title: tr("Nominee", "नॉमिनी", "Nominee"),
      fields: [
        { key: "nomineeName", label: tr("Nominee's full name", "नॉमिनी का पूरा नाम", "Nominee ka poora naam"), type: "text", autoComplete: "off", maxLength: 60, pattern: NAME, error: nameErr, echo: "plain", value: f.nomineeName },
        { key: "nomineeRelation", label: tr("Relationship", "संबंध", "Rishta"), type: "select", options: [tr("Spouse", "जीवनसाथी", "Spouse"), tr("Child", "संतान", "Child"), tr("Parent", "माता/पिता", "Parent"), tr("Sibling", "भाई/बहन", "Sibling")], echo: "plain", value: f.nomineeRelation },
        { key: "nomineeDob", label: tr("Nominee's date of birth", "नॉमिनी की जन्म तिथि", "Nominee ki date of birth"), type: "date", min: 0, max: 100, value: f.nomineeDob },
        { key: "appointeeName", label: tr("Appointee's full name (nominee is under 18)", "अभिभावक/नियुक्त व्यक्ति का नाम (नॉमिनी 18 से कम)", "Appointee ka naam (nominee 18 se kam)"), type: "text", maxLength: 60, pattern: NAME, error: nameErr, hint: tr("An adult who manages the money until the nominee turns 18", "एक वयस्क जो नॉमिनी के 18 का होने तक राशि संभालेगा", "Ek adult jo nominee ke 18 ka hone tak paisa sambhalega"), showIf: { key: "nomineeDob", minor: true }, value: f.appointeeName },
        { key: "appointeeRelation", label: tr("Appointee's relationship to the nominee", "नॉमिनी से नियुक्त व्यक्ति का संबंध", "Nominee se appointee ka rishta"), type: "select", options: [tr("Parent", "माता/पिता", "Parent"), tr("Grandparent", "दादा-दादी/नाना-नानी", "Grandparent"), tr("Sibling", "भाई/बहन", "Sibling"), other], showIf: { key: "nomineeDob", minor: true }, value: f.appointeeRelation },
      ],
    },
    {
      title: tr("Health and lifestyle", "स्वास्थ्य और जीवनशैली", "Health aur lifestyle"),
      fields: [
        { key: "height", label: tr("Height", "लंबाई", "Height"), type: "height", min: 100, max: 230, error: tr("Height should be between 100 and 230 cm", "लंबाई 100 से 230 सेमी के बीच होनी चाहिए", "Height 100 se 230 cm ke beech honi chahiye"), value: f.height },
        { key: "weight", label: tr("Weight (kg)", "वज़न (किग्रा)", "Weight (kg)"), type: "number", maxLength: 5, min: 30, max: 200, placeholder: "70", error: tr("Weight should be between 30 and 200 kg", "वज़न 30 से 200 किग्रा के बीच होना चाहिए", "Weight 30 se 200 kg ke beech hona chahiye"), value: f.weight },
        { key: "conditions", label: tr("Any ongoing medical condition?", "कोई चल रही बीमारी?", "Koi chal rahi bimari?"), type: "multi", exclusive: tr("None", "कोई नहीं", "Koi nahi"), options: [tr("None", "कोई नहीं", "Koi nahi"), tr("Diabetes", "मधुमेह", "Diabetes"), tr("Blood pressure", "रक्तचाप", "Blood pressure"), tr("Heart condition", "हृदय रोग", "Heart condition"), other], value: f.conditions },
        { key: "conditionsOther", label: tr("Tell us which condition", "कौन-सी बीमारी, बताइए", "Kaunsi bimari, bataiye"), type: "text", maxLength: 100, showIf: { key: "conditions", includes: other }, value: f.conditionsOther },
        { key: "alcohol", label: tr("Alcohol", "शराब", "Alcohol"), type: "select", options: [tr("Never", "कभी नहीं", "Kabhi nahi"), tr("Occasionally", "कभी-कभी", "Kabhi-kabhi"), tr("Regularly", "नियमित", "Regularly")], value: f.alcohol },
      ],
    },
  ];
}

export async function* collect(s: Session, lang: Lang, data: Record<string, unknown>, fresh = false, quiet = false): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  const steps = formSteps(lang, s);
  if (data.form) {
    Object.assign(s.draft.fields, data.form as Record<string, string>);
    s.draft.version += 1;
    s.formStep += 1;
    s.draft.progress = Math.round((s.formStep / (steps.length + 2)) * 100);
    if (s.mobile) db.drafts.set(s.mobile, { ...s.draft, step: "collect" });
    yield* step("sv", T(lang, STEP.save), 350);
  } else if (data.editSection) {
    s.formStep = Number(data.editSection);
  }
  if (s.formStep >= steps.length) {
    s.state = "documents";
    yield* documents(s, lang, {});
    return;
  }
  const st = steps[s.formStep];
  if (!quiet && (!fresh || s.formStep > 0)) {
    const lines = [
      tr("Let's start with a few personal details.", "कुछ व्यक्तिगत जानकारी से शुरू करते हैं।", "Kuch personal details se shuru karte hain."),
      tr("Thanks. Now your address and work.", "धन्यवाद। अब पता और काम।", "Thanks. Ab address aur kaam."),
      tr("Who should receive the money if something happens to you?", "आपके न रहने पर राशि किसे मिले?", "Aapke na rehne par raashi kise mile?"),
      tr("Last step: a few health questions. Honest answers protect your claim later.", "आख़िरी चरण: कुछ स्वास्थ्य सवाल। सही जवाब बाद में आपके क्लेम को सुरक्षित रखते हैं।", "Aakhri step: kuch health sawaal. Sahi jawab baad mein aapke claim ko safe rakhte hain."),
    ];
    yield* say(lines[s.formStep]);
  }
  yield { type: "widget", widget: { kind: "form", id: newId("form"), step: s.formStep + 1, total: steps.length, title: st.title, fields: st.fields } };
}

// ---------------------------------------------------------------------------
// Documents

export async function* documents(s: Session, lang: Lang, data: Record<string, unknown>): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  const f = s.draft.fields;
  if (data.uploadId) {
    yield* step("r", T(lang, STEP.read), 1100);
    const docType = String(data.docType);
    s.uploads.push(String(data.uploadId));
    const real = agentHooks.extract ? await agentHooks.extract(String(data.uploadId), docType === "id" ? "id" : "income", lang).catch((e) => {
      console.error("extract failed", e);
      return null;
    }) : null;
    if (real?.retry) {
      // Never fall back to made-up values for an upload the extractor rejected: ask for another one.
      const want = docType === "id"
        ? tr("a PAN or Aadhaar card", "PAN या आधार कार्ड", "PAN ya Aadhaar card")
        : tr("a salary slip, Form 16 or bank statement", "वेतन पर्ची, फ़ॉर्म 16 या बैंक स्टेटमेंट", "salary slip, Form 16 ya bank statement");
      yield* say(real.retry === "reupload"
        ? tr(`We couldn't read some details clearly. Please upload a sharper photo of ${want}, flat and in good light.`, `कुछ जानकारी साफ़ नहीं पढ़ी जा सकी। कृपया ${want} की साफ़ फ़ोटो, सीधी और अच्छी रोशनी में, फिर से अपलोड करें।`, `Kuch details saaf nahi padhi ja saki. ${want} ki saaf photo, seedhi aur achhi roshni mein, phir se upload kijiye.`)
        : real.retry === "wrong_type"
          ? tr(`This looks like a ${real.label}, which we can't use here. Please upload ${want}.`, `यह ${real.label} लगता है, जो यहाँ नहीं चलेगा। कृपया ${want} अपलोड करें।`, `Yeh ${real.label} lagta hai, jo yahan nahi chalega. ${want} upload kijiye.`)
          : tr(`This doesn't look like an ID or income document. Please upload ${want}.`, `यह ID या आय का दस्तावेज़ नहीं लगता। कृपया ${want} अपलोड करें।`, `Yeh ID ya income document nahi lagta. ${want} upload kijiye.`));
      yield { type: "widget", widget: { kind: "upload", id: newId("up"), docType: docType === "id" ? "id" : "income", title: docType === "id" ? tr("Photo ID", "फ़ोटो ID", "Photo ID") : tr("Income proof", "आय प्रमाण", "Income proof"), applicationId: data.applicationId ? String(data.applicationId) : undefined } };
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
          key: x.key, label: x.label || LABELS[x.key] || x.key, value: x.value, confidence: x.confidence,
          mismatch: (x.key === "annualIncome" ? moneyOff : differs)
            ? tr(`You entered ${mine}. Which is right?`, `आपने ${mine} भरा था। कौन-सा सही है?`, `Aapne ${mine} bhara tha. Kaunsa sahi hai?`)
            : undefined,
          customer_value: mine ?? "",
        };
      });
      s.docs = s.docs.filter((d) => d.doc_type !== docType);
      s.docs.push({ doc_type: docType, label: real.label, filename: String(data.fileName ?? ""), extracted: shown.map(({ mismatch: _m, ...x }) => ({ ...x, label: LABELS[x.key] ?? x.label })) });
      yield* say(real.warnings.length
        ? tr(`We read your document, with a note: ${real.warnings[0]} Please check every value.`, `दस्तावेज़ पढ़ लिया, एक बात: ${real.warnings[0]} कृपया हर जानकारी जाँचें।`, `Document padh liya, ek baat: ${real.warnings[0]} Har value check kar lijiye.`)
        : tr("Here's what we read from your document. Please check and fix anything that's wrong.", "आपके दस्तावेज़ से यह जानकारी पढ़ी गई। कृपया जाँचें और जो ग़लत हो उसे ठीक करें।", "Aapke document se yeh details padhi gayi. Check kijiye aur jo galat ho use theek kijiye."));
      yield { type: "widget", widget: { kind: "extracted", id: newId("ext"), docLabel: real.label, fields: shown.map(({ customer_value: _c, ...x }) => x) } };
      s.draft.step = docType === "id" ? "doc-id" : "doc-income";
      return;
    }
    if (docType === "id") {
      const extractedDob = s.dob ?? "1990-01-01";
      yield* say(tr("Here's what we read from your ID. Please check and fix anything that's wrong.", "आपकी ID से यह जानकारी पढ़ी गई। कृपया जाँचें और जो ग़लत हो उसे ठीक करें।", "Aapki ID se yeh details padhi gayi. Check kijiye aur jo galat ho use theek kijiye."));
      const idFields = [
        { key: "fullName", label: tr("Name", "नाम", "Naam"), value: (f.fullName || "Customer").toUpperCase(), confidence: 0.97 },
        { key: "pan", label: "PAN", value: f.pan || "ABCDE1234F", confidence: 0.94 },
        { key: "dob", label: tr("Date of birth", "जन्म तिथि", "Date of birth"), value: extractedDob, confidence: 0.88 },
      ];
      s.docs = s.docs.filter((d) => d.doc_type !== "id");
      s.docs.push({ doc_type: "id", label: "PAN card (synthetic)", filename: String(data.fileName ?? ""), extracted: idFields.map((x) => ({
        ...x, label: { fullName: "Name", pan: "PAN", dob: "Date of birth" }[x.key] ?? x.key,
        customer_value: x.key === "fullName" ? (f.fullName ?? "").toUpperCase() : x.key === "dob" ? (f.dob || s.dob || "") : (f.pan ?? ""),
      })) });
      yield { type: "widget", widget: { kind: "extracted", id: newId("ext"), docLabel: tr("PAN card (synthetic)", "PAN कार्ड (सिंथेटिक)", "PAN card (synthetic)"), fields: idFields } };
      s.draft.step = "doc-id";
    } else {
      const stated = Number(f.annualIncome || 0);
      const read = stated ? Math.round(stated * 0.82 / 1000) * 1000 : 840000;
      const mismatch = stated && Math.abs(read - stated) / stated > 0.1
        ? tr(`You mentioned ${inrExact(stated)}. Which is right?`, `आपने ${inrExact(stated)} बताया था। कौन-सा सही है?`, `Aapne ${inrExact(stated)} bataya tha. Kaunsa sahi hai?`)
        : undefined;
      yield* say(tr("And from your income proof:", "और आपके आय प्रमाण से:", "Aur aapke income proof se:"));
      s.docs = s.docs.filter((d) => d.doc_type !== "income");
      s.docs.push({ doc_type: "income", label: "Salary slip (synthetic)", filename: String(data.fileName ?? ""), extracted: [
        { key: "employer", label: "Employer", value: "Acme Tech Pvt Ltd", confidence: 0.91, customer_value: f.employer ?? "" },
        { key: "annualIncome", label: "Annual income", value: String(read), confidence: 0.79, customer_value: f.annualIncome ?? "" },
      ] });
      yield { type: "widget", widget: { kind: "extracted", id: newId("ext"), docLabel: tr("Salary slip (synthetic)", "वेतन पर्ची (सिंथेटिक)", "Salary slip (synthetic)"), fields: [
        { key: "employer", label: tr("Employer", "नियोक्ता", "Employer"), value: "Acme Tech Pvt Ltd", confidence: 0.91 },
        { key: "annualIncome", label: tr("Annual income (₹)", "सालाना आय (₹)", "Saalana income (₹)"), value: String(read), confidence: 0.79, mismatch },
      ] } };
      s.draft.step = "doc-income";
    }
    return;
  }
  if (data.extracted) {
    Object.assign(s.draft.fields, data.extracted as Record<string, string>);
    s.draft.version += 1;
    if (s.draft.step === "doc-id") {
      yield* say(tr("Thanks. Now your income proof, such as a salary slip or ITR.", "धन्यवाद। अब आय प्रमाण, जैसे वेतन पर्ची या ITR।", "Thanks. Ab income proof, jaise salary slip ya ITR."));
      yield { type: "widget", widget: { kind: "upload", id: newId("up"), docType: "income", title: tr("Income proof", "आय प्रमाण", "Income proof") } };
      return;
    }
    s.state = "review";
    yield* review(s, lang, {});
    return;
  }
  yield* say(tr("Almost there. Please upload a photo ID, like a PAN card. Use a synthetic sample, not a real document.", "लगभग पूरा। कृपया फ़ोटो ID, जैसे PAN कार्ड, अपलोड करें। असली नहीं, सिंथेटिक नमूना इस्तेमाल करें।", "Bas thoda sa aur. Photo ID, jaise PAN card, upload kijiye. Asli nahi, synthetic sample use kijiye."));
  yield { type: "widget", widget: { kind: "upload", id: newId("up"), docType: "id", title: tr("Photo ID", "फ़ोटो ID", "Photo ID") } };
}

// ---------------------------------------------------------------------------
// Review and submit (guarded by a single-use confirmation token)

export async function* review(s: Session, lang: Lang, data: Record<string, unknown>): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  if (data.editSection !== undefined) {
    s.state = "collect";
    s.formStep = Number(data.editSection);
    yield* collect(s, lang, {}, true);
    return;
  }
  if (data.confirmToken) {
    const tok = String(data.confirmToken);
    const v = s.confirmTokens.get(tok);
    if (v === undefined || s.usedTokens.has(tok) || v !== s.draft.version) {
      yield { type: "avatar", mood: "concerned" };
      yield* say(v !== undefined && v !== s.draft.version
        ? tr("The details changed after review, so please look them over once more.", "समीक्षा के बाद जानकारी बदली है, कृपया एक बार फिर देख लें।", "Review ke baad details badli hain, ek baar phir dekh lijiye.")
        : tr("To submit, please tick the declaration and tap Confirm and submit on the review card. Only you can take this step.", "जमा करने के लिए, समीक्षा कार्ड पर घोषणा पर टिक करके 'पुष्टि करके जमा करें' दबाएँ। यह कदम केवल आप ही उठा सकते हैं।", "Submit karne ke liye review card par declaration tick karke 'Confirm karke submit karein' dabaiye. Yeh step sirf aap hi le sakte hain."));
      yield { type: "widget", widget: reviewWidget(s, lang) };
      return;
    }
    s.usedTokens.add(tok);
    if (!(yield* submitDraft(s, lang))) s.usedTokens.delete(tok);
    return;
  }
  yield* say(tr("Please review everything once. You can edit any section before submitting.", "कृपया सब कुछ एक बार देख लें। जमा करने से पहले कोई भी हिस्सा बदल सकते हैं।", "Ek baar sab kuch dekh lijiye. Submit karne se pehle koi bhi section badal sakte hain."));
  yield { type: "widget", widget: reviewWidget(s, lang) };
}

// Create the application from the reviewed draft. Used by the review card (mock agent) and by the
// Sarvam agent's submit_application tool once consent for the current draft version is recorded.
export async function* submitDraft(s: Session, lang: Lang): AsyncGenerator<Out, boolean> {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  yield* step("sb", T(lang, STEP.submit), 900);
  const p = byId(s.draft.productId!)!;
  let app: Application;
  if (backendEnabled()) {
    try {
      app = await submitApplication({
        mobile: s.mobile!, lang, sessionId: s.id, productId: p.id, cover: s.draft.cover ?? 0, term: s.draft.term ?? 0,
        premium: s.draft.premium ?? 0, riders: s.draft.riders,
        fields: { ...s.draft.fields, dob: s.draft.fields.dob || s.dob || "", tobacco: s.smoker ? "yes" : "no" },
        docs: s.docs,
      }, s.toolLog);
    } catch (e) {
      console.error("submit failed", e);
      yield { type: "avatar", mood: "concerned" };
      yield* say(tr(
        "Sorry, we couldn't submit just now. Nothing was lost. Please try Confirm and submit again in a moment.",
        "माफ़ कीजिए, अभी जमा नहीं हो सका। कुछ भी खोया नहीं है। कृपया थोड़ी देर में फिर से 'पुष्टि करके जमा करें' दबाएँ।",
        "Sorry, abhi submit nahi ho paya. Kuch bhi khoya nahi hai. Thodi der mein phir se 'Confirm karke submit karein' dabaiye.",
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
    `Ho gaya! Aapki application ${id} submit ho gayi hai. SBI Life underwriter aam taur par 2 working days mein ise dekhenge. Neeche se proposal form download kijiye aur kabhi bhi yahan status dekhiye.`,
  ));
  yield { type: "widget", widget: { ...trackerFor(app, lang), celebrate: true } };
  return true;
}

export function reviewWidget(s: Session, lang: Lang): Widget {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  const f = s.draft.fields;
  const p = byId(s.draft.productId!)!;
  return {
    kind: "review", id: newId("rev"), draftVersion: s.draft.version,
    declaration: tr(
      "I confirm the information is true and complete, and I have read the product's key features. I understand the premium shown is indicative until underwriting.",
      "मैं पुष्टि करता/करती हूँ कि जानकारी सही और पूरी है, और मैंने प्रोडक्ट की मुख्य विशेषताएँ पढ़ ली हैं। दिखाया गया प्रीमियम अंडरराइटिंग तक अनुमानित है।",
      "Main confirm karta/karti hoon ki jaankari sahi aur poori hai, aur maine product ke key features padh liye hain. Dikhaya gaya premium underwriting tak indicative hai.",
    ),
    sections: [
      { id: "plan", title: tr("Plan", "प्लान", "Plan"), rows: [
        { label: tr("Product", "प्रोडक्ट", "Product"), value: p.name },
        { label: tr("Cover", "कवर", "Cover"), value: inr(s.draft.cover ?? 0) },
        { label: tr("Term", "अवधि", "Term"), value: `${s.draft.term} ${tr("years", "वर्ष", "saal")}` },
        { label: tr("Indicative premium", "अनुमानित प्रीमियम", "Indicative premium"), value: `${inrExact(s.draft.premium ?? 0)} / ${tr("year", "वर्ष", "saal")}` },
      ] },
      { id: "0", title: tr("Personal", "व्यक्तिगत", "Personal"), rows: [
        { label: tr("Name", "नाम", "Naam"), value: f.fullName ?? "-" }, { label: "PAN", value: f.pan ?? "-" }, { label: "Email", value: f.email ?? "-" },
      ] },
      { id: "1", title: tr("Address and work", "पता और काम", "Address aur kaam"), rows: [
        { label: tr("Address", "पता", "Address"), value: [f.addressLine, f.locality, f.city, f.state, f.pincode].filter(Boolean).join(", ") || "-" },
        { label: tr("Occupation", "व्यवसाय", "Occupation"), value: f.occupation ?? "-" },
        { label: tr("Annual income", "सालाना आय", "Saalana income"), value: f.annualIncome ? inrExact(Number(f.annualIncome)) : "-" },
      ] },
      { id: "2", title: tr("Nominee", "नॉमिनी", "Nominee"), rows: [
        { label: tr("Name", "नाम", "Naam"), value: f.nomineeName ?? "-" }, { label: tr("Relationship", "संबंध", "Rishta"), value: f.nomineeRelation ?? "-" },
        { label: tr("Date of birth", "जन्म तिथि", "Date of birth"), value: f.nomineeDob ? fmtDate(f.nomineeDob) : "-" },
        ...(f.appointeeName ? [{ label: tr("Appointee", "नियुक्त व्यक्ति", "Appointee"), value: `${f.appointeeName} (${f.appointeeRelation ?? "-"})` }] : []),
      ] },
      { id: "3", title: tr("Health", "स्वास्थ्य", "Health"), rows: [
        { label: tr("Height / weight", "लंबाई / वज़न", "Height / weight"), value: `${f.height ?? "-"} cm / ${f.weight ?? "-"} kg` },
        { label: tr("Conditions", "बीमारियाँ", "Conditions"), value: [f.conditions, f.conditionsOther].filter(Boolean).join(": ") || "-" },
        { label: tr("Tobacco", "तंबाकू", "Tobacco"), value: s.smoker ? tr("Yes", "हाँ", "Haan") : tr("No", "नहीं", "Nahi") },
      ] },
    ],
  };
}

// ---------------------------------------------------------------------------
// Status

export function trackerFor(app: Application, lang: Lang): Extract<Widget, { kind: "tracker" }> {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  const at = (st: string) => app.history.find((h) => h.status === st)?.at;
  const decided = app.status === "APPROVED" || app.status === "REJECTED";
  return {
    kind: "tracker", id: newId("trk"), applicationId: app.id, product: app.productName, pdfUrl: `/api/pdf/${app.id}`,
    stages: [
      { label: tr("Submitted", "जमा", "Submitted"), state: "done", date: at("SUBMITTED") },
      { label: tr("Under review", "समीक्षा में", "Review mein"), state: decided ? "done" : app.status === "NEEDS_INFO" ? "done" : "current", date: at("UNDER_REVIEW") },
      ...(app.status === "NEEDS_INFO" || at("NEEDS_INFO")
        ? [{ label: tr("More information needed", "और जानकारी चाहिए", "Aur jaankari chahiye"), state: (app.status === "NEEDS_INFO" ? "current" : "done") as "current" | "done", date: at("NEEDS_INFO") }]
        : []),
      app.status === "REJECTED"
        ? { label: tr("Not approved", "स्वीकृत नहीं", "Approve nahi hua"), state: "rejected", date: at("REJECTED") }
        : { label: tr("Approved", "स्वीकृत", "Approved"), state: app.status === "APPROVED" ? "done" : "todo", date: at("APPROVED") },
      { label: tr("Policy issued", "पॉलिसी जारी", "Policy issued"), state: app.status === "APPROVED" ? "current" : "todo" },
    ],
    next: {
      NEEDS_INFO: app.infoRequest?.message ?? tr("The underwriter needs a little more information. You can share it right here.", "अंडरराइटर को थोड़ी और जानकारी चाहिए। आप इसे यहीं भेज सकते हैं।", "Ab underwriter ko thodi aur jaankari chahiye. Aap ise yahin bhej sakte hain."),
      SUBMITTED: tr("An underwriter picks it up shortly. Nothing is needed from you right now.", "अंडरराइटर जल्द ही इसे देखेंगे। अभी आपको कुछ नहीं करना है।", "Underwriter jaldi hi ise dekhenge. Abhi aapko kuch nahi karna hai."),
      UNDER_REVIEW: tr("An underwriter is checking your health answers and income against the cover. This usually takes up to 2 working days. If anything is missing, we'll ask you here.", "अंडरराइटर आपके स्वास्थ्य जवाब और आय को कवर के हिसाब से जाँच रहे हैं। आमतौर पर 2 कार्य-दिवस लगते हैं। कुछ कमी हुई तो यहीं पूछेंगे।", "Underwriter aapke health answers aur income ko cover ke hisaab se check kar rahe hain. Aam taur par 2 working days lagte hain. Kuch missing hua toh yahin poochenge."),
      APPROVED: tr("Pay the first premium to start your cover. Your policy document follows by email.", "कवर शुरू करने के लिए पहला प्रीमियम भरें। पॉलिसी दस्तावेज़ ईमेल पर आएगा।", "Cover shuru karne ke liye pehla premium bhariye. Policy document email par aayega."),
      REJECTED: tr("An advisor can explain the decision and suggest other options, such as a lower cover.", "सलाहकार निर्णय समझा सकते हैं और दूसरे विकल्प, जैसे कम कवर, सुझा सकते हैं।", "Advisor decision samjha sakte hain aur doosre options, jaise kam cover, suggest kar sakte hain."),
    }[app.status],
  };
}

export function infoUploadWidget(app: Application, lang: Lang): Widget {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  return { kind: "upload", id: newId("info"), docType: "info", applicationId: app.id, title: tr("Share the requested document", "माँगा गया दस्तावेज़ भेजें", "Maanga gaya document bhejiye") };
}

async function* infoReply(s: Session, lang: Lang, appId: string, fileName: string): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  yield* step("r", T(lang, STEP.read), 900);
  if (!backendEnabled() || !s.mobile) {
    yield* say(tr("Thanks, we've got it.", "धन्यवाद, मिल गया।", "Thanks, mil gaya."));
    return;
  }
  try {
    const app = await answerInfoRequest(appId, s.mobile, { doc_type: "other", label: "Document shared in chat (synthetic)", filename: fileName, extracted: [] }, "Uploaded in chat", s.toolLog);
    yield { type: "avatar", mood: "happy" };
    yield* say(tr(
      "Thank you! It's with the underwriter now. We'll tell you here as soon as there's a decision.",
      "धन्यवाद! यह अब अंडरराइटर के पास है। निर्णय होते ही हम यहीं बताएँगे।",
      "Shukriya! Yeh ab underwriter ke paas hai. Decision hote hi hum yahin batayenge.",
    ));
    yield { type: "widget", widget: trackerFor(app, lang) };
  } catch (e) {
    console.error("info reply failed", e);
    yield { type: "avatar", mood: "concerned" };
    yield* say(tr("Sorry, that didn't go through. Please try uploading again.", "माफ़ कीजिए, यह नहीं पहुँचा। कृपया फिर से अपलोड करें।", "Sorry, yeh nahi pahuncha. Phir se upload kijiye."));
  }
}

export function trackerChips(lang: Lang): Widget {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  return chips([
    [tr("What is underwriting?", "अंडरराइटिंग क्या है?", "Underwriting kya hai?"), "faq:underwriting"],
    [tr("Talk to a human", "किसी व्यक्ति से बात करें", "Insaan se baat karein"), "human"],
    [tr("Explore more plans", "और प्लान देखें", "Aur plans dekhein"), "newPlan"],
  ]);
}

export async function* status(s: Session, lang: Lang, text: string, data: Record<string, unknown>): AsyncGenerator<Out> {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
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
      "Zaroor. Mobile number verify kijiye, ya application ID aur date of birth se dekhiye.",
    ));
    s.intent = "status";
    return;
  }
  yield* step("s", T(lang, STEP.status), 650);
  const apps = backendEnabled() ? await listApplications(s.mobile!, s.toolLog) : appsFor(s.mobile!);
  s.state = "submitted";
  s.outcome = s.outcome ?? "status_check";
  if (!apps.length) {
    yield* say(tr("There's no application on this number yet. Would you like to explore plans?", "इस नंबर पर अभी कोई आवेदन नहीं है। क्या प्लान देखना चाहेंगे?", "Is number par abhi koi application nahi hai. Kya plans dekhna chahenge?"));
    yield { type: "widget", widget: chips([[tr("Explore plans", "प्लान देखें", "Plans dekhein"), "explore"]]) };
    s.state = "discover";
    return;
  }
  for (const app of apps) {
    const line = {
      SUBMITTED: tr("has been received.", "प्राप्त हो गया है।", "receive ho gayi hai."),
      UNDER_REVIEW: tr("is with an SBI Life underwriter. Decisions usually take up to 2 working days.", "SBI Life अंडरराइटर के पास है। निर्णय में आमतौर पर 2 कार्य-दिवस लगते हैं।", "SBI Life underwriter ke paas hai. Decision mein aam taur par 2 working days lagte hain."),
      APPROVED: tr("is approved! Next: pay the first premium and your policy will be issued.", "स्वीकृत हो गया है! अगला कदम: पहला प्रीमियम भरें, फिर पॉलिसी जारी होगी।", "approve ho gayi hai! Agla step: pehla premium bhariye, phir policy issue hogi."),
      NEEDS_INFO: tr("needs a little more information from you.", "के लिए आपसे थोड़ी और जानकारी चाहिए।", "ke liye aapse thodi aur jaankari chahiye."),
      REJECTED: tr(`could not be approved. Reason: ${app.customerReason ?? "see the letter sent to you"}. An advisor can talk you through options.`, `स्वीकृत नहीं हो सका। कारण: ${app.customerReason ?? "भेजा गया पत्र देखें"}। सलाहकार विकल्प समझा सकते हैं।`, `approve nahi ho payi. Kaaran: ${app.customerReason ?? "bheja gaya letter dekhiye"}. Advisor options samjha sakte hain.`),
    }[app.status];
    if (app.status === "APPROVED") yield { type: "avatar", mood: "happy" };
    const staffNote = app.status !== "UNDER_REVIEW" && app.status !== "SUBMITTED" ? app.lastMessage : null;
    yield* say(staffNote ? `${staffNote} ` : `${app.productName.replace("SBI Life ", "")} (${app.id}) ${line} `);
    yield { type: "widget", widget: trackerFor(app, lang) };
    if (app.status === "NEEDS_INFO") yield { type: "widget", widget: infoUploadWidget(app, lang) };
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
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  if (!text) {
    yield* say(tr("How else can Disha help?", "और किस तरह मदद करें?", "Aur kis tarah madad karein?"));
    return;
  }
  if (/crypto|bitcoin|share market|stock|mutual fund|\bfd\b|fixed deposit|gold|property|loan/i.test(text)) {
    yield* step("u", T(lang, STEP.understand), 400);
    yield* say(tr(
      "That's outside what Disha can advise on. Disha only covers SBI Life insurance plans. If you want growth linked to markets within life insurance, a ULIP is one option to explore.",
      "यह दिशा के दायरे से बाहर है। यहाँ केवल SBI Life बीमा प्लान की जानकारी मिलती है। अगर जीवन बीमा के साथ बाज़ार से जुड़ी बढ़त चाहिए, तो यूलिप एक विकल्प है।",
      "Yeh Disha ke daayre se bahar hai. Yahan sirf SBI Life insurance plans ki jaankari milti hai. Agar life insurance ke saath market-linked growth chahiye, toh ULIP ek option hai.",
    ));
    yield { type: "widget", widget: chips([[tr("Show ULIP options", "यूलिप विकल्प दिखाएँ", "ULIP options dikhayein"), "savings"], [tr("Talk to a human", "मानव सलाहकार से बात करें", "Human advisor se baat karein"), "human"]]) };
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
  yield { type: "widget", widget: chips([[tr("Talk to a human", "मानव सलाहकार से बात करें", "Human advisor se baat karein"), "human"], [tr("Ask something else", "कुछ और पूछें", "Kuch aur poochein"), "other"]]) };
}

export { PRODUCTS };
