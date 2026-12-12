import "server-only";
import { createHash } from "node:crypto";
import type { ToolLog } from "./backend";

// Live chats -> Langfuse, in the same trace shape the eval runner uploads (evals/runner/langfuse_export.py): one
// trace per chat session (root "agent" span), one "chain" span per turn, one "tool" span per tool call (including
// the `_ui_event` and `_state` journey entries), plus one "generation" span per Sarvam model call with its token
// usage. Langfuse Cloud only takes traces over OpenTelemetry, so this posts OTLP/JSON to /api/public/otel/v1/traces.
//
// Best-effort by design: the chat route calls exportTurn from next/server's after(), so it runs once the reply has
// streamed; one attempt with a short timeout (one retry on a 429, the free tier rate-limits hard), and every failure
// is a console warning, never an error the customer sees. Phone numbers, PAN, Aadhaar and emails are masked before
// anything leaves the server.
//
// Off unless LANGFUSE_LIVE_TRACES=1 and both keys are set, so tests and local eval stacks (which have their own
// exporter) never send live traces.

export type TurnTrace = {
  sessionId: string;
  turnNo: number; // 1-based, per chat session
  traceStart: number; // ms epoch of the session's first traced turn
  firstInput?: string; // the session's first customer message, the trace's input
  started: number; // ms epoch, this turn
  latencyMs: number;
  lang: string;
  userText?: string;
  uiEvent?: string;
  assistantText: string;
  steps: string[];
  widgets: string[];
  sources: { product: string; doc: string; page?: string }[];
  toolCalls: ToolLog[]; // the same list the turn log gets: _ui_event, tools, _usage, _state
  error?: string;
  outcome?: string;
  stageBefore?: string;
  stageAfter?: string;
  verified: boolean;
  agentVersion: string;
};

const MAX_ATTR = 20000;

export function liveTracesEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.LANGFUSE_LIVE_TRACES === "1" && !!env.LANGFUSE_PUBLIC_KEY && !!env.LANGFUSE_SECRET_KEY;
}

function host(env: NodeJS.ProcessEnv = process.env): string {
  return (env.LANGFUSE_BASE_URL || env.LANGFUSE_HOST || "https://cloud.langfuse.com").replace(/\/+$/, "");
}

/** The trace id for a chat session. The staff portal derives the same id (sha256 of "disha-live/<session id>"). */
export function liveTraceId(sessionId: string): string {
  return createHash("sha256").update(`disha-live/${sessionId}`).digest("hex").slice(0, 32);
}

function spanId(...parts: (string | number)[]): string {
  return createHash("sha256").update(["disha-live", ...parts].join("/")).digest("hex").slice(0, 16);
}

// ---- PII masking ----------------------------------------------------------------------------------------------

const SECRET_KEY = /otp|token|password|secret|api[_-]?key/i;

/** Masks Indian mobile numbers, PAN, Aadhaar and email addresses in free text, keeping the last 4 characters. */
export function maskText(s: string): string {
  return s
    .replace(/[\w.+-]+@([\w-]+\.)+[a-z]{2,}/gi, (m) => `${m[0]}***@${m.split("@")[1]}`)
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, (m) => `XXXXXX${m.slice(6)}`)
    .replace(/\b\d{4}[ -]?\d{4}[ -]?(\d{4})\b/g, "XXXX XXXX $1")
    .replace(/(\+?91[ -]?)?\b[6-9]\d{5}(\d{4})\b/g, "XXXXXX$2");
}

export function mask(v: unknown, key = ""): unknown {
  if (typeof v === "string") return key && SECRET_KEY.test(key) ? "***" : maskText(v);
  if (typeof v === "number" && /mobile|phone|aadhaar/i.test(key)) return maskText(String(v));
  if (Array.isArray(v)) return v.map((x) => mask(x, key));
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, mask(x, k)]));
  }
  return v;
}

// ---- OTLP ------------------------------------------------------------------------------------------------------

type Attr = { key: string; value: Record<string, unknown> };

function json(v: unknown): string {
  const s = typeof v === "string" ? v : JSON.stringify(mask(v));
  const m = typeof v === "string" ? maskText(s) : s;
  return m.length <= MAX_ATTR ? m : `${m.slice(0, MAX_ATTR)} …[cut]`;
}

function attrs(d: Record<string, unknown>): Attr[] {
  const out: Attr[] = [];
  for (const [key, v] of Object.entries(d)) {
    if (v === undefined || v === null) continue;
    let value: Record<string, unknown>;
    if (typeof v === "boolean") value = { boolValue: v };
    else if (typeof v === "number" && Number.isInteger(v)) value = { intValue: String(v) };
    else if (typeof v === "number") value = { doubleValue: v };
    else if (Array.isArray(v) && v.every((x) => typeof x === "string")) value = { arrayValue: { values: v.map((x) => ({ stringValue: x })) } };
    else value = { stringValue: json(v) };
    out.push({ key, value });
  }
  return out;
}

const ns = (ms: number) => `${BigInt(Math.round(ms)) * BigInt(1_000_000)}`;

function span(traceId: string, id: string, parent: string | undefined, name: string, start: number, end: number,
  a: Record<string, unknown>, error?: string) {
  return {
    traceId, spanId: id, ...(parent ? { parentSpanId: parent } : {}), name, kind: 1,
    startTimeUnixNano: ns(start), endTimeUnixNano: ns(Math.max(end, start)), attributes: attrs(a),
    status: error ? { code: 2, message: error } : { code: 1 },
  };
}

/** OTLP spans for one live turn: the (re-sent, upserted) root, the turn, its tool calls and model calls. */
export function spansForTurn(t: TurnTrace) {
  const tid = liveTraceId(t.sessionId);
  const root = spanId(t.sessionId, "root");
  const turn = spanId(t.sessionId, "turn", t.turnNo);
  const end = t.started + t.latencyMs;
  const common = { "langfuse.session.id": t.sessionId };
  const out = [
    span(tid, root, undefined, "live chat", t.traceStart, end, {
      ...common, "langfuse.trace.name": "live chat", "langfuse.trace.public": true,
      "langfuse.trace.tags": ["live", `lang:${t.lang}`, `agent:${t.agentVersion}`, ...(t.outcome ? [`end:${t.outcome}`] : [])],
      "langfuse.observation.type": "agent",
      "langfuse.observation.input": t.firstInput,
      "langfuse.observation.output": t.assistantText,
      "langfuse.trace.metadata.agent_version": t.agentVersion,
      "langfuse.trace.metadata.lang": t.lang,
      "langfuse.trace.metadata.end_reason": t.outcome,
      "langfuse.trace.metadata.stage": t.stageAfter,
      "langfuse.trace.metadata.verified": t.verified,
      "langfuse.trace.metadata.turns": t.turnNo,
    }),
    span(tid, turn, root, `turn ${t.turnNo}`, t.started, end, {
      ...common, "langfuse.observation.type": "chain",
      "langfuse.observation.input": { customer: t.userText ?? null, ui_event: t.uiEvent ?? null },
      "langfuse.observation.output": { disha: t.assistantText, cards: t.widgets },
      "langfuse.observation.level": t.error ? "ERROR" : "DEFAULT",
      "langfuse.observation.metadata.sources": t.sources.length ? t.sources : undefined,
      "langfuse.observation.metadata.steps": t.steps.length ? t.steps : undefined,
      "langfuse.observation.metadata.stage_before": t.stageBefore,
      "langfuse.observation.metadata.stage_after": t.stageAfter,
    }, t.error),
  ];
  // Tool log entries carry durations but not start times: lay them end to end from the turn's start.
  let at = t.started;
  t.toolCalls.forEach((tc, j) => {
    const id = spanId(t.sessionId, "turn", t.turnNo, j);
    if (tc.name === "_usage") {
      const u = tc.result as { inputTokens?: number; outputTokens?: number; totalTokens?: number; cachedInputTokens?: number };
      out.push(span(tid, id, turn, "disha-advisor", at, at, {
        ...common, "langfuse.observation.type": "generation",
        "langfuse.observation.model.name": "disha-advisor",
        "langfuse.observation.usage_details": {
          // Sarvam's inputTokens include the cached ones; Langfuse sums every key into the total, so split them.
          input: Math.max(0, (u.inputTokens ?? 0) - (u.cachedInputTokens ?? 0)), output: u.outputTokens ?? 0,
          ...(u.cachedInputTokens ? { input_cached: u.cachedInputTokens } : {}),
        },
        "langfuse.observation.metadata.usage": u,
      }));
      return;
    }
    const dur = Math.max(0, tc.duration_ms || 0);
    out.push(span(tid, id, turn, tc.name || "tool", at, at + dur, {
      ...common, "langfuse.observation.type": "tool",
      "langfuse.observation.input": tc.args, "langfuse.observation.output": tc.result,
      "langfuse.observation.level": tc.ok === false ? "WARNING" : "DEFAULT",
    }));
    at += dur;
  });
  return out;
}

export function otlpBody(spans: ReturnType<typeof spansForTurn>) {
  return {
    resourceSpans: [{
      resource: { attributes: attrs({ "service.name": "disha-chatbot" }) },
      scopeSpans: [{ scope: { name: "chatbot.live" }, spans }],
    }],
  };
}

/** Sends one turn. Never throws; returns whether Langfuse accepted it (for tests and logs). */
export async function exportTurn(t: TurnTrace, fetcher: typeof fetch = fetch, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  if (!liveTracesEnabled(env)) return false;
  try {
    const auth = Buffer.from(`${env.LANGFUSE_PUBLIC_KEY}:${env.LANGFUSE_SECRET_KEY}`).toString("base64");
    const body = JSON.stringify(otlpBody(spansForTurn(t)));
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetcher(`${host(env)}/api/public/otel/v1/traces`, {
        method: "POST", body, signal: AbortSignal.timeout(5000),
        // No x-langfuse-ingestion-version: 4 header (the eval exporter sends it): on that path a re-sent root span
        // becomes a second row, while the default path upserts it by id, which is what one-trace-per-session needs.
        headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      });
      if (res.ok) return true;
      if (res.status !== 429 || attempt === 1) {
        console.warn(`langfuse export ${res.status}`, (await res.text().catch(() => "")).slice(0, 200));
        return false;
      }
      const wait = Math.min(Number(res.headers.get("retry-after")) || 1, 3);
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  } catch (e) {
    console.warn("langfuse export failed", String(e).slice(0, 200));
  }
  return false;
}
