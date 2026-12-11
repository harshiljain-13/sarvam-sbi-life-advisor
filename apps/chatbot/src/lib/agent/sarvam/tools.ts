import "server-only";
import type { AgentEvent, Lang } from "../../types";
import type { Session } from "../../store";
import { PRODUCTS, byId, indicativePremium, type Goal } from "../../products";
import { ageFrom } from "../../format";
import {
  askMobile, chips, collect, documents, planDefaults, review, reviewWidget, status, submitDraft,
} from "../mock-agent";
import { compareCard, coverCard, plansCard, plansFor } from "../cards";
import { acceptsCompareOffer, asksToCompare } from "./intents";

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
  if (t.cards.length) return refuse(`a ${t.cards[0]} card is already on screen this turn; answer in text`);
  const same = s.screen?.kind === kind && (!ids || JSON.stringify(s.screen.ids ?? []) === JSON.stringify(ids));
  if (same && !t.tapped) return refuse(`this ${kind} card is already the latest card on screen; refer to it in text`);
  return null;
}

function shown(s: Session, t: TurnCtx, w: { kind: string }, ids?: string[]) {
  t.cards.push(w.kind);
  s.screen = { kind: w.kind, ids };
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
      out.push(value.widget.kind);
      t.cards.push(value.widget.kind);
      s.screen = { kind: value.widget.kind };
      yield value;
    } else yield value;
  }
}

export function context(s: Session, lang: Lang) {
  const p = s.draft.productId ? byId(s.draft.productId) : undefined;
  return {
    lang,
    stage: s.state,
    needs: {
      goal: s.goal ?? null,
      age: s.dob ? ageFrom(s.dob) : null,
      dependants: s.family ?? null,
      income_band: s.income ?? null,
      tobacco_use: s.smoker ?? null,
    },
    shortlisted: s.shortlisted,
    latest_card_on_screen: s.screen ?? null,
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
  };
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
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
    if (typeof a.tobacco_use === "boolean") { s.smoker = a.tobacco_use; saved.push("tobacco_use"); }
    if (["greet", "submitted"].includes(s.state) && saved.length) s.state = "discover";
    if (!s.intent) s.intent = "apply";
    return { saved, needs: context(s, s.lang).needs };
  },

  async *show_quick_replies(s, _lang, a, t) {
    const opts = (Array.isArray(a.options) ? a.options : []).map((o) => String(o).trim().slice(0, 40)).filter(Boolean).slice(0, 5);
    if (opts.length < 2) return { error: "give 2 to 5 options" };
    const g = gate(s, t, "chips", opts);
    if (g) return g;
    const w = chips(opts.map((o) => [o, o] as [string, string]), a.multi_select === true);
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
    const ids = plansFor(goal as Goal);
    const g = gate(s, t, "plans", ids);
    if (g) return g;
    s.goal = goal;
    s.shortlisted = ids;
    if (["greet", "discover", "submitted"].includes(s.state)) s.state = "explore";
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
    return { shown_to_customer: ["plans"], plans, note: "The cards show these plans and premiums. Explain the trade-off in two sentences; do not repeat the numbers." };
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
    if (["greet", "discover"].includes(s.state)) s.state = "explore";
    const w = compareCard(s, lang, ids);
    shown(s, t, w, ids);
    yield { type: "widget", widget: w };
    return { shown_to_customer: ["compare"], compared: ids, note: "The table shows every row. Point out the one difference that matters most for this customer; do not restate the table." };
  },

  async *show_cover_picker(s, lang, a, t) {
    const id = str(a.product_id);
    const p = id ? byId(id) : undefined;
    if (!p) return { error: "unknown product_id" };
    if (["verify", "collect", "documents", "review"].includes(s.state) && s.draft.productId === p.id && s.draft.cover) {
      return refuse("this plan's application is already under way; use continue_application");
    }
    const g = gate(s, t, "cover", [p.id]);
    if (g) return g;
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
      usual_cover_range: w.suggested ?? null,
      note: "The picker shows cover, term, riders and a live indicative premium. Invite them to set it and tap Continue.",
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
    if (!s.dob) return { error: "need date_of_birth first: call ask_date_of_birth" };
    const riders = (Array.isArray(a.riders) ? a.riders : []).map(String).filter((r) => RIDER_IDS.has(r));
    const age = ageFrom(s.dob);
    const yearly = indicativePremium({ productId: p.id, age, cover, term, smoker: !!s.smoker, riders });
    return { product: p.name, age, cover, term_years: term, riders, tobacco_use: !!s.smoker, indicative_premium_yearly: yearly, note: "Indicative only; underwriting sets the final premium." };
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
    if (s.consentVersion === undefined || s.consentVersion !== s.draft.version) {
      if (s.screen?.kind === "review" || t.cards.length) return { status: "needs_confirmation", shown_to_customer: [], note: "The review card is on screen: ask them to tick the declaration and tap Confirm." };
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
    return { verified: s.verified, shown_to_customer: r.shown_to_customer, ui_text: r.ui_text };
  },

  async *request_human_callback(s, _lang, a) {
    const ticket = `CB-${Math.floor(100000 + Math.random() * 899999)}`;
    s.outcome = "callback";
    return { reference: ticket, reason: str(a.reason)?.slice(0, 200) ?? "", when: "within one working day", phone: s.verified ? "verified number" : "customer to share number" };
  },
};

export const TOOL_NAMES = Object.keys(tools);

export async function* runTool(s: Session, lang: Lang, t: TurnCtx, name: string, rawArgs: unknown): AsyncGenerator<AgentEvent, { output: string; ok: boolean }> {
  const started = Date.now();
  const fn = tools[name];
  let args: Args = {};
  try {
    args = (typeof rawArgs === "string" ? JSON.parse(rawArgs || "{}") : rawArgs ?? {}) as Args;
    if (typeof args !== "object" || Array.isArray(args)) args = {};
  } catch {
    args = {};
  }
  let result: unknown;
  let ok = true;
  try {
    result = fn ? yield* fn(s, lang, args, t) : { error: `unknown tool ${name}` };
    if (result && typeof result === "object" && ("error" in (result as object) || "refused" in (result as object))) ok = false;
  } catch (e) {
    console.error("tool failed", name, e);
    result = { error: "tool_failed" };
    ok = false;
  }
  s.toolLog.push({ name, args, result: (result ?? {}) as Record<string, unknown>, ok, duration_ms: Date.now() - started });
  return { output: JSON.stringify(result ?? {}), ok };
}
