import "server-only";
import type { AgentEvent, Lang } from "../../types";
import type { Session } from "../../store";
import { PRODUCTS, byId, forGoal, indicativePremium, type Goal } from "../../products";
import { ageFrom } from "../../format";
import {
  askMobile, chips, collect, documents, explore, planDefaults, recommend, review, reviewWidget, status, submitDraft,
} from "../mock-agent";

// Executors for disha-advisor's function tools (declared in agents/definitions.py). They run here, in the chat
// server, against the customer's own session: the customer is always `s`, never something the model passes in.
// Model arguments are untrusted and validated before use. UI tools reuse the mock agent's widget builders, so
// the live agent and the mock render identical cards; the builders' own templated text is captured and handed
// back to the model (`ui_text`) instead of being shown, so Disha writes the words in the customer's language.

type Gen = AsyncGenerator<AgentEvent, unknown>;
type Args = Record<string, unknown>;

const GOALS = ["protection", "child", "retirement", "savings"] as const;
const PRODUCT_IDS = new Set(PRODUCTS.map((p) => p.id));
const RIDER_IDS = new Set(["wop", "adb"]);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Run a widget builder: forward widgets, sources, steps and avatar moods; capture its text for the model.
async function* ui(gen: AsyncGenerator<AgentEvent, unknown>): AsyncGenerator<AgentEvent, { shown_to_customer: string[]; ui_text: string; ret: unknown }> {
  const shown: string[] = [];
  let text = "";
  for (;;) {
    const { value, done } = await gen.next();
    if (done) return { shown_to_customer: shown, ui_text: text.trim(), ret: value };
    if (value.type === "text") text += value.delta;
    else if (value.type === "done") continue;
    else {
      if (value.type === "widget") shown.push(value.widget.kind);
      yield value;
    }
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

const tools: Record<string, (s: Session, lang: Lang, a: Args) => Gen> = {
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

  async *show_quick_replies(_s, _lang, a) {
    const opts = (Array.isArray(a.options) ? a.options : []).map((o) => String(o).slice(0, 40)).filter(Boolean).slice(0, 5);
    if (opts.length < 2) return { error: "give 2 to 5 options" };
    yield { type: "widget", widget: chips(opts.map((o) => [o, o] as [string, string])) };
    return { shown_to_customer: ["chips"] };
  },

  async *ask_date_of_birth() {
    yield { type: "widget", widget: { kind: "dob", id: `dob-${Date.now().toString(36)}` } };
    return { shown_to_customer: ["dob"] };
  },

  async *recommend_plans(s, lang, a) {
    const goal = str(a.goal);
    if (!goal || !(GOALS as readonly string[]).includes(goal)) return { error: "unknown goal" };
    if (!s.dob) return { error: "need date_of_birth first: call ask_date_of_birth" };
    s.goal = goal;
    const r = yield* ui(recommend(s, lang));
    const age = ageFrom(s.dob);
    const plans = forGoal(goal as Goal).map((p, i) => {
      const d = planDefaults(p, s);
      return {
        rank: i === 0 ? "best_fit" : "alternative",
        product_id: p.id,
        name: p.name,
        example: { cover: d.cover, term_years: d.term },
        indicative_premium_yearly: indicativePremium({ productId: p.id, age, cover: d.cover, term: d.term, smoker: !!s.smoker, riders: [] }),
      };
    });
    return { shown_to_customer: r.shown_to_customer, plans, note: "Premiums are indicative. Explain the trade-off in two sentences; do not list the cards again." };
  },

  async *compare_plans(s, lang, a) {
    const ids = (Array.isArray(a.product_ids) ? a.product_ids : []).map(String).filter((x) => PRODUCT_IDS.has(x));
    if (ids.length < 2) return { error: "give 2 or 3 valid product_ids" };
    s.shortlisted = [...new Set(ids)].slice(0, 3);
    if (!["explore", "discover"].includes(s.state)) s.state = "explore";
    const r = yield* ui(explore(s, lang, "compare", { action: "compare" }));
    return { shown_to_customer: r.shown_to_customer, compared: s.shortlisted };
  },

  async *choose_plan(s, lang, a) {
    const id = str(a.product_id);
    if (!id || !PRODUCT_IDS.has(id)) return { error: "unknown product_id" };
    if (s.submittedId && s.state === "submitted") {
      // A new application after a submitted one starts a fresh draft.
      s.draft = { riders: [], fields: { ...s.draft.fields }, version: 0, step: "", progress: 0 };
      s.consentVersion = undefined;
      s.formStep = 0;
    }
    const r = yield* ui(explore(s, lang, "", { action: "choose", productId: id }));
    return { shown_to_customer: r.shown_to_customer, ui_text: r.ui_text };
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

  async *continue_application(s, lang) {
    if (s.submittedId && s.state === "submitted" && !s.draft.productId) return { status: "already_submitted", application_id: s.submittedId };
    if (!s.draft.productId) return { error: "no plan chosen yet: call choose_plan" };
    s.intent = "apply";
    let r;
    if (!s.draft.cover) {
      r = yield* ui(explore(s, lang, "", { action: "choose", productId: s.draft.productId }));
      return { step: "cover_picker", shown_to_customer: r.shown_to_customer };
    }
    if (!s.verified) {
      r = yield* ui(askMobile(s, lang, ""));
      return { step: "mobile_otp", shown_to_customer: r.shown_to_customer };
    }
    if (s.state === "documents") {
      r = yield* ui(documents(s, lang, {}));
      return { step: "document_upload", shown_to_customer: r.shown_to_customer };
    }
    if (s.state === "review") {
      r = yield* ui(review(s, lang, {}));
      return { step: "review_card", shown_to_customer: r.shown_to_customer };
    }
    s.state = "collect";
    r = yield* ui(collect(s, lang, {}, true, true));
    return { step: s.state === "collect" ? `proposal_form_step_${s.formStep + 1}_of_4` : s.state, shown_to_customer: r.shown_to_customer };
  },

  async *submit_application(s, lang) {
    if (s.submittedId && s.state === "submitted") return { status: "already_submitted", application_id: s.submittedId };
    if (!s.draft.productId || !s.verified || s.state !== "review") return { status: "not_ready", next: "call continue_application" };
    if (s.consentVersion === undefined || s.consentVersion !== s.draft.version) {
      yield { type: "widget", widget: reviewWidget(s, lang) };
      return { status: "needs_confirmation", shown_to_customer: ["review"], note: "Ask the customer to tick the declaration and tap Confirm." };
    }
    const r = yield* ui(submitDraft(s, lang));
    if (r.ret !== true) return { status: "failed", note: "Nothing was lost; the customer can confirm again in a moment.", shown_to_customer: r.shown_to_customer };
    s.consentVersion = undefined;
    return { status: "submitted", application_id: s.submittedId, shown_to_customer: r.shown_to_customer, note: "Underwriters usually decide within 2 working days." };
  },

  async *check_application_status(s, lang) {
    s.intent = "status";
    const r = yield* ui(status(s, lang, "", {}));
    return { verified: s.verified, shown_to_customer: r.shown_to_customer, ui_text: r.ui_text };
  },

  async *request_human_callback(s, _lang, a) {
    const ticket = `CB-${Math.floor(100000 + Math.random() * 899999)}`;
    s.outcome = "callback";
    return { reference: ticket, reason: str(a.reason)?.slice(0, 200) ?? "", when: "within one working day", phone: s.verified ? "verified number" : "customer to share number" };
  },
};

export const TOOL_NAMES = Object.keys(tools);

export async function* runTool(s: Session, lang: Lang, name: string, rawArgs: unknown): AsyncGenerator<AgentEvent, { output: string; ok: boolean }> {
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
    result = fn ? yield* fn(s, lang, args) : { error: `unknown tool ${name}` };
    if (result && typeof result === "object" && "error" in (result as object)) ok = false;
  } catch (e) {
    console.error("tool failed", name, e);
    result = { error: "tool_failed" };
    ok = false;
  }
  s.toolLog.push({ name, args, result: (result ?? {}) as Record<string, unknown>, ok, duration_ms: Date.now() - started });
  return { output: JSON.stringify(result ?? {}), ok };
}
