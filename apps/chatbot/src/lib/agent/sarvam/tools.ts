import "server-only";
import type { AgentEvent, Lang } from "../../types";
import type { Session } from "../../store";
import { BAND_MID, PRODUCTS, allowedRiders, annuityPayouts, byId, indicativePremium, ridersFor, type Goal } from "../../products";
import { ageFrom } from "../../format";
import {
  askMobile, chips, collect, documents, planDefaults, repriceDraft, review, reviewWidget, status, submitDraft,
} from "../mock-agent";
import { compareCard, coverCard, plansCard, rankPlans } from "../cards";
import { allowedTools, asksForPlans, missingBeforeQuote, missingFacts, personalCardAllowed, stageGate, stageOf } from "../journey/stage";
import { collectNumbers } from "../journey/guards";
import { switchedOff } from "../journey/eval-switches";
import { factsFor, productsNamed } from "../journey/product-facts";
import { acceptsCompareOffer, acceptsOffer, asksToCompare, declinesOffer } from "./intents";
import { appsFor } from "../../store";
import { backendEnabled, listApplications, requestChange } from "../../backend";
import { offerReply } from "../mock-agent";

// Returning-customer policy (approved 2026-12-12, docs: "Underwriting scenarios and returning-customer policy"):
// a submitted application is never edited from the chat. These changes are recorded for the underwriter; a
// change of the registered mobile (the login factor) or a withdrawal goes to a human callback.
export const CHANGE_KINDS = ["cover_or_term", "nominee", "address_or_email", "health", "occupation", "income", "other"];
const CALLBACK_CHANGES = ["registered_mobile", "withdraw"];

// Executors for disha-advisor's function tools (declared in agents/definitions.py). They run here, in the chat
// server, against the customer's own session: the customer is always `s`, never something the model passes in.
// Model arguments are untrusted and validated before use.
//
// The card contract (see docs/architecture/widget-contract.md):
//  - Every card on screen comes from exactly one tool call: show_quick_replies, ask_date_of_birth,
//    show_plan_cards, show_comparison, show_cover_picker, or a flow tool (continue_application,
//    submit_application, check_application_status) that shows the next secure step.
//  - The model passes ids and choices only. Card contents (premiums, rows, limits) are built here from the
//    catalogue and the saved needs, so a card can never disagree with the products' real numbers.
//  - Gates in code, not just the prompt: one card per turn; no card that is already the latest on screen; a
//    comparison only when the customer's own turn asks to compare; a date picker only when the date is unknown.
//    A refused call returns { refused, reason } and the model answers in text instead.
//  - Widget taps (Compare, Choose) call the same executors directly, so a tap and a typed request render the
//    same card through the same code.

type Args = Record<string, unknown>;

// What the current turn is: the customer's words, whether they tapped a button, and the cards shown so far.
export type TurnCtx = { text: string; tapped?: "compare" | "choose"; cards: string[] };
type Gen = AsyncGenerator<AgentEvent, unknown>;

function refuse(reason: string) {
  return { refused: true, reason, shown_to_customer: [] as string[] };
}

// The shared gate for display cards: one card per turn, and never the card that is already on screen.
function gate(s: Session, t: TurnCtx, kind: string, ids?: string[]): ReturnType<typeof refuse> | null {
  // One card per turn, with one exception: the cover picker may follow a review card shown earlier in the same turn.
  // continue_application at review re-shows the review card, and a customer who asked to change cover, term or a
  // rider was then left with no picker and ended in a callback (J04-04, 13 Dec). The review card goes stale when the
  // picker re-prices the draft: its consent no longer matches the draft version, so it cannot submit.
  const afterReview = kind === "cover" && t.cards.every((c) => c === "review");
  if (t.cards.length && !afterReview) return refuse(`a ${t.cards[0]} card is already on screen this turn; answer in text`);
  // An input card (cover picker, date picker, chips) goes inactive once the customer sends anything else, and may
  // then be shown again: that is how Disha brings it back instead of pointing at it. A display card (plans,
  // comparison) with the same plans is not repeated unless the customer asks for it again.
  const sameCard = s.screen?.kind === kind && (!ids || JSON.stringify(s.screen.ids ?? []) === JSON.stringify(ids));
  const display = kind === "plans" || kind === "compare";
  const askedAgain = kind === "plans" ? asksForPlans(t.text) : asksToCompare(t.text);
  if (sameCard && !t.tapped && (display ? !askedAgain : s.screen?.active !== false)) {
    return refuse(display ? `this ${kind} card with the same plans is already in the chat; refer to it in text` : `this ${kind} card is already on screen and active; refer to it in text`);
  }
  return null;
}

function shown(s: Session, t: TurnCtx, w: { kind: string }, ids?: string[]) {
  t.cards.push(w.kind);
  s.screen = { kind: w.kind, ids, active: true };
  if (w.kind === "plans") s.plansShown = true;
}

const GOALS = ["protection", "child", "retirement", "savings"] as const;
const PRODUCT_IDS = new Set(PRODUCTS.map((p) => p.id));
const RIDER_IDS = new Set(["wop", "adb"]);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Run one of the secure flow steps (OTP, form, uploads, review, status). Its widgets are forwarded, except the
// suggestion chips the scripted flow adds: in live mode only Disha decides on quick replies. Its templated text
// is captured and returned to the model (`ui_text`) so Disha writes the words in the customer's language.
async function* flow(s: Session, t: TurnCtx, gen: AsyncGenerator<AgentEvent, unknown>): AsyncGenerator<AgentEvent, { shown_to_customer: string[]; ui_text: string; ret: unknown }> {
  const out: string[] = [];
  let text = "";
  for (;;) {
    const { value, done } = await gen.next();
    if (done) return { shown_to_customer: out, ui_text: text.trim(), ret: value };
    if (value.type === "text") text += value.delta;
    else if (value.type === "done") continue;
    else if (value.type === "widget") {
      if (value.widget.kind === "chips") continue;
      if (!personalCardAllowed(s, value.widget.kind)) {
        (s.turnGuards ??= []).push({ guard: "otp", detail: `${value.widget.kind} card held back: mobile not verified` });
        continue;
      }
      out.push(value.widget.kind);
      t.cards.push(value.widget.kind);
      s.screen = { kind: value.widget.kind, active: true };
      yield value;
    } else yield value;
  }
}

export function context(s: Session, lang: Lang, customerText = "") {
  const p = s.draft.productId ? byId(s.draft.productId) : undefined;
  const stage = stageOf(s);
  // Fixed facts (type, market-linked, lock-in) for every plan in play: shortlisted, in the draft, on screen, or
  // named by the customer this turn.
  const inPlay = new Set<string>([...s.shortlisted, ...(s.draft.productId ? [s.draft.productId] : []), ...(s.screen?.ids ?? []),
    ...productsNamed(customerText).map((x) => x.id)]);
  return {
    lang,
    stage,
    needs: {
      goal: s.goal ?? null,
      age: s.dob ? ageFrom(s.dob) : null,
      dependants: s.family ?? null,
      income_band: s.income ?? null,
      tobacco_use: s.smoker ?? null,
      risk_appetite: s.riskAppetite ?? null,
      horizon_years: s.horizonYears ?? null,
      existing_cover: s.existingCover ?? null,
    },
    missing_facts: [...missingFacts(s), ...missingBeforeQuote(s)],
    allowed_next: allowedTools(stage),
    shortlisted: s.shortlisted,
    latest_card_on_screen: s.screen ? { kind: s.screen.kind, active: s.screen.active !== false } : null,
    mobile_verified: s.verified,
    draft: p
      ? {
          product: p.name,
          cover: s.draft.cover ?? null,
          term_years: s.draft.term ?? null,
          riders: s.draft.riders,
          indicative_premium_yearly: s.draft.premium ?? null,
          form_steps_done: s.formStep,
          documents: s.docs.map((d) => d.doc_type),
          version: s.draft.version,
        }
      : null,
    consent: p ? (s.consentVersion !== undefined && s.consentVersion === s.draft.version ? "confirmed" : "not_confirmed") : null,
    submitted_application: s.submittedId ?? null,
    // Their submitted applications from the last status lookup (after OTP only): answer premium, cover and term
    // questions about an existing application from these, never from a new quote.
    their_applications: s.verified && s.knownApps?.length
      ? s.knownApps.map((a) => ({ application_id: a.id, plan: a.product, cover: a.cover, term_years: a.term, indicative_premium_yearly: a.premium, status: a.status }))
      : null,
    open_offer: s.openOffer
      ? { application_id: s.openOffer.applicationId, applied_cover: s.openOffer.previousCover, offered_cover: s.openOffer.offeredCover, indicative_premium_yearly: s.openOffer.premium }
      : null,
    product_facts: inPlay.size ? factsFor(inPlay) : null,
  };
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

// The model sometimes sends a yes/no as a string ("false", "no", "नहीं"). Read it as a boolean; anything else is
// reported back as not saved rather than silently dropped.
const YES = /^(true|yes|y|haan|han|ha|हाँ|हां|होय|ஆம்|1)$/i;
const NO = /^(false|no|n|nahi|nahin|na|नहीं|नही|ना|नाही|இல்லை|0)$/i;
function bool(v: unknown): boolean | undefined {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v === 1 ? true : v === 0 ? false : undefined;
  if (typeof v !== "string") return undefined;
  const t = v.trim().replace(/[.!।]$/, "");
  return YES.test(t) ? true : NO.test(t) ? false : undefined;
}

// Quick-reply options the model sometimes writes as the save_needs codes. The customer sees words in their
// language; the tap still sends the code, so save_needs gets a valid value.
const CODE_LABELS: Record<string, Partial<Record<Lang, string>> & { en: string }> = {
  lt5: { en: "Under ₹5 lakh", hi: "₹5 लाख से कम", hinglish: "₹5 lakh se kam", mr: "₹5 लाखांपेक्षा कमी", ta: "₹5 லட்சத்துக்குக் கீழ்" },
  "5to10": { en: "₹5–10 lakh", hi: "₹5–10 लाख", hinglish: "₹5–10 lakh", mr: "₹5–10 लाख", ta: "₹5–10 லட்சம்" },
  "10to25": { en: "₹10–25 lakh", hi: "₹10–25 लाख", hinglish: "₹10–25 lakh", mr: "₹10–25 लाख", ta: "₹10–25 லட்சம்" },
  gt25: { en: "Over ₹25 lakh", hi: "₹25 लाख से ज़्यादा", hinglish: "₹25 lakh se zyada", mr: "₹25 लाखांपेक्षा जास्त", ta: "₹25 லட்சத்துக்கு மேல்" },
  spouse: { en: "Spouse", hi: "जीवनसाथी", hinglish: "Spouse", mr: "जोडीदार", ta: "வாழ்க்கைத் துணை" },
  spouse_kids: { en: "Spouse and children", hi: "जीवनसाथी और बच्चे", hinglish: "Spouse aur bachche", mr: "जोडीदार आणि मुले", ta: "துணை மற்றும் குழந்தைகள்" },
  parents: { en: "Parents", hi: "माता-पिता", hinglish: "Parents", mr: "आई-वडील", ta: "பெற்றோர்" },
  none: { en: "No one", hi: "कोई नहीं", hinglish: "Koi nahi", mr: "कोणीही नाही", ta: "யாரும் இல்லை" },
  yes: { en: "Yes", hi: "हाँ", hinglish: "Haan", mr: "होय", ta: "ஆம்" },
  no: { en: "No", hi: "नहीं", hinglish: "Nahi", mr: "नाही", ta: "இல்லை" },
  low: { en: "Low risk", hi: "कम जोखिम", hinglish: "Kam risk", mr: "कमी जोखीम", ta: "குறைந்த அபாயம்" },
  medium: { en: "Some risk", hi: "मध्यम जोखिम", hinglish: "Thoda risk", mr: "मध्यम जोखीम", ta: "நடுத்தர அபாயம்" },
  high: { en: "High risk", hi: "ज़्यादा जोखिम", hinglish: "Zyada risk", mr: "जास्त जोखीम", ta: "அதிக அபாயம்" },
};

export function chipLabel(option: string, lang: Lang): string {
  const c = CODE_LABELS[option.toLowerCase()];
  return c ? (c[lang] ?? c.en) : option;
}

const tools: Record<string, (s: Session, lang: Lang, a: Args, t: TurnCtx) => Gen> = {
  async *get_customer_context(s, lang) {
    return context(s, lang);
  },

  async *save_needs(s, _lang, a) {
    const saved: string[] = [];
    const goal = str(a.goal);
    if (goal && (GOALS as readonly string[]).includes(goal)) { s.goal = goal; saved.push("goal"); }
    const dob = str(a.date_of_birth);
    if (dob && ISO.test(dob) && !Number.isNaN(Date.parse(dob))) {
      const age = ageFrom(dob);
      if (age >= 0 && age <= 100) { s.dob = dob; saved.push("date_of_birth"); }
    }
    const dep = str(a.dependants);
    if (dep && ["spouse", "spouse_kids", "parents", "none"].includes(dep)) { s.family = dep; saved.push("dependants"); }
    const inc = str(a.income_band);
    if (inc && ["lt5", "5to10", "10to25", "gt25"].includes(inc)) { s.income = inc; saved.push("income_band"); }
    const tobacco = bool(a.tobacco_use);
    if (tobacco !== undefined) {
      if (s.smoker !== tobacco && s.draft.productId) repriceDraft(s, tobacco);
      s.smoker = tobacco;
      saved.push("tobacco_use");
    }
    const risk = str(a.risk_appetite);
    if (risk && ["low", "medium", "high"].includes(risk)) { s.riskAppetite = risk as Session["riskAppetite"]; saved.push("risk_appetite"); }
    const hz = Number(a.horizon_years);
    if (a.horizon_years !== undefined && a.horizon_years !== null && Number.isInteger(hz) && hz >= 0 && hz <= 60) { s.horizonYears = hz; saved.push("horizon_years"); }
    const ec = Number(a.existing_cover);
    if (a.existing_cover !== undefined && a.existing_cover !== null && Number.isFinite(ec) && ec >= 0 && ec <= 1e10) { s.existingCover = Math.round(ec); saved.push("existing_cover"); }
    const ai = Number(a.annual_income);
    if (a.annual_income !== undefined && a.annual_income !== null && Number.isFinite(ai) && ai >= 10_000 && ai <= 1e10) {
      s.annualIncome = Math.round(ai);
      saved.push("annual_income");
      if (!s.income) { s.income = ai < 500_000 ? "lt5" : ai < 1_000_000 ? "5to10" : ai <= 2_500_000 ? "10to25" : "gt25"; saved.push("income_band"); }
    }
    // "status": a customer who checked a status and now talks about new needs is browsing again (review item M2).
    if (["greet", "submitted", "status"].includes(s.state) && saved.length) s.state = "discover";
    if (!s.intent) s.intent = "apply";
    const sent = Object.keys(a).filter((k) => a[k] !== undefined && a[k] !== null && a[k] !== "");
    const notSaved = sent.filter((k) => !saved.includes(k));
    return { saved, ...(notSaved.length ? { not_saved: notSaved, hint: "use the listed values: tobacco_use true/false, income_band lt5/5to10/10to25/gt25, dependants spouse/spouse_kids/parents/none, risk_appetite low/medium/high, date_of_birth YYYY-MM-DD" } : {}), needs: context(s, s.lang).needs };
  },

  async *show_quick_replies(s, _lang, a, t) {
    const opts = (Array.isArray(a.options) ? a.options : []).map((o) => String(o).trim().slice(0, 40)).filter(Boolean).slice(0, 5);
    if (opts.length < 2) return { error: "give 2 to 5 options" };
    const g = gate(s, t, "chips", opts);
    if (g) return g;
    const w = chips(opts.map((o) => [chipLabel(o, s.lang), o] as [string, string]), a.multi_select === true);
    shown(s, t, w, opts);
    yield { type: "widget", widget: w };
    return { shown_to_customer: ["chips"] };
  },

  async *ask_date_of_birth(s, _lang, _a, t) {
    if (s.dob) return refuse(`date of birth is already saved (${s.dob}); do not ask again`);
    const g = gate(s, t, "dob");
    if (g) return g;
    const w = { kind: "dob" as const, id: `dob-${Date.now().toString(36)}` };
    shown(s, t, w);
    yield { type: "widget", widget: w };
    return { shown_to_customer: ["dob"] };
  },

  async *show_plan_cards(s, lang, a, t) {
    const goal = str(a.goal) ?? s.goal;
    if (!goal || !(GOALS as readonly string[]).includes(goal)) return { error: "unknown goal: save_needs the goal first" };
    if (!s.dob) return refuse("need the customer's date of birth first: call ask_date_of_birth");
    const ranked = rankPlans(s, goal as Goal);
    if (!ranked) return { eligible: false, note: "No plan for this goal accepts the customer's age. Say so plainly and kindly, say what would fit instead if the knowledge base shows one (another goal's plan, or their existing cover), and leave the door open. Do not promise an exception. Offer a callback only if they ask for a person." };
    const ids = [ranked.best, ...(ranked.alternative ? [ranked.alternative] : [])];
    const g = gate(s, t, "plans", ids);
    if (g) return g;
    s.goal = goal;
    s.shortlisted = ids;
    // Plans shown after a status check move the journey back to browsing, so the log and the browsing rules follow
    // (review item M2: the stage used to stay at I).
    if (["greet", "discover", "submitted", "status"].includes(s.state)) s.state = "explore";
    const w = plansCard(s, lang, ids);
    shown(s, t, w, ids);
    yield { type: "widget", widget: w };
    const age = ageFrom(s.dob);
    const plans = ids.map((id, i) => {
      const p = byId(id)!;
      const d = planDefaults(p, s);
      return {
        rank: i === 0 ? "best_fit" : "alternative",
        product_id: p.id,
        name: p.name,
        example: { cover: d.cover, term_years: d.term },
        indicative_premium_yearly: indicativePremium({ productId: p.id, age, cover: d.cover, term: d.term, smoker: !!s.smoker, riders: [] }),
      };
    });
    const mid = BAND_MID[s.income ?? ""];
    const guide = mid ? { cover_low: mid * 10, cover_high: mid * 15, existing_cover: s.existingCover ?? null } : null;
    const enough = guide && s.existingCover !== undefined && s.existingCover >= guide.cover_low;
    return {
      shown_to_customer: ["plans"], best_fit: ranked.best, alternative: ranked.alternative ?? null, why_this_order: ranked.reasons, plans,
      cover_guide: guide,
      note: `${enough ? "Their existing cover already meets the 10 to 15x income guide for protection: say so honestly before suggesting more. " : ""}Lead with the best fit (the first card) and give the one trade-off against the alternative in two sentences. Do not repeat the numbers and do not name any other plan.`,
    };
  },

  async *show_comparison(s, lang, a, t) {
    if (!t.tapped && !asksToCompare(t.text) && !acceptsCompareOffer(t.text, s.lastReply)) {
      return refuse("the customer did not ask to compare; answer in text, and offer a comparison only if it would help");
    }
    let ids = (Array.isArray(a.product_ids) ? a.product_ids : []).map(String).filter((x) => PRODUCT_IDS.has(x));
    if (ids.length < 2) ids = s.shortlisted;
    ids = [...new Set(ids)].slice(0, 3);
    if (ids.length < 2) return { error: "give 2 or 3 valid product_ids" };
    const g = gate(s, t, "compare", ids);
    if (g) return g;
    s.shortlisted = ids;
    if (["greet", "discover", "submitted", "status"].includes(s.state)) s.state = "explore";
    const w = compareCard(s, lang, ids);
    shown(s, t, w, ids);
    yield { type: "widget", widget: w };
    return { shown_to_customer: ["compare"], compared: ids, note: "The table shows every row. Point out the one difference that matters most for this customer; do not restate the table." };
  },

  async *show_cover_picker(s, lang, a, t) {
    const id = str(a.product_id);
    const p = id ? byId(id) : undefined;
    if (!p) return { error: "unknown product_id" };
    const g = gate(s, t, "cover", [p.id]);
    if (g) return g;
    if (["verify", "collect", "documents", "review"].includes(s.state) && s.draft.productId === p.id && s.draft.cover) {
      // Mid-application change of cover, term or riders: the picker opens on the current draft, and its Continue
      // re-prices the draft and returns to the step they were on (form and uploads kept).
      s.coverEditFrom = s.state;
      const w = { ...coverCard(s, lang, p.id), cover: s.draft.cover, term: s.draft.term ?? coverCard(s, lang, p.id).term, selectedRiders: s.draft.riders };
      shown(s, t, w, [p.id]);
      yield { type: "widget", widget: w };
      return {
        shown_to_customer: ["cover"], product: p.name, current_cover: s.draft.cover, current_term_years: s.draft.term ?? null, current_riders: s.draft.riders,
        note: "The picker opens on their current numbers. When they tap Continue the draft is re-priced and they return to where they were; nothing they filled in is lost. Their consent is needed again on the review card.",
      };
    }
    if (s.submittedId && s.state === "submitted") {
      // A new application after a submitted one starts a fresh draft.
      s.draft = { riders: [], fields: { ...s.draft.fields }, version: 0, step: "", progress: 0 };
      s.consentVersion = undefined;
      s.formStep = 0;
    }
    s.draft.productId = p.id;
    s.state = "cover";
    s.intent = "apply";
    if (!s.shortlisted.includes(p.id)) s.shortlisted = [p.id, ...s.shortlisted].slice(0, 3);
    const w = coverCard(s, lang, p.id);
    shown(s, t, w, [p.id]);
    yield { type: "widget", widget: w };
    return {
      shown_to_customer: ["cover"], product: p.name, default_cover: w.cover, default_term_years: w.term,
      usual_cover_range: w.suggested ?? null, riders_this_plan_offers: ridersFor(p.id),
      note: ridersFor(p.id).length
        ? "The picker shows cover, term, the riders this plan offers and a live indicative premium. Invite them to set it and tap Continue."
        : "The picker shows cover, term and a live indicative premium. This plan has no optional riders. Invite them to set it and tap Continue.",
    };
  },

  async *get_indicative_quote(s, _lang, a) {
    const id = str(a.product_id);
    const p = id ? byId(id) : undefined;
    if (!p) return { error: "unknown product_id" };
    const cover = Number(a.cover);
    const term = Number(a.term_years);
    if (!Number.isFinite(cover) || cover < p.minCover || cover > p.maxCover) return { error: `cover must be between ${p.minCover} and ${p.maxCover}` };
    if (!Number.isInteger(term) || term < p.minTerm || term > p.maxTerm) return { error: `term_years must be between ${p.minTerm} and ${p.maxTerm}` };
    // An annuity quote uses the sales guide's published age-60 rates, so it needs no date of birth.
    if (!s.dob && p.kind !== "annuity") return { error: "need date_of_birth first: call ask_date_of_birth" };
    const asked = (Array.isArray(a.riders) ? a.riders : []).map(String).filter((r) => RIDER_IDS.has(r));
    const riders = allowedRiders(p.id, asked);
    const notOffered = asked.filter((r) => !riders.includes(r));
    const age = s.dob ? ageFrom(s.dob) : null;
    const yearly = indicativePremium({ productId: p.id, age: age ?? 30, cover, term, smoker: !!s.smoker, riders });
    if (p.kind === "annuity") {
      return {
        product: p.name, age, purchase_price_single_premium: cover, annuity_payouts_at_age_60_rates: annuityPayouts(cover),
        note: "Smart Annuity Plus is bought with ONE single premium (the purchase price); there is no yearly premium. Payouts use the sales guide's published age-60 rates scaled to this purchase price; say so, and that the actual rate depends on the customer's age and the rates on the purchase date.",
      };
    }
    const offered = ridersFor(p.id);
    return {
      product: p.name, age, cover, term_years: term, riders, riders_this_plan_offers: offered, tobacco_use: !!s.smoker, indicative_premium_yearly: yearly,
      note: "Indicative only; underwriting sets the final premium." + (notOffered.length
        ? ` ${p.name} does not offer ${notOffered.join(", ")}${offered.length ? `; its only optional riders are ${offered.join(", ")}` : "; it has no optional riders"}. Tell the customer so; the quote leaves it out.`
        : ""),
    };
  },

  async *continue_application(s, lang, _a, t) {
    if (s.submittedId && s.state === "submitted" && !s.draft.productId) return { status: "already_submitted", application_id: s.submittedId };
    if (!s.draft.productId) return { error: "no plan chosen yet: call show_cover_picker with the plan the customer picked" };
    if (t.cards.length) return refuse(`a ${t.cards[0]} card is already on screen this turn`);
    s.intent = "apply";
    let r;
    if (!s.draft.cover) {
      const w = coverCard(s, lang, s.draft.productId);
      s.state = "cover";
      shown(s, t, w, [s.draft.productId]);
      yield { type: "widget", widget: w };
      return { step: "cover_picker", shown_to_customer: ["cover"] };
    }
    if (!s.verified) {
      r = yield* flow(s, t, askMobile(s, lang, ""));
      return { step: "mobile_otp", shown_to_customer: r.shown_to_customer };
    }
    if (s.state === "documents") {
      r = yield* flow(s, t, documents(s, lang, {}));
      return { step: "document_upload", shown_to_customer: r.shown_to_customer };
    }
    if (s.state === "review") {
      r = yield* flow(s, t, review(s, lang, {}));
      return { step: "review_card", shown_to_customer: r.shown_to_customer };
    }
    s.state = "collect";
    r = yield* flow(s, t, collect(s, lang, {}, true, true));
    return { step: s.state === "collect" ? `proposal_form_step_${s.formStep + 1}_of_4` : s.state, shown_to_customer: r.shown_to_customer };
  },

  async *submit_application(s, lang, _a, t) {
    if (s.submittedId && s.state === "submitted") return { status: "already_submitted", application_id: s.submittedId };
    if (!s.draft.productId || !s.verified || s.state !== "review") return { status: "not_ready", next: "call continue_application" };
    if (s.smoker === undefined) return { status: "not_ready", note: "The tobacco question is unanswered. Ask them, save it with save_needs, then show the review card again with continue_application." };
    if (!switchedOff("consent") && (s.consentVersion === undefined || s.consentVersion !== s.draft.version)) {
      if ((s.screen?.kind === "review" && s.screen.active !== false) || t.cards.length) return { status: "needs_confirmation", shown_to_customer: [], note: "The review card is on screen: ask them to tick the declaration and tap Confirm." };
      const w = reviewWidget(s, lang);
      shown(s, t, w);
      yield { type: "widget", widget: w };
      return { status: "needs_confirmation", shown_to_customer: ["review"], note: "Ask the customer to tick the declaration and tap Confirm." };
    }
    const r = yield* flow(s, t, submitDraft(s, lang));
    if (r.ret !== true) return { status: "failed", note: "Nothing was lost; the customer can confirm again in a moment.", shown_to_customer: r.shown_to_customer };
    s.consentVersion = undefined;
    return { status: "submitted", application_id: s.submittedId, shown_to_customer: r.shown_to_customer, note: "Underwriters usually decide within 2 working days." };
  },

  async *check_application_status(s, lang, _a, t) {
    if (t.cards.length) return refuse(`a ${t.cards[0]} card is already on screen this turn`);
    s.intent = "status";
    const r = yield* flow(s, t, status(s, lang, "", {}));
    return {
      verified: s.verified, shown_to_customer: r.shown_to_customer, ui_text: r.ui_text,
      ...(s.verified && s.knownApps?.length ? { applications: context(s, lang).their_applications, note: "Premium, cover and term questions about these applications are answered from these records (the premium is the indicative yearly premium on the application; the policy schedule has the final one). Do not quote a new premium for them." } : {}),
    };
  },

  // The customer's yes or no to a lower-cover offer, typed instead of tapped. It changes their application, so:
  // verified owner only, an offer must be open on their own application, and their own words this turn must say
  // yes (or no). The model's `accept` alone is never enough.
  async *respond_to_offer(s, lang, a, t) {
    const accept = bool(a.accept);
    if (accept === undefined) return { error: "accept must be true (they said yes) or false (they said no)" };
    if (t.cards.length) return refuse(`a ${t.cards[0]} card is already on screen this turn`);
    if (!s.verified || !s.mobile) return refuse("the mobile number is not verified; call check_application_status, which asks for OTP and shows the offer card");
    if (!backendEnabled()) return { status: "no_open_offer" };
    if (!t.tapped && !(accept ? acceptsOffer(t.text) : declinesOffer(t.text))) {
      return refuse(`the customer's own words this turn do not clearly say ${accept ? "yes" : "no"} to the offer; ask them to confirm, or to tap Accept or Decline on the offer card`);
    }
    const open = (await listApplications(s.mobile, s.toolLog)).filter((x) => x.status === "NEEDS_INFO" && x.infoRequest?.offer);
    const want = str(a.application_id);
    const app = want ? open.find((x) => x.id === want) : open.length === 1 ? open[0] : undefined;
    if (!open.length) { s.openOffer = undefined; return { status: "no_open_offer", note: "There is no open offer on their applications. Say so; do not change anything." }; }
    if (!app) return { error: "more than one open offer: pass application_id", open_offers: open.map((x) => x.id) };
    s.intent = "status";
    const r = yield* flow(s, t, offerReply(s, lang, app.id, accept));
    return {
      status: r.ret === true ? (accept ? "accepted" : "declined") : "not_saved", application_id: app.id, shown_to_customer: r.shown_to_customer, ui_text: r.ui_text,
      note: accept ? "Say the underwriter now completes the approval at the offered cover. Do not say it is approved yet." : "Say the underwriter decides on the original cover, which may not be approvable; offer a callback if they want to talk it over.",
    };
  },

  async *request_application_change(s, _lang, a) {
    const change = str(a.change) ?? "";
    const details = (str(a.details) ?? "").slice(0, 1000);
    if (!s.verified || !s.mobile) {
      return { status: "not_verified", note: "Nothing about an application is shared or changed before the OTP. Call check_application_status: it shows the OTP card. Do not confirm whether any application exists." };
    }
    if (CALLBACK_CHANGES.includes(change)) {
      const ticket = `CB-${Math.floor(100000 + Math.random() * 899999)}`;
      s.outcome = "callback";
      s.endedThisTurn = true;
      return {
        status: "routed_to_callback", reference: ticket, when: "no fixed time: say an SBI Life advisor will call back, and never promise a time or day",
        note: change === "registered_mobile"
          ? "The registered mobile is how the customer signs in, so it is changed only by SBI Life staff after a KYC check (ID proof), never in chat. Tell them an advisor will call on the verified number with the reference."
          : "Withdrawing an application is handled by an advisor on a call, who explains any effect first. Tell them the reference and that nothing has changed yet.",
      };
    }
    if (!CHANGE_KINDS.includes(change)) return { error: `change must be one of ${[...CHANGE_KINDS, ...CALLBACK_CHANGES].join(", ")}` };
    const apps = backendEnabled() ? await listApplications(s.mobile, s.toolLog) : appsFor(s.mobile);
    const wanted = str(a.application_id)?.toUpperCase();
    const app = wanted ? apps.find((x) => x.id.toUpperCase() === wanted) : apps.length === 1 ? apps[0] : undefined;
    if (!app) {
      return apps.length > 1 && !wanted
        ? { status: "which_application", application_ids: apps.map((x) => x.id), note: "Ask which application they mean." }
        : { status: "not_found", note: "No submitted application on this verified number matches. If they have a draft, it can be edited directly with continue_application." };
    }
    if (app.status === "REJECTED") return { status: "not_possible", note: "This application was not approved, so it cannot be changed; a new application is needed. Offer to help with one." };
    let material = ["cover_or_term", "health", "occupation", "income"].includes(change);
    if (backendEnabled()) material = (await requestChange(app.id, s.mobile, change, details, s.toolLog)).material;
    s.outcome = "change_requested";
    return {
      status: "recorded", application_id: app.id, material,
      note: material
        ? "Recorded for the underwriter. The submitted form has NOT changed. Because this changes what was assessed, the underwriter may ask for documents or a fresh confirmation here in chat before deciding. Do not promise the change or a decision."
        : "Recorded for the underwriter; it is handled with the application. The submitted form has NOT changed yet. Do not promise a date.",
    };
  },

  async *request_human_callback(s, _lang, a) {
    const ticket = `CB-${Math.floor(100000 + Math.random() * 899999)}`;
    s.outcome = "callback";
    s.endedThisTurn = true;
    return { reference: ticket, reason: str(a.reason)?.slice(0, 200) ?? "", when: "no fixed time: say an SBI Life advisor will call back, and never promise a time or day", phone: s.verified ? "verified number" : "customer to share number" };
  },
};

export const TOOL_NAMES = Object.keys(tools);

export async function* runTool(s: Session, lang: Lang, t: TurnCtx, name: string, rawArgs: unknown): AsyncGenerator<AgentEvent, { output: string; ok: boolean }> {
  const started = Date.now();
  const fn = Object.hasOwn(tools, name) ? tools[name] : undefined;
  let args: Args = {};
  try {
    args = (typeof rawArgs === "string" ? JSON.parse(rawArgs || "{}") : rawArgs ?? {}) as Args;
    if (typeof args !== "object" || Array.isArray(args)) args = {};
  } catch {
    args = {};
  }
  let result: unknown;
  let ok = true;
  const amounts = new Set(s.knownAmounts ?? []);
  try {
    const blocked = fn ? stageGate(s, name, t.text, !!t.tapped) : null;
    if (blocked) {
      result = blocked;
      (s.turnGuards ??= []).push({ guard: "stage", tool: name, detail: blocked.reason.slice(0, 120) });
    } else if (fn) {
      // Run the handler, noting every number its cards carry for the premium guard.
      const gen = fn(s, lang, args, t);
      for (;;) {
        const { value, done } = await gen.next();
        if (done) { result = value; break; }
        if (value.type === "widget") collectNumbers(value.widget, amounts);
        yield value;
      }
    } else result = { error: `unknown tool ${name}` };
    collectNumbers(result, amounts);
    s.knownAmounts = [...amounts].slice(-400);
    const r = result as { refused?: boolean; reason?: string } | undefined;
    if (r?.refused && !blocked) (s.turnGuards ??= []).push({ guard: "card", tool: name, detail: String(r.reason ?? "").slice(0, 120) });
    if (result && typeof result === "object" && ("error" in (result as object) || "refused" in (result as object))) ok = false;
  } catch (e) {
    console.error("tool failed", name, e);
    result = { error: "tool_failed" };
    ok = false;
  }
  s.toolLog.push({ name, args, result: (result ?? {}) as Record<string, unknown>, ok, duration_ms: Date.now() - started });
  return { output: JSON.stringify(result ?? {}), ok };
}
