import type { NextRequest } from "next/server";
import { runAgent } from "@/lib/agent";
import { backendEnabled, logTurn } from "@/lib/backend";
import { db } from "@/lib/store";
import { hydrate, persist } from "@/lib/persist";
import type { AgentEvent, ChatRequest } from "@/lib/types";

// Live agent turns (several tool rounds) and document extraction can take tens of seconds.
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const body = (await req.json()) as ChatRequest;
  if (!body?.sessionId || !body.turn) return Response.json({ error: "bad request" }, { status: 400 });
  await hydrate(body.sessionId);
  const enc = new TextEncoder();
  const started = Date.now();
  const seen = { text: "", steps: [] as string[], widgets: [] as string[], error: undefined as string | undefined };
  const record = (ev: AgentEvent) => {
    if (ev.type === "text") seen.text += ev.delta;
    else if (ev.type === "step" && ev.status === "active" && !seen.steps.includes(ev.text)) seen.steps.push(ev.text);
    else if (ev.type === "widget") seen.widgets.push(ev.widget.kind);
    else if (ev.type === "error") seen.error = ev.message;
  };
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: AgentEvent) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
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
        await persist(body.sessionId);
        if (backendEnabled()) {
          const s = db.sessions.get(body.sessionId);
          const tools = s ? s.toolLog.splice(0) : [];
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
          }).catch((e) => console.warn("turn log failed", e));
        }
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
