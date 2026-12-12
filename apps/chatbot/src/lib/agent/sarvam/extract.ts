import "server-only";
import { backendEnabled, getState, putState } from "../../backend";
import type { RealExtraction } from "../mock-agent";
import { createConversation, filePart, runOnce } from "./api";

// doc-extractor runs inside the upload request, while the file bytes are in hand, and the result is stored
// (in the backend with STORE_MODE=backend, else in this instance's memory) under the upload id. The chat turn
// that follows reads it from there, so it works even when the two requests land on different instances.
// Files are synthetic and are never stored; only the extracted fields are.

// Two shapes: the eval contract (evals/extraction/schema.py, doc-extractor v3+: document_type, status, snake_case
// fields, issues, note_for_customer) and the earlier one (doc_type, legible, camelCase fields, warnings). Both are
// read, so the chatbot keeps working whichever agent version is live.
type Raw = {
  document_type?: string;
  status?: "ok" | "reupload" | "wrong_type" | "not_a_document";
  issues?: string[];
  note_for_customer?: string;
  doc_type?: string;
  legible?: boolean;
  is_synthetic_or_sample?: boolean;
  warnings?: string[];
  fields?: { key: string; label?: string; value: string | null; confidence: number }[];
};

const g = globalThis as unknown as { __extractions?: Map<string, Raw> };
const mem: Map<string, Raw> = (g.__extractions ??= new Map());

const EXTRACTOR = () => process.env.SARVAM_EXTRACTOR_AGENT_ID ?? "";

const SLOT_NAMES: Record<string, string> = { id: "id (photo ID)", income: "income (income proof)", address: "address (address proof)" };

export async function extractAndStore(uploadId: string, bytes: Uint8Array<ArrayBuffer>, mime: string, name: string, slot = "id"): Promise<void> {
  if (!EXTRACTOR()) return;
  const conv = await createConversation(EXTRACTOR(), undefined, `extract ${uploadId.slice(0, 8)}`);
  const file = await filePart(conv, bytes, name || "document", mime);
  const { output } = await runOnce(EXTRACTOR(), conv, [{ type: "text", text: `Upload slot: ${SLOT_NAMES[slot] ?? SLOT_NAMES.id}. Extract the fields from this document.` }, file]);
  const raw = (output && typeof output === "object" ? output : {}) as Raw;
  if (backendEnabled()) await putState(`upload:${uploadId}`, raw);
  else {
    while (mem.size >= 100) mem.delete(mem.keys().next().value as string);
    mem.set(uploadId, raw);
  }
}

const ID_KEYS = new Set(["fullName", "pan", "dob"]);
// documentPeriod / assessmentYear carry the document's own date to the underwriting rule UW-DOC-03 (policy G-DOC-3).
const INCOME_KEYS = new Set(["employer", "annualIncome", "documentPeriod", "assessmentYear"]);
const KIND_LABEL: Record<string, string> = {
  pan_card: "PAN card", aadhaar_card: "Aadhaar card", salary_slip: "Salary slip", itr: "Income tax return",
  form16: "Form 16", bank_statement: "Bank statement", other: "Document", pan: "PAN card", aadhaar: "Aadhaar card", none: "Image",
};
// Contract keys -> the keys the application form uses. Monthly figures become annual here, labelled as such; the
// extractor itself never computes (evals check that it copies what is printed).
const NAME_KEYS = ["name", "employee_name", "account_holder_name"];

function fromContract(o: Raw): { key: string; label: string; value: string; confidence: number }[] {
  const got = new Map((o.fields ?? []).filter((f) => f.value !== null && f.value !== undefined && f.value !== "").map((f) => [f.key, f]));
  const out: { key: string; label: string; value: string; confidence: number }[] = [];
  const nameF = NAME_KEYS.map((k) => got.get(k)).find(Boolean);
  if (nameF) out.push({ key: "fullName", label: "Name", value: String(nameF.value), confidence: nameF.confidence });
  const pan = got.get("pan_number");
  if (pan) out.push({ key: "pan", label: "PAN", value: String(pan.value), confidence: pan.confidence });
  const dob = got.get("dob");
  if (dob) out.push({ key: "dob", label: "Date of birth", value: String(dob.value), confidence: dob.confidence });
  const emp = got.get("employer_name") ?? got.get("bank_name");
  if (emp && got.has("employer_name")) out.push({ key: "employer", label: "Employer", value: String(emp.value), confidence: emp.confidence });
  const annual = got.get("gross_total_income");
  const monthly = got.get("gross_monthly") ?? got.get("salary_credit_monthly");
  if (annual) out.push({ key: "annualIncome", label: "Annual income", value: String(annual.value).replace(/\D/g, ""), confidence: annual.confidence });
  else if (monthly && Number(String(monthly.value).replace(/\D/g, ""))) {
    out.push({ key: "annualIncome", label: "Annual income (12 x monthly)", value: String(Number(String(monthly.value).replace(/\D/g, "")) * 12), confidence: Math.min(monthly.confidence, 0.85) });
  }
  const period = got.get("pay_period") ?? got.get("period_to");
  if (period) out.push({ key: "documentPeriod", label: got.has("pay_period") ? "Pay period" : "Statement up to", value: String(period.value), confidence: period.confidence });
  const ay = got.get("assessment_year");
  if (ay) out.push({ key: "assessmentYear", label: "Assessment year", value: String(ay.value), confidence: ay.confidence });
  return out;
}

export async function readExtraction(uploadId: string, docType: "id" | "income"): Promise<RealExtraction | null> {
  const o: Raw | null = backendEnabled() ? await getState<Raw>(`upload:${uploadId}`) : mem.get(uploadId) ?? null;
  if (!o || !Array.isArray(o.fields)) return null;
  const keep = docType === "id" ? ID_KEYS : INCOME_KEYS;
  const contract = typeof o.document_type === "string";
  const all = contract
    ? fromContract(o)
    : o.fields.map((f) => ({ key: f.key, label: f.label ?? f.key, value: String(f.value ?? ""), confidence: Number(f.confidence) || 0 }));
  const fields = all.filter((f) => keep.has(f.key) && f.value).map((f) => ({ ...f, confidence: Math.max(0, Math.min(1, Number(f.confidence) || 0)) }));
  const kind = (contract ? o.document_type : o.doc_type) ?? "other";
  if (contract) {
    const flags = (o.issues ?? []).filter((i) => ["possible_tampering", "inconsistent_numbers", "stale", "multiple_documents"].includes(i));
    const warnings = flags.length && o.note_for_customer ? [o.note_for_customer] : [];
    const retry = o.status && o.status !== "ok" ? o.status : undefined;
    return { label: KIND_LABEL[kind] ?? "Document", warnings, fields, retry, issues: o.issues ?? [] };
  }
  // Sample/specimen markings are expected in this demo, so they are not worth a warning to the customer.
  const warnings = (o.warnings ?? []).filter((w) => !/specimen|synthetic|sample|not a real/i.test(w));
  if (o.legible === false && !warnings.length) warnings.push("The image is hard to read.");
  return { label: `${KIND_LABEL[kind] ?? "Document"}${o.is_synthetic_or_sample ? " (synthetic)" : ""}`, warnings, fields };
}
