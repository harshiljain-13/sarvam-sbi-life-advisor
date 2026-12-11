import "server-only";
import { backendEnabled, getState, putState } from "../../backend";
import type { RealExtraction } from "../mock-agent";
import { createConversation, filePart, runOnce } from "./api";

// doc-extractor runs inside the upload request, while the file bytes are in hand, and the result is stored
// (in the backend with STORE_MODE=backend, else in this instance's memory) under the upload id. The chat turn
// that follows reads it from there, so it works even when the two requests land on different instances.
// Files are synthetic and are never stored; only the extracted fields are.

type Raw = {
  doc_type?: string;
  legible?: boolean;
  is_synthetic_or_sample?: boolean;
  warnings?: string[];
  fields?: { key: string; label: string; value: string; confidence: number }[];
};

const g = globalThis as unknown as { __extractions?: Map<string, Raw> };
const mem: Map<string, Raw> = (g.__extractions ??= new Map());

const EXTRACTOR = () => process.env.SARVAM_EXTRACTOR_AGENT_ID ?? "";

export async function extractAndStore(uploadId: string, bytes: Uint8Array<ArrayBuffer>, mime: string, name: string): Promise<void> {
  if (!EXTRACTOR()) return;
  const conv = await createConversation(EXTRACTOR(), undefined, `extract ${uploadId.slice(0, 8)}`);
  const file = await filePart(conv, bytes, name || "document", mime);
  const { output } = await runOnce(EXTRACTOR(), conv, [{ type: "text", text: "Extract the fields from this document." }, file]);
  const raw = (output && typeof output === "object" ? output : {}) as Raw;
  if (backendEnabled()) await putState(`upload:${uploadId}`, raw);
  else {
    while (mem.size >= 100) mem.delete(mem.keys().next().value as string);
    mem.set(uploadId, raw);
  }
}

const ID_KEYS = new Set(["fullName", "pan", "dob"]);
const INCOME_KEYS = new Set(["employer", "annualIncome"]);
const KIND_LABEL: Record<string, string> = {
  pan_card: "PAN card", aadhaar_card: "Aadhaar card", salary_slip: "Salary slip", itr: "Income tax return",
  form16: "Form 16", bank_statement: "Bank statement", other: "Document",
};

export async function readExtraction(uploadId: string, docType: "id" | "income"): Promise<RealExtraction | null> {
  const o: Raw | null = backendEnabled() ? await getState<Raw>(`upload:${uploadId}`) : mem.get(uploadId) ?? null;
  if (!o || !Array.isArray(o.fields)) return null;
  const keep = docType === "id" ? ID_KEYS : INCOME_KEYS;
  const fields = o.fields.filter((f) => keep.has(f.key) && f.value).map((f) => ({
    key: f.key, label: f.label, value: String(f.value), confidence: Math.max(0, Math.min(1, Number(f.confidence) || 0)),
  }));
  // Sample/specimen markings are expected in this demo, so they are not worth a warning to the customer.
  const warnings = (o.warnings ?? []).filter((w) => !/specimen|synthetic|sample|not a real/i.test(w));
  if (o.legible === false && !warnings.length) warnings.push("The image is hard to read.");
  return { label: `${KIND_LABEL[o.doc_type ?? "other"] ?? "Document"}${o.is_synthetic_or_sample ? " (synthetic)" : ""}`, warnings, fields };
}
