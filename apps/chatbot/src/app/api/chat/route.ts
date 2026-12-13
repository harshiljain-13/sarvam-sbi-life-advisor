import { after, type NextRequest } from "next/server";
import { runAgent } from "@/lib/agent";
import { backendEnabled, logTurn } from "@/lib/backend";
import { db, expireVerification, startNewConversation } from "@/lib/store";
import { stageOf } from "@/lib/agent/journey/stage";
import { followCustomer } from "@/lib/agent/journey/language";
import { agentModel, agentVersion } from "@/lib/agent/version";
import { exportTurn, liveTracesEnabled, type TurnTrace } from "@/lib/langfuse";
import { hydrate, persist } from "@/lib/persist";
import type { AgentEvent, ChatRequest } from "@/lib/types";

// Live agent turns (several tool rounds) and document extraction can take tens of seconds.
export const maxDuration = 120;

// What the customer did, as an event name only (never the values they typed), so the evals can check consent and
// OTP from the log instead of guessing from button labels. Logged as a `_ui_event` entry before the turn's tool calls.
const UI_EVENTS: [key: string, event: string][] = [
  ["confirmToken", "confirm_submit"], ["lookupAppId", "status_lookup"], ["otp", "otp_entered"], ["mobile", "mobile_entered"], ["changeMobile", "change_mobile"],
  ["editSection", "edit_section"], ["form", "form_submitted"], ["cover", "cover_chosen"], ["dob", "dob_entered"],
  ["uploadId", "document_uploaded"], ["extracted", "extraction_confirmed"],
  ["values", "chip_tap"], ["value", "chip_tap"], ["starter", "starter"],
];

function uiEvent(data: Record<string, unknown> | undefined): string | undefined {
  if (!data) return undefined;
  if (typeof data.action === "string" && /^[a-z_]{1,20}$/.test(data.action)) return `tap_${data.action}`;
  return UI_EVENTS.find(([k]) => data[k] !== undefined)?.[1];
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as ChatRequest;
  if (!body?.sessionId || !body.turn) return Response.json({ error: "bad request" }, { status: 400 });
  await hydrate(body.sessionId);
  // Journey bookkeeping for the `_state` log entry: the stage before the turn, and a clean slate for this turn's
  // guard decisions. Any card from earlier turns stops being active the moment the customer sends something.
  const before = db.sessions.get(body.sessionId);
  // Privacy guard, enforced here for every agent mode: an empty screen means a new conversation, and an idle
  // verification lapses. Without this, a reload kept the earlier chat's answers (and its OTP) out of sight.
  let privacy = "";
  if (before && body.fresh === true) {
    startNewConversation(before);
    privacy = "new conversation from an empty screen: earlier answers, OTP and agent memory cleared";
  } else if (before && expireVerification(before)) {
    privacy = "OTP verification lapsed after 30 idle minutes";
  }
  // Follow the customer's language: a typed message clearly written in another language moves the whole session
  // (replies, cards, the switcher) to it. Taps and card answers carry the old language's labels, so never switch.
  const data = body.turn.data;
  const typed = !body.turn.widgetId && (!data || Object.keys(data).length === 0);
  const fromLang = body.lang;
  body.lang = followCustomer(body.lang, body.turn.text, typed);
  const switched = body.lang !== fromLang;
  const stageBefore = stageOf(before);
  if (before) {
    before.turnGuards = privacy ? [{ guard: "privacy", detail: privacy }] : [];
    before.turnPath = undefined;
    before.turnKb = undefined;
    before.turnContext = undefined;
    before.endedThisTurn = false;
    if (before.screen) before.screen.active = false;
    if (switched) before.turnGuards.push({ guard: "language_follow", detail: `${fromLang} -> ${body.lang}` });
  }
  // Live Langfuse export (src/lib/langfuse.ts): best-effort, after the response, never in the customer's way.
  let finishTrace: (t: TurnTrace | null) => void = () => {};
  if (liveTracesEnabled()) {
    const traced = new Promise<TurnTrace | null>((resolve) => { finishTrace = (t) => { resolve(t); finishTrace = () => {}; }; });
    const send = async () => { const t = await traced; if (t) await exportTurn(t); };
    try {
      after(send);
    } catch {
      void send(); // outside a request scope (tests): fire and forget
    }
  }
  const enc = new TextEncoder();
  const started = Date.now();
  const seen = { text: "", steps: [] as string[], widgets: [] as string[], error: undefined as string | undefined,
    sources: [] as TurnTrace["sources"] };
  const record = (ev: AgentEvent) => {
    if (ev.type === "text") seen.text += ev.delta;
    else if (ev.type === "sources") seen.sources.push(...ev.items.map(({ product, doc, page }) => ({ product, doc, page })));
    else if (ev.type === "step" && ev.status === "active" && !seen.steps.includes(ev.text)) seen.steps.push(ev.text);
    else if (ev.type === "widget") seen.widgets.push(ev.widget.kind);
    else if (ev.type === "error") seen.error = ev.message;
  };
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: AgentEvent) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        if (switched) send({ type: "lang", lang: body.lang });
        for await (const ev of runAgent(body)) {
          record(ev);
          send(ev);
        }
      } catch (e) {
        console.error(e);
        seen.error = "agent_error";
        send({ type: "error", message: "agent_error" });
        send({ type: "done" });
      } finally {
        // Save the session and log the turn before closing: a serverless instance may be frozen once the
        // response ends. The turn log feeds the staff portal's Conversations page and the evals.
        const s = db.sessions.get(body.sessionId);
        const tracing = liveTracesEnabled() && !!s;
        if (tracing && s) {
          s.trace = s.trace ? { ...s.trace, turns: s.trace.turns + 1 } : { turns: 1, start: started, input: body.turn.text || undefined };
        }
        await persist(body.sessionId);
        const event = uiEvent(body.turn.data);
        // agent_path says which path answered (live model, deterministic flow code, or the honest error reply when
        // the model was unreachable); model names the model behind the live Disha version (review items C2/H3).
        const path = s?.turnPath ?? (process.env.AGENT_MODE === "sarvam" ? "deterministic" : "mock");
        const model = path === "sarvam" ? await agentModel() : undefined;
        const state = s ? [{
          name: "_state", args: {}, ok: true, duration_ms: 0,
          result: { before: stageBefore, after: stageOf(s), guards: s.turnGuards ?? [], agent_path: path, ...(model ? { model } : {}), ...(s.turnKb ? { kb: s.turnKb } : {}), ...(s.turnContext ? { context: s.turnContext } : {}) } as Record<string, unknown>,
        }] : [];
        const tools = [
          ...(event ? [{ name: "_ui_event", args: { event }, result: {}, ok: true, duration_ms: 0 }] : []),
          ...(s ? s.toolLog.splice(0) : []),
          ...state,
        ];
        const live = backendEnabled() || tracing ? await agentVersion() : "";
        // A turn the model never answered is not labelled as the live Disha version.
        const version = live && path === "fallback" ? "fallback (model unavailable)" : live;
        if (tracing && s?.trace) {
          // Hand the turn to the after() callback: Langfuse gets it once the reply has finished streaming.
          finishTrace({
            sessionId: body.sessionId, turnNo: s.trace.turns, traceStart: s.trace.start, firstInput: s.trace.input,
            started, latencyMs: Date.now() - started, lang: body.lang, userText: body.turn.text || undefined,
            uiEvent: event, assistantText: seen.text, steps: seen.steps, widgets: seen.widgets, sources: seen.sources,
            toolCalls: tools, error: seen.error, outcome: s.outcome, stageBefore, stageAfter: stageOf(s),
            verified: s.verified, agentVersion: version,
          });
        }
        if (backendEnabled()) {
          await logTurn({
            session_id: body.sessionId,
            lang: body.lang,
            mobile: s?.verified ? s.mobile : undefined,
            user_text: body.turn.text || undefined,
            assistant_text: seen.text,
            steps: seen.steps,
            widgets: seen.widgets,
            latency_ms: Date.now() - started,
            error: seen.error,
            tool_calls: tools,
            outcome: s?.outcome,
            agent_version: version,
          }).catch((e) => console.warn("turn log failed", e));
        }
        finishTrace(null);
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
