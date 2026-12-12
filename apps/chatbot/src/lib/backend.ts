import "server-only";
import type { Application, InfoRequest } from "./store";

// Server-only client for the FastAPI customer API. Enabled with STORE_MODE=backend.
// BACKEND_SERVICE_KEY is a server env var: it never reaches the browser.
export const backendEnabled = () => process.env.STORE_MODE === "backend";
const BASE = () => (process.env.BACKEND_URL ?? "http://localhost:8000").replace(/\/$/, "");

export type ToolLog = { name: string; args: Record<string, unknown>; result: Record<string, unknown>; ok: boolean; duration_ms: number };

export class BackendError extends Error {
  constructor(public status: number, public detail: string) {
    super(`backend ${status}: ${detail}`);
  }
}

async function call<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { "X-Service-Key": process.env.BACKEND_SERVICE_KEY ?? "dev-service-key" };
  let body = init.body;
  if (init.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.json);
  }
  const res = await fetch(`${BASE()}${path}`, { ...init, headers, body, cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = JSON.stringify((await res.json()).detail);
    } catch {}
    throw new BackendError(res.status, detail);
  }
  return (res.headers.get("content-type") ?? "").includes("json") ? res.json() : (res.arrayBuffer() as Promise<T>);
}

// Wraps a call so the chat transcript in the staff portal shows it as a tool call.
async function tool<T>(log: ToolLog[] | undefined, name: string, args: Record<string, unknown>, fn: () => Promise<T>): Promise<T> {
  const t0 = Date.now();
  try {
    const r = await fn();
    log?.push({ name, args, result: summarise(r), ok: true, duration_ms: Date.now() - t0 });
    return r;
  } catch (e) {
    log?.push({ name, args, result: { error: String(e) }, ok: false, duration_ms: Date.now() - t0 });
    throw e;
  }
}
function summarise(r: unknown): Record<string, unknown> {
  if (r && typeof r === "object" && !Array.isArray(r)) {
    const o = r as Record<string, unknown>;
    return { id: o.id, status: o.status };
  }
  return { count: Array.isArray(r) ? r.length : undefined };
}

export type BackendApp = Application & {
  infoRequest: InfoRequest | null;
  lastMessage: string | null;
};

export type ExtractedDoc = { doc_type: string; label: string; filename?: string; extracted: { key: string; label: string; value: string; confidence: number; customer_value?: string }[] };

// draft_version is filled in with the backend version being confirmed; chat_draft_version is the chat draft the card showed.
export type ConsentEvidence = { tapped_at: string; token_hash: string; chat_draft_version: number; declaration_ticked: boolean; source: string };

export async function submitApplication(
  input: {
    mobile: string;
    lang: string;
    sessionId: string;
    productId: string;
    cover: number;
    term: number;
    premium: number;
    riders: string[];
    fields: Record<string, string>;
    docs: ExtractedDoc[];
    // Idempotency key (chat session + confirmed draft version): a retry after a lost response gets the same
    // application back instead of a second one (review item M1).
    clientRef: string;
    // The customer's Confirm tap as this server saw it; stored in the backend audit log (review item H6).
    consent: ConsentEvidence;
  },
  log?: ToolLog[],
): Promise<BackendApp> {
  return tool(log, "create_application", { product_id: input.productId, sum_assured: input.cover, confirm_token: "***", client_ref: input.clientRef }, async () => {
    const created = await call<{ id: string; version: number; status: string; existing?: boolean; documents?: number }>("/v1/applications", {
      method: "POST",
      json: {
        mobile: input.mobile, lang: input.lang, session_id: input.sessionId, product_id: input.productId,
        sum_assured: Math.round(input.cover), term: input.term, premium: Math.round(input.premium), riders: input.riders, fields: input.fields,
        client_ref: input.clientRef,
      },
    });
    if (created.existing && !["draft", "confirmed"].includes(created.status)) {
      // Already submitted by an earlier attempt whose response was lost: return that application as it stands.
      const mine = await call<BackendApp[]>(`/v1/customers/${input.mobile}/applications`);
      const found = mine.find((a) => a.id === created.id);
      if (found) return found;
    }
    if (!created.existing || !created.documents) {
      for (const d of input.docs) {
        await call(`/v1/applications/${created.id}/documents`, { method: "POST", json: { mobile: input.mobile, ...d } });
      }
    }
    // Consent is bound to the exact version the customer saw; the backend refuses submit otherwise.
    if (created.status !== "confirmed") {
      await call(`/v1/applications/${created.id}/confirm`, { method: "POST", json: { version: created.version, mobile: input.mobile, consent: { ...input.consent, draft_version: created.version } } });
    }
    return call<BackendApp>(`/v1/applications/${created.id}/submit`, { method: "POST", json: { mobile: input.mobile } });
  });
}

export function listApplications(mobile: string, log?: ToolLog[]) {
  return tool(log, "get_application_status", { by: "mobile" }, () => call<BackendApp[]>(`/v1/customers/${mobile}/applications`));
}

// null = no match; "locked" = 3 wrong dates of birth for this ID in the last 15 minutes (the backend's own count).
export async function lookupApplication(appId: string, dob: string, log?: ToolLog[]): Promise<BackendApp | null | "locked"> {
  try {
    return await tool(log, "get_application_status", { by: "app_id_dob", application_id: appId }, () =>
      call<BackendApp>(`/v1/applications/${encodeURIComponent(appId)}/status?dob=${encodeURIComponent(dob)}`),
    );
  } catch (e) {
    if (e instanceof BackendError && e.status === 404) return null;
    if (e instanceof BackendError && e.status === 423) return "locked";
    throw e;
  }
}

export function requestChange(appId: string, mobile: string, kind: string, details: string, log?: ToolLog[]) {
  return tool(log, "record_change_request", { application_id: appId, kind }, () =>
    call<{ id: number; kind: string; material: boolean; status: string }>(`/v1/applications/${appId}/change-requests`, {
      method: "POST",
      json: { mobile, kind, details },
    }),
  );
}

export async function answerInfoRequest(appId: string, mobile: string, doc: ExtractedDoc, text: string, log?: ToolLog[]) {
  return tool(log, "submit_requested_info", { application_id: appId, doc_type: doc.doc_type }, async () => {
    await call(`/v1/applications/${appId}/documents`, { method: "POST", json: { mobile, ...doc } });
    return call<BackendApp>(`/v1/applications/${appId}/reply`, { method: "POST", json: { mobile, text } });
  });
}

// The customer's answer to a lower-cover offer. Only ever sent after an explicit tap or a "yes"/"no" the server
// checked in the customer's own words, for their own application (the backend checks the verified mobile).
export function respondToOffer(appId: string, mobile: string, accept: boolean, log?: ToolLog[]) {
  return tool(log, "submit_offer_response", { application_id: appId, accept }, () =>
    call<BackendApp>(`/v1/applications/${encodeURIComponent(appId)}/offer-response`, { method: "POST", json: { mobile, accept } }),
  );
}

export type Update = { kind: string; text: string; application: BackendApp; previews: { channel: string; text: string }[] };
export function sessionUpdates(sessionId: string, mobile?: string) {
  const q = mobile ? `?mobile=${mobile}` : "";
  return call<Update[]>(`/v1/chat/sessions/${encodeURIComponent(sessionId)}/updates${q}`);
}

export function fetchPdf(appId: string) {
  return call<ArrayBuffer>(`/v1/applications/${encodeURIComponent(appId)}/pdf`);
}

export function logTurn(body: {
  session_id: string;
  lang: string;
  mobile?: string;
  user_text?: string;
  assistant_text: string;
  steps: string[];
  widgets: string[];
  latency_ms: number;
  error?: string;
  tool_calls: ToolLog[];
  outcome?: string;
  agent_version?: string;
}) {
  return call("/v1/chat/log", { method: "POST", json: body }).catch((e) => console.warn("chat log failed", e));
}

// Chat-server working state (sessions, saved drafts, upload extractions). See persist.ts.
export async function getState<T>(key: string): Promise<T | null> {
  try {
    return (await call<{ value: T }>(`/v1/state/${encodeURIComponent(key)}`)).value;
  } catch (e) {
    if (e instanceof BackendError && e.status === 404) return null;
    throw e;
  }
}

export function putState(key: string, value: unknown) {
  return call(`/v1/state/${encodeURIComponent(key)}`, { method: "PUT", json: { value } });
}
