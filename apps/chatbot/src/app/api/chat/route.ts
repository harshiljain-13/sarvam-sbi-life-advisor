import type { NextRequest } from "next/server";
import { runAgent } from "@/lib/agent";
import type { ChatRequest } from "@/lib/types";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as ChatRequest;
  if (!body?.sessionId || !body.turn) return Response.json({ error: "bad request" }, { status: 400 });
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        for await (const ev of runAgent(body)) send(ev);
      } catch (e) {
        console.error(e);
        send({ type: "error", message: "agent_error" });
        send({ type: "done" });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
