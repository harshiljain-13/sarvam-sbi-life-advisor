// Link from a portal conversation to its live Langfuse trace. The chatbot exports every live turn to one trace per
// chat session (apps/chatbot/src/lib/langfuse.ts) whose id is the first 32 hex characters of
// sha256("disha-live/<session id>"), so the portal can build the link without asking anyone.
// NEXT_PUBLIC_LANGFUSE_PROJECT_URL is the project's URL, e.g. https://us.cloud.langfuse.com/project/<project id>.

export const LANGFUSE_PROJECT_URL = (process.env.NEXT_PUBLIC_LANGFUSE_PROJECT_URL ?? "").replace(/\/+$/, "");

export async function liveTraceId(sessionId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`disha-live/${sessionId}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export async function liveTraceUrl(sessionId: string): Promise<string | null> {
  if (!LANGFUSE_PROJECT_URL) return null;
  return `${LANGFUSE_PROJECT_URL}/traces/${await liveTraceId(sessionId)}`;
}
