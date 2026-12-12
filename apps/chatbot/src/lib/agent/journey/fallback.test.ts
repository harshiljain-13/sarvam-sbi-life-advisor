import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "../../store";
import type { AgentEvent, ChatRequest } from "../../types";

// Review item C2: when the live model can't be reached, code sends an honest error and a way to a person. It never
// imitates Disha with the scripted agent, and the turn is marked agent_path "fallback".
vi.mock("../sarvam/api", () => {
  class SarvamError extends Error {}
  const down = async () => { throw new SarvamError("503 upstream unavailable"); };
  return { createConversation: down, sendMessage: down, postToolResults: down, sse: async function* () {}, SarvamError };
});

const env = { ...process.env };
beforeEach(() => { process.env.SARVAM_DISHA_AGENT_ID = "01TEST"; });
afterEach(() => { process.env = { ...env }; });

async function turn(sid: string, text: string, data: Record<string, unknown> = {}, lang: ChatRequest["lang"] = "en") {
  const { runSarvamAgent } = await import("../sarvam/index");
  const out: AgentEvent[] = [];
  for await (const ev of runSarvamAgent({ sessionId: sid, lang, turn: { text, data } } as unknown as ChatRequest)) out.push(ev);
  return out;
}

describe("C2: the live model is unavailable", () => {
  it("says so honestly, offers a person, and logs the turn as a fallback", async () => {
    const events = await turn("fallback-1", "Which term plan suits a 32 year old?");
    const text = events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("");
    expect(text).toMatch(/technical problem/);
    expect(events.some((e) => e.type === "widget" && e.widget.kind === "chips")).toBe(true);
    expect(events.some((e) => e.type === "widget" && e.widget.kind !== "chips")).toBe(false);
    const s = getSession("fallback-1", "en");
    expect(s.turnPath).toBe("fallback");
    expect(s.turnGuards?.some((g) => g.guard === "fallback")).toBe(true);
  });

  it("replies in the customer's language", async () => {
    const events = await turn("fallback-2", "मुझे टर्म प्लान चाहिए", {}, "hi");
    const text = events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("");
    expect(text).toMatch(/तकनीकी समस्या/);
  });

  it("still books a callback, which is plain code", async () => {
    await turn("fallback-3", "", { action: "human" });
    const s = getSession("fallback-3", "en");
    expect(s.turnPath).toBe("fallback");
  });
});
