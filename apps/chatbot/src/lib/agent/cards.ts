import type { Lang, PlanCardData, Widget } from "../types";
import type { Session } from "../store";
import { COMPARE_ROWS, RIDERS, ridersFor, annuityPayouts, byId, forGoal, indicativePremium, lk, sourceFor, type Goal } from "../products";
import { T } from "./copy";
import { ageFrom, inr, inrExact } from "../format";
import { planDefaults, suggestedCover } from "./mock-agent";

// Pure card builders: session + ids in, one widget out. The live agent's UI tools and the mock agent both use
// them, so a card's numbers always come from the catalogue and the customer's saved needs, never from the model.

let n = 0;
const newId = (k: string) => `${k}-${Date.now().toString(36)}-${(n++).toString(36)}`;
type Product = NonNullable<ReturnType<typeof byId>>;

function why(p: Product, age: number, lang: Lang): string {
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  const m: Record<string, string> = {
    "smart-shield-plus": tr(`At ${age}, a pure term plan gives the highest cover for the lowest premium.`, `${age} की उम्र में शुद्ध टर्म प्लान सबसे कम प्रीमियम में सबसे बड़ा कवर देता है।`, `${age} ki age mein pure term plan sabse kam premium mein sabse bada cover deta hai.`, `${age} व्या वर्षी शुद्ध टर्म प्लॅन सर्वात कमी प्रीमियममध्ये सर्वात मोठे कव्हर देतो.`, `${age} வயதில், தூய டேர்ம் திட்டம் குறைந்த பிரீமியத்தில் அதிக காப்பீடு தரும்.`),
    "eshield-insta": tr("If you'd like your premiums back at the end, the Return of Premium option does that, at a higher cost.", "अगर अंत में प्रीमियम वापस चाहिए, तो रिटर्न ऑफ़ प्रीमियम विकल्प यह देता है, थोड़ी ज़्यादा लागत पर।", "Agar end mein premium wapas chahiye, toh Return of Premium option yeh deta hai, thodi zyada cost par.", "शेवटी प्रीमियम परत हवे असतील, तर रिटर्न ऑफ प्रीमियम पर्याय ते देतो, थोड्या जास्त खर्चात.", "இறுதியில் பிரீமியம் திரும்ப வேண்டுமென்றால், ரிட்டர்ன் ஆஃப் பிரீமியம் தேர்வு அதைத் தரும், சற்று அதிகச் செலவில்."),
    "smart-platina-plus": tr("Guaranteed income with no market risk suits a steady, predictable goal.", "बिना बाज़ार जोखिम के गारंटीड आय, तय लक्ष्य के लिए सही।", "Bina market risk ke guaranteed income, fixed goal ke liye sahi.", "बाजार जोखमीशिवाय हमखास उत्पन्न, ठरलेल्या उद्दिष्टासाठी योग्य.", "சந்தை அபாயமின்றி உறுதியான வருமானம், நிலையான இலக்குக்கு ஏற்றது."),
    "ewealth-plus": tr("If you can stay invested 10+ years and accept market ups and downs, growth can be higher.", "अगर आप 10+ साल निवेशित रह सकें और बाज़ार के उतार-चढ़ाव स्वीकार हों, तो बढ़त ज़्यादा हो सकती है।", "Agar aap 10+ saal invested reh sakein aur market ke utaar-chadhaav theek hain, toh growth zyada ho sakti hai.", "तुम्ही 10+ वर्षे गुंतवणूक ठेवू शकत असाल आणि बाजारातील चढ-उतार चालत असतील, तर वाढ जास्त होऊ शकते.", "10+ ஆண்டுகள் முதலீட்டில் இருக்க முடிந்து, சந்தை ஏற்ற இறக்கங்கள் சரியென்றால், வளர்ச்சி அதிகமாக இருக்கலாம்."),
    "smart-platina-young-achiever": tr("Guaranteed payouts timed to education milestones, and premiums are waived if something happens to you.", "पढ़ाई के पड़ावों पर गारंटीड भुगतान, और आपके न रहने पर प्रीमियम माफ़।", "Padhai ke milestones par guaranteed payouts, aur aapke na rehne par premium maaf.", "शिक्षणाच्या टप्प्यांवर हमखास रक्कम, आणि तुमच्या पश्चात प्रीमियम माफ.", "கல்வி நிலைகளுக்கு ஏற்ற உறுதியான தொகைகள், உங்களுக்கு ஏதாவது நேர்ந்தால் பிரீமியம் தள்ளுபடி."),
    "smart-scholar-plus": tr("Market-linked growth for a longer horizon, with the same premium waiver protection.", "लंबी अवधि के लिए बाज़ार से जुड़ी बढ़त, उसी प्रीमियम माफ़ी सुरक्षा के साथ।", "Lambi avadhi ke liye market-linked growth, wahi premium waiver suraksha ke saath.", "दीर्घ मुदतीसाठी बाजाराशी जोडलेली वाढ, त्याच प्रीमियम माफी संरक्षणासह.", "நீண்ட காலத்துக்குச் சந்தையுடன் இணைந்த வளர்ச்சி, அதே பிரீமியம் தள்ளுபடி பாதுகாப்புடன்."),
    "smart-annuity-plus": tr("Locks in a guaranteed income for life, starting now or later.", "जीवन भर की गारंटीड आय तय करता है, अभी या बाद में शुरू।", "Zindagi bhar ki guaranteed income lock karta hai, abhi ya baad mein shuru.", "आयुष्यभरासाठी हमखास उत्पन्न ठरवतो, आत्ता किंवा नंतर सुरू.", "வாழ்நாள் முழுவதும் உறுதியான வருமானத்தை உறுதிசெய்கிறது, இப்போது அல்லது பின்னர் தொடங்கலாம்."),
    "retire-smart-plus": tr(`With ${Math.max(0, 60 - age)} years to 60, market-linked growth can build a bigger corpus.`, `60 तक ${Math.max(0, 60 - age)} साल हैं, बाज़ार से जुड़ी बढ़त बड़ा फ़ंड बना सकती है।`, `60 tak ${Math.max(0, 60 - age)} saal hain, market-linked growth bada corpus bana sakti hai.`, `60 पर्यंत ${Math.max(0, 60 - age)} वर्षे आहेत, बाजाराशी जोडलेली वाढ मोठा निधी उभारू शकते.`, `60 வயதுக்கு இன்னும் ${Math.max(0, 60 - age)} ஆண்டுகள் உள்ளன, சந்தை இணைந்த வளர்ச்சி பெரிய நிதியை உருவாக்கலாம்.`),
  };
  return m[p.id] ?? "";
}

// The goal's plans, best fit first (the catalogue lists them in that order).
export function plansFor(goal: Goal): string[] {
  return forGoal(goal).map((p) => p.id);
}

// Best fit and at most one alternative, chosen in code from the advisor playbook's suitability rules
// (evals/journeys/advisor-playbook.md): protection first when someone depends on them and they have no cover;
// market-linked plans only for a medium or high risk appetite and a horizon of 5 years or more; the age has to be
// inside the plan's entry ages. The model explains the trade-off; it never picks the order.
export type Ranked = { best: string; alternative?: string; reasons: string[] };

export function rankPlans(s: Session, goal: Goal): Ranked | null {
  const age = s.dob ? ageFrom(s.dob) : undefined;
  const eligible = (id: string) => {
    const p = byId(id);
    return !!p && (age === undefined || (age >= p.minAge && age <= p.maxAge));
  };
  const risk = s.riskAppetite;
  const horizon = s.horizonYears;
  const marketOk = risk !== "low" && (horizon === undefined || horizon >= 5);
  const growth = risk === "high" && (horizon === undefined || horizon >= 10);
  const reasons: string[] = [];
  let order: string[];
  const dependants = !!s.family && s.family !== "none";
  if (goal !== "protection" && dependants && s.existingCover === 0 && eligible("smart-shield-plus")) {
    order = ["smart-shield-plus", goal === "child" ? "smart-platina-young-achiever" : goal === "retirement" ? "retire-smart-plus" : "ewealth-plus"];
    reasons.push("protection first: family depends on them and they have no life cover");
  } else if (goal === "protection") {
    order = ["smart-shield-plus", "eshield-insta"];
  } else if (goal === "savings") {
    order = growth ? ["ewealth-plus", "smart-platina-plus"] : ["smart-platina-plus", ...(marketOk ? ["ewealth-plus"] : [])];
    reasons.push(growth ? "high risk appetite and a long horizon: market-linked first" : "guaranteed first for a low or medium risk appetite");
  } else if (goal === "child") {
    order = growth ? ["smart-scholar-plus", "smart-platina-young-achiever"] : ["smart-platina-young-achiever", ...(marketOk ? ["smart-scholar-plus"] : [])];
  } else {
    // Retirement. Close to it: a single premium buys income now (annuity). Years away: build the money with
    // yearly premiums, market-linked if they can take risk, guaranteed (Smart Platina Plus, guaranteed income
    // after the premium term) if they cannot. An annuity needs a lump sum, so it is the alternative there.
    const nearRetirement = (age !== undefined && age >= 55) || (horizon !== undefined && horizon < 5);
    if (nearRetirement) {
      order = ["smart-annuity-plus", ...(marketOk && eligible("retire-smart-plus") ? ["retire-smart-plus"] : [])];
      reasons.push("close to retirement: guaranteed income for life from a single premium");
    } else if (!marketOk) {
      order = ["smart-platina-plus", "smart-annuity-plus"];
      reasons.push("years to retirement but low risk: guaranteed income built with yearly premiums");
    } else {
      order = ["retire-smart-plus", "smart-annuity-plus"];
      reasons.push("years to build a corpus: market-linked first");
    }
  }
  if (!marketOk && goal !== "protection") reasons.push("no market-linked plan: low risk appetite or a horizon under 5 years");
  const ids = order.filter(eligible);
  if (!ids.length) return null;
  return { best: ids[0], alternative: ids[1], reasons };
}

export function plansCard(s: Session, lang: Lang, ids: string[]): Extract<Widget, { kind: "plans" }> {
  const k = lk(lang);
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  const age = s.dob ? ageFrom(s.dob) : 30;
  const plans: PlanCardData[] = ids.map((id) => byId(id)!).filter(Boolean).map((p) => {
    const d = planDefaults(p, s);
    const yearly = indicativePremium({ productId: p.id, age, cover: d.cover, term: d.term, smoker: !!s.smoker, riders: [] });
    const monthly = Math.round((yearly / 12) * 1.04 / 10) * 10;
    if (p.kind === "annuity") {
      // A single premium buys a pension: show the pension, not a "premium a month".
      const pay = annuityPayouts(d.cover).life.monthly;
      return {
        id: p.id, name: p.name, category: p.category[k], tagline: p.tagline[k], why: why(p, age, lang), highlights: p.highlights[k], source: sourceFor(p, "Key features"),
        price: `${inrExact(pay)}${tr("/month pension", "/माह पेंशन", "/month pension", "/महिना पेन्शन", "/மாதம் ஓய்வூதியம்")}`,
        priceNote: tr(`for a one-time ${inr(d.cover, lang)}, at the sales guide's age-60 rate`, `एक बार ${inr(d.cover, lang)} पर, सेल्स गाइड की 60 वर्ष की दर से`, `ek baar ${inr(d.cover, lang)} par, sales guide ke age-60 rate se`, `एकदाच ${inr(d.cover, lang)} वर, सेल्स गाइडच्या वय 60 दराने`, `ஒருமுறை ${inr(d.cover, lang)} க்கு, விற்பனை வழிகாட்டியின் 60 வயது விகிதத்தில்`),
      };
    }
    return {
      id: p.id, name: p.name, category: p.category[k], tagline: p.tagline[k], why: why(p, age, lang), highlights: p.highlights[k], source: sourceFor(p, "Key features"),
      price: `${inrExact(monthly)}${tr("/month", "/माह", "/month", "/महिना", "/மாதம்")}`,
      priceNote: d.isTerm
        ? tr(`for ${inr(d.cover, lang)} cover till age ${age + d.term}`, `${inr(d.cover, lang)} कवर, ${age + d.term} की उम्र तक`, `${inr(d.cover, lang)} cover, ${age + d.term} ki age tak`, `${inr(d.cover, lang)} कव्हर, वयाच्या ${age + d.term} पर्यंत`, `${inr(d.cover, lang)} காப்பீடு, ${age + d.term} வயது வரை`)
        : tr(`for ${inr(d.cover, lang)} sum assured, ${d.term} years`, `${inr(d.cover, lang)} बीमा राशि, ${d.term} वर्ष`, `${inr(d.cover, lang)} sum assured, ${d.term} saal`, `${inr(d.cover, lang)} विमा रक्कम, ${d.term} वर्षे`, `${inr(d.cover, lang)} காப்பீட்டுத் தொகை, ${d.term} ஆண்டுகள்`),
    };
  });
  return { kind: "plans", id: newId("plans"), plans };
}

export function compareCard(s: Session, lang: Lang, ids: string[]): Extract<Widget, { kind: "compare" }> {
  const k = lk(lang);
  const tr = (en: string, hi: string, hinglish: string, mr?: string, ta?: string) => T(lang, { en, hi, hinglish, mr, ta });
  const list = ids.map((id) => byId(id)!).filter(Boolean);
  const age = s.dob ? ageFrom(s.dob) : 30;
  const numeric = [
    ...(s.dob ? [{ label: tr("Your indicative premium", "आपका अनुमानित प्रीमियम", "Aapka indicative premium", "तुमचा अंदाजित प्रीमियम", "உங்கள் தோராய பிரீமியம்"), values: list.map((p) => { const d = planDefaults(p, s); if (p.kind === "annuity") return `${inr(d.cover, lang)} ${tr("one-time", "एक बार", "ek baar", "एकदाच", "ஒருமுறை")}`; return `${inrExact(indicativePremium({ productId: p.id, age, cover: d.cover, term: d.term, smoker: !!s.smoker, riders: [] }))}${tr("/yr", "/वर्ष", "/yr", "/वर्ष", "/ஆண்டு")} · ${inr(d.cover, lang)}`; }) }] : []),
    { label: tr("Entry age", "प्रवेश आयु", "Entry age", "प्रवेश वय", "சேரும் வயது"), values: list.map((p) => `${p.minAge}–${p.maxAge}`) },
    { label: tr("Policy term", "पॉलिसी अवधि", "Policy term", "पॉलिसी मुदत", "பாலிசி காலம்"), values: list.map((p) => `${p.minTerm}–${p.maxTerm} ${tr("years", "वर्ष", "saal", "वर्षे", "ஆண்டுகள்")}`) },
  ];
  return {
    kind: "compare", id: newId("cmp"), title: tr("Plan comparison", "प्लान तुलना", "Plan comparison", "प्लॅन तुलना", "திட்ட ஒப்பீடு"),
    columns: list.map((p) => p.name.replace("SBI Life ", "")),
    productIds: list.map((p) => p.id),
    rows: [
      ...numeric.map((r) => ({ ...r, differs: new Set(r.values).size > 1 })),
      ...COMPARE_ROWS.map((r) => {
        const values = list.map((p) => p.compare[r.key][k]);
        return { label: r.label[k], values, differs: new Set(values).size > 1 };
      }),
    ],
  };
}

export function coverCard(s: Session, lang: Lang, productId: string): Extract<Widget, { kind: "cover" }> {
  const k = lk(lang);
  const p = byId(productId)!;
  const { age, isTerm, cover, term } = planDefaults(p, s);
  return {
    kind: "cover", id: newId("cover"), productId: p.id, productName: p.name, cover, term,
    minCover: p.minCover, maxCover: p.maxCover, minTerm: p.minTerm, maxTerm: p.maxTerm,
    age, suggested: isTerm ? suggestedCover(s) : undefined, isTerm, ...(p.kind === "annuity" ? { annuity: true } : {}),
    riders: RIDERS.filter((r) => ridersFor(p.id).includes(r.id)).map((r) => ({ id: r.id, label: r.label[k], desc: r.desc[k] })),
  };
}
