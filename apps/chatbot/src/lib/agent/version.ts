import "server-only";

// The agent label logged with every turn, so the staff portal's Conversations page shows which agent answered:
// "disha-advisor v7" for the live Sarvam agent, "mock-0.1" for the deterministic stand-in. The live version is
// read from Sarvam (GET /v2/agents/{id}, a free read) and cached for five minutes, so a version switch shows up
// in the portal within minutes without a redeploy. SARVAM_DISHA_AGENT_VERSION pins it (useful in tests).

export const MOCK_AGENT_VERSION = "mock-0.1";
const TTL_MS = 5 * 60 * 1000;
let cache: { label: string; at: number } | null = null;

let modelCache: { model: string; at: number } | null = null;

export function resetAgentVersionCache() {
  cache = null;
  modelCache = null;
}

// The model behind the live Disha version (review item H3: every turn and run records which model answered), read
// from that version's agent.json, e.g. "sarvam-105b (fallback deepseekv4.1-flash-1017)". Cached like the version.
export async function agentModel(fetcher: typeof fetch = fetch): Promise<string> {
  if (process.env.AGENT_MODE !== "sarvam") return "none (deterministic mock)";
  if (modelCache && Date.now() - modelCache.at < TTL_MS) return modelCache.model;
  const v = (await agentVersion(fetcher)).match(/v(\d+)$/)?.[1];
  const id = process.env.SARVAM_DISHA_AGENT_ID ?? "";
  let model = "unknown";
  if (v && id) {
    try {
      const base = process.env.SARVAM_API_BASE_URL ?? "https://chat.sarvamclaw.sarvam.ai";
      const headers: Record<string, string> = { "X-Panja-Origin": "managed_agents" };
      if (process.env.SARVAM_API_KEY) headers.Authorization = `Bearer ${process.env.SARVAM_API_KEY}`;
      const res = await fetcher(`${base}/v2/agents/${encodeURIComponent(id)}/versions/${v}`, {
        headers, cache: "no-store", signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const j = (await res.json()) as { files?: { path: string; data: string }[] };
        const cfg = JSON.parse(j.files?.find((f) => f.path === "agent.json")?.data ?? "{}") as { model?: string; fallback?: string[] };
        if (cfg.model) model = `${cfg.model}${cfg.fallback?.length ? ` (fallback ${cfg.fallback.join(", ")})` : ""}`.slice(0, 80);
      }
    } catch {
      // Unknown model: log "unknown" rather than block the turn log.
    }
  }
  modelCache = { model, at: Date.now() };
  return model;
}

export async function agentVersion(fetcher: typeof fetch = fetch): Promise<string> {
  if (process.env.AGENT_MODE !== "sarvam") return MOCK_AGENT_VERSION;
  const pinned = process.env.SARVAM_DISHA_AGENT_VERSION;
  if (pinned) return label(pinned);
  if (cache && Date.now() - cache.at < TTL_MS) return cache.label;
  const id = process.env.SARVAM_DISHA_AGENT_ID ?? "";
  let out = "disha-advisor";
  if (id) {
    try {
      const base = process.env.SARVAM_API_BASE_URL ?? "https://chat.sarvamclaw.sarvam.ai";
      const headers: Record<string, string> = { "X-Panja-Origin": "managed_agents" };
      if (process.env.SARVAM_API_KEY) headers.Authorization = `Bearer ${process.env.SARVAM_API_KEY}`;
      const res = await fetcher(`${base}/v2/agents/${encodeURIComponent(id)}`, {
        headers, cache: "no-store", signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const j = (await res.json()) as { liveVersion?: number | null };
        if (typeof j.liveVersion === "number") out = label(String(j.liveVersion));
      }
    } catch {
      // Unknown version: log the agent name alone rather than block the turn log.
    }
  }
  cache = { label: out, at: Date.now() };
  return out;
}

function label(v: string) {
  return `disha-advisor v${v.replace(/^v/, "")}`.slice(0, 40);
}
