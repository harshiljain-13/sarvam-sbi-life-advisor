import "server-only";

// Minimal Sarvam Managed Agents client for the chatbot's server routes. The browser never calls Sarvam:
// SARVAM_API_KEY lives only in the server's environment. Wire format follows sarvam-agents-client 0.8.1
// (POST /v1/conversations, POST /v1/responses with stream, POST /v1/conversations/{id}/tool-results).

const BASE = process.env.SARVAM_API_BASE_URL ?? "https://chat.sarvamclaw.sarvam.ai";

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json", "X-Panja-Origin": "managed_agents", ...extra };
  const key = process.env.SARVAM_API_KEY;
  // Without a key (a dev sandbox whose proxy injects the header) the request goes out without one.
  if (key) h.Authorization = `Bearer ${key}`;
  return h;
}

export class SarvamError extends Error {
  constructor(public status: number, public body: string) {
    super(`sarvam ${status}: ${body.slice(0, 300)}`);
  }
}

async function call(path: string, init: RequestInit & { idempotencyKey?: string } = {}): Promise<Response> {
  const extra: Record<string, string> = {};
  if (init.idempotencyKey) extra["Idempotency-Key"] = init.idempotencyKey;
  const res = await fetch(`${BASE}${path}`, { ...init, headers: headers(extra), cache: "no-store" });
  if (!res.ok) throw new SarvamError(res.status, await res.text().catch(() => ""));
  return res;
}

// endUserId scopes a customer conversation (disha-advisor requires one). Leave it out for one-shot agents:
// artifact uploads into end-user conversations currently fail with CHAT_NOT_FOUND (seen 2026-12-11).
export async function createConversation(agentId: string, endUserId: string | undefined, title: string): Promise<string> {
  const res = await call("/v1/conversations", {
    method: "POST",
    body: JSON.stringify(endUserId ? { agentId, endUserId, title } : { agentId, title }),
  });
  const j = (await res.json()) as { id: string };
  return j.id;
}

export type StreamEvent = { type: string; [k: string]: unknown };

// Parse a server-sent-events body into JSON events (pings and [DONE] skipped).
export async function* sse(res: Response): AsyncGenerator<StreamEvent> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let data: string[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).replace(/\r$/, "");
      buf = buf.slice(nl + 1);
      if (line === "") {
        if (data.length) {
          const payload = data.join("\n");
          data = [];
          if (payload === "[DONE]") return;
          try {
            yield JSON.parse(payload) as StreamEvent;
          } catch {
            /* ignore malformed frame */
          }
        }
      } else if (line.startsWith(":")) {
        continue;
      } else if (line.startsWith("data:")) {
        data.push(line.slice(5).replace(/^ /, ""));
      }
    }
  }
}

export async function sendMessage(conversationId: string, agentId: string, messageId: string, text: string) {
  return call("/v1/responses", {
    method: "POST",
    body: JSON.stringify({
      id: conversationId,
      agentId,
      stream: true,
      message: { id: messageId, role: "user", parts: [{ type: "text", text }] },
    }),
  });
}

export async function postToolResults(
  conversationId: string,
  requestId: string,
  results: { toolCallId: string; output: string; isError?: boolean }[],
) {
  return call(`/v1/conversations/${encodeURIComponent(conversationId)}/tool-results`, {
    method: "POST",
    idempotencyKey: requestId,
    body: JSON.stringify({ requestId, stream: true, results: results.map((r) => ({ isError: false, ...r })) }),
  });
}

// One structured-output turn (doc-extractor): send, read the stream to the end, return text and output.
export async function runOnce(agentId: string, conv: string, parts: unknown[]): Promise<{ text: string; output: unknown }> {
  const res = await call("/v1/responses", {
    method: "POST",
    body: JSON.stringify({ id: conv, agentId, stream: true, message: { id: crypto.randomUUID(), role: "user", parts } }),
  });
  let text = "";
  let output: unknown = null;
  for await (const ev of sse(res)) {
    if (ev.type === "text-delta") text += String(ev.delta ?? "");
    else if (ev.type === "data-output") output = (ev.data as { output?: unknown })?.output ?? ev.data;
    else if (ev.type === "error") throw new SarvamError(500, String(ev.errorText ?? "turn error"));
  }
  return { text, output };
}

// Upload a file as a conversation artifact (mint URL, PUT bytes, commit) and return the message part.
export async function filePart(conversationId: string, bytes: Uint8Array<ArrayBuffer>, filename: string, mime: string) {
  const sizeBytes = bytes.byteLength;
  const mint = (await (await call("/v1/artifacts/upload-url", {
    method: "POST",
    body: JSON.stringify({ conversationId, filename, mimeType: mime, sizeBytes }),
  })).json()) as { uploadUrl: string; storagePath: string; artifactId?: string; uploadToken?: string };
  const put = await fetch(mint.uploadUrl, { method: "PUT", body: bytes, headers: { "Content-Type": mime } });
  if (!put.ok) throw new SarvamError(put.status, "artifact upload failed");
  const sha256Hex = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
  const committed = (await (await call("/v1/artifacts/commit", {
    method: "POST",
    body: JSON.stringify({
      conversationId, artifactId: mint.artifactId ?? mint.uploadToken, storagePath: mint.storagePath,
      filename, mimeType: mime, sizeBytes, sha256Hex,
    }),
  })).json()) as { artifactId?: string; id?: string };
  const artifactId = committed.artifactId ?? committed.id ?? mint.artifactId;
  return { type: "file", mediaType: mime, filename, providerMetadata: { custom: { artifactId, filename } } };
}
