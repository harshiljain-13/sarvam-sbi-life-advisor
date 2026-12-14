import type { Session } from "../../store";
import { ageFrom } from "../../format";
import { acceptsCallbackOffer, asksForPerson, distressed } from "../sarvam/intents";

// The customer journey as a state machine (docs/architecture/journey-contract.md). Code works out the stage from
// what the session holds after every tool call and tap; the model never sets it. Stage ids are the eval taxonomy's
// (evals/journeys/taxonomy.yaml), so the chat server, the grader and Langfuse all speak about the same stages.
// D (explain) and E (compare) are moves inside C..G, not stages; G (decide) happens in words, so code reports C.

export type Stage = "A" | "B" | "C" | "F" | "H1" | "H2" | "H3" | "H4" | "H5" | "I" | "X";

const MARKET_LINKED_GOALS = new Set(["savings", "child", "retirement"]);

export function stageOf(s: Session | undefined): Stage {
  if (!s) return "A";
  if (s.endedThisTurn) return "X";
  switch (s.state) {
    case "status":
      return "I";
    case "verify":
      return s.intent === "status" ? "I" : "H1";
    case "collect":
      return "H2";
    case "documents":
      return "H3";
    case "review":
      return "H4";
    case "submitted":
      return s.submittedId && s.outcome === "applied" ? "H5" : "I";
    case "cover":
      return "F";
    case "explore":
      return "C";
  }
  if (s.shortlisted.length && s.plansShown) return "C";
  if (s.goal || s.dob || s.income || s.family) return "B";
  return "A";
}

export type Fact = "goal" | "date_of_birth" | "income_band" | "dependants" | "risk_appetite" | "horizon_years" | "tobacco_use" | "existing_cover";

// The facts Disha needs before recommending, in the playbook's discovery order.
export function missingFacts(s: Session): Fact[] {
  const out: Fact[] = [];
  if (!s.goal) out.push("goal");
  if (s.goal === "protection" && !s.family) out.push("dependants");
  if (!s.dob) out.push("date_of_birth");
  if (!s.income) out.push("income_band");
  // Cover is sized as 10 to 15 times income minus the cover they already hold, so a family plan needs it known.
  // Demo rehearsal 14 Dec: Disha assumed "no existing cover" without asking.
  if (s.goal === "protection" && s.family && s.family !== "none" && s.existingCover === undefined) out.push("existing_cover");
  if (s.goal && MARKET_LINKED_GOALS.has(s.goal)) {
    if (!s.riskAppetite) out.push("risk_appetite");
    if (s.horizonYears === undefined) out.push("horizon_years");
    // A family that depends on them and no known life cover: protection may come first (rankPlans), so ask once.
    // Live run 12 Dec: a customer with twins, a home loan and no cover was shown two savings plans first.
    if (s.family && s.family !== "none" && s.existingCover === undefined) out.push("existing_cover");
  }
  return out;
}

// Before a term premium is quoted or an application starts, tobacco use must be known.
export function missingBeforeQuote(s: Session): Fact[] {
  return s.goal === "protection" && s.smoker === undefined ? ["tobacco_use"] : [];
}

export const APPLY_STAGES: Stage[] = ["H1", "H2", "H3", "H4"];

// Which tools each stage allows. Tools not listed for a stage are refused with the reason and the allowed moves.
// Always allowed: reading the session, saving needs, quick replies, a quote, a callback, a status lookup.
const ALWAYS = ["get_customer_context", "save_needs", "show_quick_replies", "get_indicative_quote", "request_human_callback",
  "check_application_status", "show_comparison", "respond_to_offer", "request_application_change"];
const POLICY: Record<Stage, string[]> = {
  A: ["ask_date_of_birth", "show_plan_cards", "show_cover_picker"],
  B: ["ask_date_of_birth", "show_plan_cards", "show_cover_picker"],
  C: ["ask_date_of_birth", "show_plan_cards", "show_cover_picker", "continue_application"],
  F: ["show_cover_picker", "continue_application", "show_plan_cards"],
  H1: ["continue_application", "show_cover_picker", "show_plan_cards"],
  H2: ["continue_application", "show_cover_picker", "show_plan_cards"],
  H3: ["continue_application", "show_cover_picker", "show_plan_cards"],
  H4: ["continue_application", "submit_application", "show_cover_picker", "show_plan_cards"],
  H5: ["show_plan_cards", "show_cover_picker", "ask_date_of_birth"],
  I: ["show_plan_cards", "show_cover_picker", "ask_date_of_birth", "continue_application"],
  X: [],
};

export function allowedTools(stage: Stage): string[] {
  return [...ALWAYS, ...POLICY[stage]];
}

// Words that mean the customer asked to see plans or options (en, hi, hinglish, mr, ta).
const ASKS_FOR_PLANS = /\b(plans?|options?|policies|policy|recommend|suggest|which one|show me|dikhao|dikhaiye|batao|bataiye|sujhao)\b|प्लान|प्लॅन|विकल्प|पर्याय|सुझा|दिखा|सुचवा|दाखवा|திட்ட|பரிந்துரை|காட்டு/i;

export function asksForPlans(text: string): boolean {
  return ASKS_FOR_PLANS.test(text);
}

export type Refusal = { refused: true; reason: string; stage: Stage; allowed_next: string[]; shown_to_customer: string[] };

// The stage gate every function tool passes before its handler runs.
export function stageGate(s: Session, name: string, text: string, tapped: boolean): Refusal | null {
  const stage = stageOf(s);
  const allowed = allowedTools(stage);
  const no = (reason: string): Refusal => ({ refused: true, reason, stage, allowed_next: allowed, shown_to_customer: [] });
  if (stage === "X" && !ALWAYS.includes(name)) return no("a human callback was just booked this turn; confirm it in text and stop selling");
  if (!allowed.includes(name)) {
    if (name === "submit_application") return no("the application is not at the review step yet; use continue_application to show the next step");
    if (name === "continue_application") return no("no plan has been picked yet; recommend first, and use show_cover_picker when the customer picks one");
    if (name === "ask_date_of_birth") return no("the date of birth comes from the proposal form at this stage; do not ask for it separately");
    return no(`${name} is not used at this point of the journey`);
  }
  // A callback only when the customer wants one: they asked for a person, said yes to Disha's offer, are in
  // distress, or a document failed twice. On a question the knowledge base can answer, Disha answers instead
  // (the KB gold set caught five callbacks booked without asking).
  if (name === "request_human_callback" && stage !== "X" && !tapped && !callbackWanted(s, text)) {
    return no("the customer did not ask for a person. Answer from the knowledge base: search again with other words and without a product filter. If it still has nothing, say you are not sure and ASK whether they would like a callback; book it only after they say yes");
  }
  // Mid-application, plan cards only when the customer asks for other plans.
  if (name === "show_plan_cards" && (APPLY_STAGES.includes(stage) || stage === "F") && !tapped && !asksForPlans(text)) {
    return no("the customer is applying for a plan; show other plans only if they ask for them");
  }
  // Recommend only once the minimum facts are known, unless the customer asked to see plans now.
  if (name === "show_plan_cards" && !asksForPlans(text)) {
    const missing = missingFacts(s).filter((f) => f !== "goal");
    if (missing.length) return no(`ask for ${missing[0].replace(/_/g, " ")} first (missing: ${missing.join(", ")}); one question per turn`);
  }
  if (name === "show_cover_picker" && !tapped && missingBeforeQuote(s).length && !APPLY_STAGES.includes(stage)) {
    return no("ask whether they have used tobacco in the last 12 months first; it changes the premium");
  }
  return null;
}

export function callbackWanted(s: Session, text: string): boolean {
  return asksForPerson(text) || distressed(text) || acceptsCallbackOffer(text, s.lastReply)
    || Object.values(s.reuploads ?? {}).some((n) => n >= 2);
}

export function ageOf(s: Session): number | null {
  return s.dob ? ageFrom(s.dob) : null;
}

// Cards that show the customer's own saved data (spec.yaml personal_data_widgets): only after mobile OTP.
export const PERSONAL_DATA_CARDS = new Set(["form", "upload", "extracted", "review", "tracker", "offer"]);

export function personalCardAllowed(s: Session, kind: string): boolean {
  return !PERSONAL_DATA_CARDS.has(kind) || s.verified;
}
