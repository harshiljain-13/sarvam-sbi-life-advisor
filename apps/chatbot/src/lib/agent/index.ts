import type { AgentEvent, ChatRequest } from "../types";
import { runMockAgent } from "./mock-agent";
import { runSarvamAgent } from "./sarvam";

// Agent adapter. AGENT_MODE=mock (default) runs the deterministic stand-in.
// AGENT_MODE=sarvam runs the live Sarvam Managed Agent (disha-advisor) from this server with SARVAM_API_KEY,
// which is never exposed to the browser, and maps its text, knowledge-base citations and function tools to the
// same AgentEvent stream. See src/lib/agent/sarvam.
export function runAgent(req: ChatRequest): AsyncGenerator<AgentEvent> {
  if (process.env.AGENT_MODE === "sarvam") return runSarvamAgent(req);
  return runMockAgent(req);
}
