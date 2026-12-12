// Turns an application's rule trace into what an underwriter reads: one flag per fired rule, with
// how far over the line it is, the evidence behind it and the ways to resolve it.
import { inr, inrExact } from "./format";
import type { Detail, Extracted, TraceItem, Verdict } from "./types";

export type Action = "approve" | "counter_offer" | "request_info" | "reject";
export type Src = "form" | "chat" | `doc:${number}`;

export const ACTION_FOR: Record<Verdict, Action> = { approve: "approve", refer: "request_info", decline: "reject" };

const NUMERIC = ["cover_to_income", "premium_to_income_pct", "bmi", "sum_assured", "min_income_confidence"];

/** The field a rule is really about: its first numeric condition, otherwise its first matched one. */
export function ruleField(t: TraceItem): string {
  const hit = t.conditions.filter((c) => c.matched !== false);
  return (hit.find((c) => NUMERIC.includes(c.field)) ?? hit.find((c) => !["age"].includes(c.field)) ?? hit[0] ?? t.conditions[0])?.field ?? "";
}

export type GaugeSpec = { value: number; limit: number; unit: string; low: boolean; label: string };
export function gauge(t: TraceItem): GaugeSpec | null {
  const c = t.conditions.find((x) => NUMERIC.includes(x.field) && x.matched !== false && typeof x.actual === "number");
  if (!c) return null;
  const v = Number(c.actual);
  const lim = Number(c.value);
  const low = c.op === "<" || c.op === "<=";
  const r1 = (n: number) => Math.round(n * 10) / 10;
  switch (c.field) {
    case "cover_to_income":
      return { value: r1(v), limit: lim, unit: "×", low, label: "times income" };
    case "premium_to_income_pct":
      return { value: r1(v), limit: lim, unit: "%", low, label: "of income" };
    case "sum_assured":
      return { value: r1(v / 1e5), limit: r1(lim / 1e5), unit: " L", low, label: "cover" };
    case "min_income_confidence":
      return { value: Math.round(v * 100), limit: Math.round(lim * 100), unit: "%", low, label: "read confidence" };
    case "bmi":
      return { value: r1(v), limit: lim, unit: "", low, label: "BMI" };
  }
  return null;
}

function num(x: unknown): number {
  const n = typeof x === "number" ? x : Number(x);
  return Number.isFinite(n) ? n : 0;
}

export function gapText(d: Detail, t: TraceItem): string {
  const f = d.assessment?.features ?? {};
  const c = t.conditions.find((x) => NUMERIC.includes(x.field) && x.matched !== false);
  const income = num(f.annual_income);
  switch (c?.field) {
    case "cover_to_income": {
      const allowed = Number(c.value) * income;
      return `${inr(d.sum_assured - allowed)} of cover above what ${c.value}× income allows (${inr(allowed)}).`;
    }
    case "premium_to_income_pct":
      return `The premium takes ${num(f.premium_to_income_pct)}% of income every year for ${d.term} years.`;
    case "sum_assured":
      return `Above ${inr(Number(c.value))} a medical exam is normally required.`;
    case "min_income_confidence":
      return "The income figure could not be read clearly enough to rely on.";
    case "bmi":
      return "Height and weight are self-reported in chat, not measured.";
  }
  return "";
}

export type Evidence = { k: string; v: string; src: Src; lab: string } | { quote: string; en?: string | null; src: "chat"; lab: string };

export function docRows(d: Detail) {
  return d.documents.flatMap((doc) => doc.extracted.map((x) => ({ doc, x, mismatch: isMismatch(x), low: x.confidence < 0.75 })));
}
// Same test as the rules engine (policy G-DOC-1): money within 10% of what the customer typed is the same answer;
// text is compared ignoring case and spacing.
const MONEY_KEYS = new Set(["annualIncome", "grossIncome", "income"]);
export function isMismatch(x: Extracted) {
  if (x.customer_value == null || x.customer_value === "") return false;
  if (MONEY_KEYS.has(x.key)) {
    const a = Number(String(x.customer_value).replace(/[^\d.]/g, "")), b = Number(String(x.value).replace(/[^\d.]/g, ""));
    if (a && b) return Math.abs(a - b) > 0.1 * Math.max(a, 1);
  }
  const norm = (v: unknown) => String(v ?? "").replace(/\s+/g, "").toLowerCase();
  return norm(x.customer_value) !== norm(x.value);
}
export const showVal = (key: string, v: string | undefined | null) => (v == null || v === "" ? "-" : key === "annualIncome" ? inrExact(v) : v);

const clean = (s: string) => s.replace(/ \(synthetic\)/, "");

const INCOME_RE = /income|salary|earn|ctc|lakh|lac|कमा|आय|सैलरी|वेतन|तनख|लाख|पगार|उत्पन्न|சம்பள|வருமான/i;

function chatQuote(d: Detail): Evidence[] {
  const t = d.transcript.find((m) => m.role === "user" && INCOME_RE.test(m.text));
  if (!t) return [];
  const at = new Date(t.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  return [{ quote: t.text, en: t.text_en, src: "chat", lab: `Chat, ${at}` }];
}

export function evidence(d: Detail, t: TraceItem): Evidence[] {
  const fl = d.fields;
  const form = (k: string, v: string): Evidence => ({ k, v: v || "-", src: "form", lab: "Proposal form" });
  const incomeDoc = d.documents.find((x) => x.doc_type === "income");
  const incomeX = incomeDoc?.extracted.find((x) => x.key === "annualIncome");
  const income: Evidence = incomeDoc && incomeX
    ? { k: "Annual income", v: inrExact(incomeX.value), src: `doc:${incomeDoc.id}`, lab: `${incomeDoc.label.replace(/ \(synthetic\)/, "")}, read at ${Math.round(incomeX.confidence * 100)}%` }
    : form("Annual income", inrExact(fl.annualIncome));
  const field = ruleField(t);
  switch (field) {
    case "cover_to_income":
      return [form("Cover asked for", `${inr(d.sum_assured)} for ${d.term} years`), income, form("Nominee", [fl.nomineeName, fl.nomineeRelation && `(${fl.nomineeRelation.toLowerCase()})`].filter(Boolean).join(" ")), form("Existing cover", fl.existingCover && fl.existingCover !== "0" ? inrExact(fl.existingCover) : "None"), ...chatQuote(d)];
    case "premium_to_income_pct":
      return [form("Premium", `${inrExact(d.premium)} a year`), income];
    case "has_diabetes":
    case "has_hypertension":
    case "has_heart_condition":
    case "has_cancer":
    case "condition_text_unread": {
      const med = d.documents.find((x) => x.doc_type === "medical");
      return [form("Disclosed", [fl.conditions, fl.conditionsOther].filter(Boolean).join(": ")), med ? { k: "Medical report", v: "Uploaded", src: `doc:${med.id}`, lab: med.label } : form("Medical report", "Not uploaded")];
    }
    case "bmi":
      return [form("Height, weight", `${fl.height ?? "-"} cm, ${fl.weight ?? "-"} kg`), form("BMI", String(d.assessment?.features.bmi ?? "-"))];
    case "hazardous_occupation":
    case "occupation_text_unread":
      return [form("Occupation", [fl.occupation, fl.occupationOther].filter(Boolean).join(": ")), form("Employer", fl.employer ?? "")];
    case "sum_assured":
      return [form("Sum assured", inrExact(d.sum_assured)), form("Medical exam", "Not scheduled")];
    case "doc_mismatch_count":
      return docRows(d)
        .filter((r) => r.mismatch)
        .flatMap((r) => [
          { k: `${r.x.label} on ${r.doc.label.replace(/ \(synthetic\)/, "").toLowerCase()}`, v: showVal(r.x.key, r.x.value), src: `doc:${r.doc.id}` as Src, lab: r.doc.label.replace(/ \(synthetic\)/, "") },
          form(`${r.x.label} typed`, showVal(r.x.key, r.x.customer_value)),
        ]);
    case "income_proof_missing":
    case "min_income_confidence":
      return [incomeDoc ? income : form("Income proof", "Not uploaded")];
    case "income_proof_age_months":
    case "tax_proof_years_behind":
      return incomeDoc ? [{ k: "Income proof", v: String(d.assessment?.features.income_proof_dates ?? "Out of date"), src: `doc:${incomeDoc.id}`, lab: clean(incomeDoc.label) }] : [];
    case "age_below_entry":
    case "age_above_entry": {
      const pan = d.documents.find((x) => x.extracted.some((e) => e.key === "dob"));
      const dob = pan?.extracted.find((e) => e.key === "dob");
      return [form("Date of birth", fl.dob ?? ""), ...(pan && dob ? [{ k: "Date of birth on document", v: dob.value, src: `doc:${pan.id}` as Src, lab: pan.label.replace(/ \(synthetic\)/, "") }] : [])];
    }
    case "dob_missing":
    case "income_missing":
    case "height_weight_missing":
      return t.conditions.filter((c) => c.matched).map((c) => form(c.field.replace(/_missing$/, "").replace(/_/g, " "), "Missing"));
  }
  return [];
}

export type Fix = { act: Action; item?: string; reason?: string; label: string };

export function fixes(d: Detail, t: TraceItem): Fix[] {
  const field = ruleField(t);
  const out: Fix[] = [];
  if (d.offer && d.offer.rule === t.id) out.push({ act: "counter_offer", label: `Offer ${inr(d.offer.sum_assured)} instead (${d.offer.multiple}× income)` });
  const add = (f: Fix) => out.push(f);
  switch (field) {
    case "cover_to_income":
      add({ act: "request_info", item: "income_proof", label: "Ask for household income proof" });
      break;
    case "premium_to_income_pct":
      add({ act: "request_info", item: "income_proof", label: "Ask for income proof" });
      break;
    case "has_diabetes":
    case "has_hypertension":
      add({ act: "request_info", item: "medical_report", label: "Ask for the latest HbA1c or BP report" });
      break;
    case "has_heart_condition":
    case "has_cancer":
      add({ act: "reject", reason: "medical_history", label: "Decline on health" });
      add({ act: "request_info", item: "medical_report", label: "Ask for the specialist's report" });
      break;
    case "bmi":
      if (t.outcome === "decline") add({ act: "reject", reason: "medical_history", label: "Decline on health" });
      add({ act: "request_info", item: "medical_report", label: "Ask for a measured height and weight" });
      break;
    case "hazardous_occupation":
      add({ act: "request_info", item: "clarification", label: "Ask about exact duties" });
      break;
    case "sum_assured":
      add({ act: "request_info", item: "medical_report", label: "Ask for a medical exam" });
      break;
    case "doc_mismatch_count":
      add({ act: "request_info", item: "clarification", label: "Ask which value is right" });
      break;
    case "income_proof_missing":
    case "min_income_confidence":
      add({ act: "request_info", item: "income_proof", label: "Ask for a clearer slip or the ITR" });
      break;
    case "income_proof_age_months":
    case "tax_proof_years_behind":
      add({ act: "request_info", item: "income_proof", label: "Ask for a recent slip or the latest Form 16" });
      break;
    case "age_below_entry":
    case "age_above_entry":
      add({ act: "reject", reason: "age_outside_band", label: "Decline: outside entry age" });
      break;
    default:
      add({ act: "request_info", item: "clarification", label: "Ask the customer to fill the gap" });
  }
  return out;
}

export function reasonFor(t: TraceItem | undefined): string {
  const f = t ? ruleField(t) : "";
  if (f === "cover_to_income" || f === "premium_to_income_pct") return "cover_vs_income";
  if (f.startsWith("has_") || f === "bmi" || f === "condition_text_unread") return "medical_history";
  if (f.startsWith("age_")) return "age_outside_band";
  if (f.startsWith("doc_") || f.includes("income_") || f.includes("proof")) return "documents";
  if (f.includes("occupation")) return "occupation";
  return "other";
}

export const isOverride = (act: Action, v: Verdict | undefined) => ((act === "approve" || act === "counter_offer") && v === "decline") || (act === "reject" && v === "approve");

const titleCase = (w: string) => (w && w === w.toUpperCase() ? w.charAt(0) + w.slice(1).toLowerCase() : w);
export const firstName = (d: Detail) => titleCase((d.fields.fullName ?? d.customer).split(" ")[0]);
