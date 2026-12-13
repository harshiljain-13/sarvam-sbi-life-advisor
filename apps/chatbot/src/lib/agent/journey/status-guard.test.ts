import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSession, type Application } from "../../store";
import type { AgentEvent } from "../../types";
import { runSarvamAgent } from "../sarvam";
import { asksForStatus } from "../sarvam/intents";
import { offerWidget, trackerFor } from "../mock-agent";

// Fixes from the live-chat functional test (2026-12-12): an unverified status ask always reaches the status step
// in code, and application cards speak the application's language.

describe("asksForStatus", () => {
  it.each(["status batao", "Status?", "meri application ka status kya hai", "मेरे आवेदन की स्थिति बताइए", "application kahan tak pahunchi",
    "track my application", "माझ्या अर्जाची स्थिती", "என் விண்ணப்ப நிலை என்ன"])("%s is a status ask", (t) => expect(asksForStatus(t)).toBe(true));
  it.each(["What is the claim settlement status of SBI Life?", "term plan kya hota hai", "NAV status of the equity fund",
    "I want to update the nominee in the brochure example you showed earlier", ""])("%s is not", (t) => expect(asksForStatus(t)).toBe(false));
});

describe("unverified status ask", () => {
  let fetchCalls = 0;
  beforeEach(() => {
    process.env.SARVAM_DISHA_AGENT_ID = "agent-under-test";
    fetchCalls = 0;
    vi.stubGlobal("fetch", async () => { fetchCalls++; return new Response("{}", { status: 500 }); });
  });
  afterEach(() => {
    delete process.env.SARVAM_DISHA_AGENT_ID;
    vi.unstubAllGlobals();
  });
  const run = async (sessionId: string, text: string) => {
    const evs: AgentEvent[] = [];
    for await (const e of runSarvamAgent({ sessionId, lang: "hinglish", turn: { text } })) evs.push(e);
    return evs;
  };

  it("runs the status step with OTP in code, without calling the model", async () => {
    const evs = await run("status-guard-1", "status batao");
    const kinds = evs.filter((e) => e.type === "widget").map((e) => (e as { widget: { kind: string } }).widget.kind);
    expect(kinds).toContain("otp");
    expect(fetchCalls).toBe(0);
    const s = getSession("status-guard-1", "hinglish");
    expect(s.intent).toBe("status");
    expect(s.turnGuards?.some((g) => g.guard === "status")).toBe(true);
  });
  it("leaves a customer mid-application alone", async () => {
    const s = getSession("status-guard-2", "hinglish");
    s.state = "collect";
    await run("status-guard-2", "status batao").catch(() => undefined);
    expect(s.turnGuards?.some((g) => g.guard === "status") ?? false).toBe(false);
  });
});

describe("application cards use the chat's current language (Harshil, 13 Dec: no Hinglish card in an English chat)", () => {
  const app: Application = {
    id: "SBIL-2026-000777", customerMobile: "9000000301", productId: "smart-shield-plus", productName: "SBI Life Smart Shield Plus",
    cover: 10_000_000, term: 30, premium: 11800, status: "NEEDS_INFO", history: [{ status: "SUBMITTED", at: "2026-12-10" }],
    infoRequest: { items: [], message: "x", kind: "counter_offer", offer: { sumAssured: 9_500_000, premium: 11210, previousCover: 10_000_000 } },
    details: {}, dob: "1990-01-01", lang: "hinglish",
  };
  it("tracker stages and card labels follow the chat, not the language the application was made in", () => {
    const t = trackerFor(app, "en");
    expect(t.lang).toBe("en");
    expect(t.stages[1].label).toBe("Under review");
    expect(trackerFor(app, "hi").stages[0].label).toBe("जमा");
  });
  it("the offer card carries the chat's language", () => {
    expect(offerWidget(app, "en")?.lang).toBe("en");
    expect(offerWidget({ ...app, lang: undefined }, "hinglish")?.lang).toBe("hinglish");
  });
});
