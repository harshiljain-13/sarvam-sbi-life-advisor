import { afterEach, describe, expect, it, vi } from "vitest";
import { agentModel, agentVersion, MOCK_AGENT_VERSION, resetAgentVersionCache } from "./version";

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
  resetAgentVersionCache();
});

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

describe("agentVersion", () => {
  it("labels the mock agent", async () => {
    process.env.AGENT_MODE = "mock";
    expect(await agentVersion()).toBe(MOCK_AGENT_VERSION);
  });

  it("reads the live Disha version once and caches it", async () => {
    process.env.AGENT_MODE = "sarvam";
    process.env.SARVAM_DISHA_AGENT_ID = "01ABC";
    delete process.env.SARVAM_DISHA_AGENT_VERSION;
    const f = vi.fn(async () => ok({ liveVersion: 7, versionState: "live" }));
    expect(await agentVersion(f as unknown as typeof fetch)).toBe("disha-advisor v7");
    expect(await agentVersion(f as unknown as typeof fetch)).toBe("disha-advisor v7");
    expect(f).toHaveBeenCalledTimes(1);
    expect(String((f.mock.calls[0] as unknown[])[0])).toContain("/v2/agents/01ABC");
  });

  it("falls back to the agent name when Sarvam cannot be read", async () => {
    process.env.AGENT_MODE = "sarvam";
    process.env.SARVAM_DISHA_AGENT_ID = "01ABC";
    delete process.env.SARVAM_DISHA_AGENT_VERSION;
    const f = vi.fn(async () => { throw new Error("offline"); });
    expect(await agentVersion(f as unknown as typeof fetch)).toBe("disha-advisor");
  });

  it("uses a pinned version without calling Sarvam", async () => {
    process.env.AGENT_MODE = "sarvam";
    process.env.SARVAM_DISHA_AGENT_VERSION = "8";
    const f = vi.fn();
    expect(await agentVersion(f as unknown as typeof fetch)).toBe("disha-advisor v8");
    expect(f).not.toHaveBeenCalled();
  });

  it("reads the model from the live version's agent.json", async () => {
    process.env.AGENT_MODE = "sarvam";
    process.env.SARVAM_DISHA_AGENT_ID = "01ABC";
    process.env.SARVAM_DISHA_AGENT_VERSION = "12";
    const cfg = { model: "sarvam-105b", fallback: ["deepseekv4.1-flash-1017"] };
    const f = vi.fn(async () => ok({ version: 12, files: [{ path: "AGENT.md", data: "#" }, { path: "agent.json", data: JSON.stringify(cfg) }] }));
    expect(await agentModel(f as unknown as typeof fetch)).toBe("sarvam-105b (fallback deepseekv4.1-flash-1017)");
    expect(String((f.mock.calls[0] as unknown[])[0])).toContain("/v2/agents/01ABC/versions/12");
  });
});
