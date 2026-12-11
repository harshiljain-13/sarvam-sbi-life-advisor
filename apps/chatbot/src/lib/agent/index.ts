import type { AgentEvent, ChatRequest } from "../types";
import { runMockAgent } from "./mock-agent";

// Agent adapter. AGENT_MODE=mock (default) runs the deterministic stand-in.
// AGENT_MODE=sarvam will call Sarvam Managed Agents from the server with SARVAM_API_KEY
// (never exposed to the browser) and map its tool/KB events to the same AgentEvent stream.
export function runAgent(req: ChatRequest): AsyncGenerator<AgentEvent> {
  const mode = process.env.AGENT_MODE ?? "mock";
  if (mode === "sarvam") {
    throw new Error("Sarvam adapter not wired yet; set AGENT_MODE=mock");
  }
  return runMockAgent(req);
}
