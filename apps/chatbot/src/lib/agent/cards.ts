import type { Lang, PlanCardData, Widget } from "../types";
import type { Session } from "../store";
import { COMPARE_ROWS, RIDERS, byId, forGoal, indicativePremium, lk, sourceFor, type Goal } from "../products";
import { T } from "./copy";
import { ageFrom, inr, inrExact } from "../format";
import { planDefaults, suggestedCover } from "./mock-agent";

// Pure card builders: session + ids in, one widget out. The live agent's UI tools and the mock agent both use
// them, so a card's numbers always come from the catalogue and the customer's saved needs, never from the model.

let n = 0;
const newId = (k: string) => `${k}-${Date.now().toString(36)}-${(n++).toString(36)}`;
type Product = NonNullable<ReturnType<typeof byId>>;

function why(p: Product, age: number, lang: Lang): string {
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  const m: Record<string, string> = {
    "smart-shield-plus": tr(`At ${age}, a pure term plan gives the highest cover for the lowest premium.`, `${age} की उम्र में शुद्ध टर्म प्लान सबसे कम प्रीमियम में सबसे बड़ा कवर देता है।`, `${age} ki age mein pure term plan sabse kam premium mein sabse bada cover deta hai.`),
    "eshield-insta": tr("If you'd like your premiums back at the end, the Return of Premium option does that, at a higher cost.", "अगर अंत में प्रीमियम वापस चाहिए, तो रिटर्न ऑफ़ प्रीमियम विकल्प यह देता है, थोड़ी ज़्यादा लागत पर।", "Agar end mein premium wapas chahiye, toh Return of Premium option yeh deta hai, thodi zyada cost par."),
    "smart-platina-plus": tr("Guaranteed income with no market risk suits a steady, predictable goal.", "बिना बाज़ार जोखिम के गारंटीड आय, तय लक्ष्य के लिए सही।", "Bina market risk ke guaranteed income, fixed goal ke liye sahi."),
    "ewealth-plus": tr("If you can stay invested 10+ years and accept market ups and downs, growth can be higher.", "अगर आप 10+ साल निवेशित रह सकें और बाज़ार के उतार-चढ़ाव स्वीकार हों, तो बढ़त ज़्यादा हो सकती है।", "Agar aap 10+ saal invested reh sakein aur market ke utaar-chadhaav theek hain, toh growth zyada ho sakti hai."),
    "smart-platina-young-achiever": tr("Guaranteed payouts timed to education milestones, and premiums are waived if something happens to you.", "पढ़ाई के पड़ावों पर गारंटीड भुगतान, और आपके न रहने पर प्रीमियम माफ़।", "Padhai ke milestones par guaranteed payouts, aur aapke na rehne par premium maaf."),
    "smart-scholar-plus": tr("Market-linked growth for a longer horizon, with the same premium waiver protection.", "लंबी अवधि के लिए बाज़ार से जुड़ी बढ़त, उसी प्रीमियम माफ़ी सुरक्षा के साथ।", "Lambi avadhi ke liye market-linked growth, wahi premium waiver suraksha ke saath."),
    "smart-annuity-plus": tr("Locks in a guaranteed income for life, starting now or later.", "जीवन भर की गारंटीड आय तय करता है, अभी या बाद में शुरू।", "Zindagi bhar ki guaranteed income lock karta hai, abhi ya baad mein shuru."),
    "retire-smart-plus": tr(`With ${Math.max(0, 60 - age)} years to 60, market-linked growth can build a bigger corpus.`, `60 तक ${Math.max(0, 60 - age)} साल हैं, बाज़ार से जुड़ी बढ़त बड़ा फ़ंड बना सकती है।`, `60 tak ${Math.max(0, 60 - age)} saal hain, market-linked growth bada corpus bana sakti hai.`),
  };
  return m[p.id] ?? "";
}

// The goal's plans, best fit first (the catalogue lists them in that order).
export function plansFor(goal: Goal): string[] {
  return forGoal(goal).map((p) => p.id);
}

export function plansCard(s: Session, lang: Lang, ids: string[]): Extract<Widget, { kind: "plans" }> {
  const k = lk(lang);
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  const age = s.dob ? ageFrom(s.dob) : 30;
  const plans: PlanCardData[] = ids.map((id) => byId(id)!).filter(Boolean).map((p) => {
    const d = planDefaults(p, s);
    const yearly = indicativePremium({ productId: p.id, age, cover: d.cover, term: d.term, smoker: !!s.smoker, riders: [] });
    const monthly = Math.round((yearly / 12) * 1.04 / 10) * 10;
    return {
      id: p.id, name: p.name, category: p.category[k], tagline: p.tagline[k], why: why(p, age, lang), highlights: p.highlights[k], source: sourceFor(p, "Key features"),
      price: `${inrExact(monthly)}${tr("/month", "/माह", "/month")}`,
      priceNote: d.isTerm
        ? tr(`for ${inr(d.cover)} cover till age ${age + d.term}`, `${inr(d.cover)} कवर, ${age + d.term} की उम्र तक`, `${inr(d.cover)} cover, ${age + d.term} ki age tak`)
        : tr(`for ${inr(d.cover)} sum assured, ${d.term} years`, `${inr(d.cover)} बीमा राशि, ${d.term} वर्ष`, `${inr(d.cover)} sum assured, ${d.term} saal`),
    };
  });
  return { kind: "plans", id: newId("plans"), plans };
}

export function compareCard(s: Session, lang: Lang, ids: string[]): Extract<Widget, { kind: "compare" }> {
  const k = lk(lang);
  const tr = (en: string, hi: string, hinglish: string) => T(lang, { en, hi, hinglish });
  const list = ids.map((id) => byId(id)!).filter(Boolean);
  const age = s.dob ? ageFrom(s.dob) : 30;
  const numeric = [
    ...(s.dob ? [{ label: tr("Your indicative premium", "आपका अनुमानित प्रीमियम", "Aapka indicative premium"), values: list.map((p) => { const d = planDefaults(p, s); return `${inrExact(indicativePremium({ productId: p.id, age, cover: d.cover, term: d.term, smoker: !!s.smoker, riders: [] }))}${tr("/yr", "/वर्ष", "/yr")} · ${inr(d.cover)}`; }) }] : []),
    { label: tr("Entry age", "प्रवेश आयु", "Entry age"), values: list.map((p) => `${p.minAge}–${p.maxAge}`) },
    { label: tr("Policy term", "पॉलिसी अवधि", "Policy term"), values: list.map((p) => `${p.minTerm}–${p.maxTerm} ${tr("years", "वर्ष", "saal")}`) },
  ];
  return {
    kind: "compare", id: newId("cmp"), title: tr("Plan comparison", "प्लान तुलना", "Plan comparison"),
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
    age, suggested: isTerm ? suggestedCover(s) : undefined, isTerm,
    riders: RIDERS.map((r) => ({ id: r.id, label: r.label[k], desc: r.desc[k] })),
  };
}
