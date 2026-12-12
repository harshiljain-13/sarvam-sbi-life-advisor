import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { exportTurn, liveTraceId, liveTracesEnabled, mask, maskText, spansForTurn, type TurnTrace } from "./langfuse";

const ENV = { LANGFUSE_LIVE_TRACES: "1", LANGFUSE_PUBLIC_KEY: "pk", LANGFUSE_SECRET_KEY: "sk", LANGFUSE_BASE_URL: "https://lf.test/" } as unknown as NodeJS.ProcessEnv;

function turn(over: Partial<TurnTrace> = {}): TurnTrace {
  return {
    sessionId: "s-1", turnNo: 2, traceStart: 1_700_000_000_000, firstInput: "term plan chahiye", started: 1_700_000_060_000,
    latencyMs: 4200, lang: "hi", userText: "mera number 9876543210 hai", assistantText: "OTP bhej diya", steps: ["Checking"],
    widgets: ["otp"], sources: [{ product: "smart-shield", doc: "brochure", page: "4" }],
    toolCalls: [
      { name: "_ui_event", args: { event: "mobile_entered" }, result: {}, ok: true, duration_ms: 0 },
      { name: "send_otp", args: { mobile: "9876543210" }, result: { sent: true }, ok: true, duration_ms: 120 },
      { name: "_usage", args: {}, result: { inputTokens: 900, outputTokens: 40, cachedInputTokens: 800 }, ok: true, duration_ms: 0 },
      { name: "_state", args: {}, result: { before: "explore", after: "verify", guards: [] }, ok: true, duration_ms: 0 },
    ],
    outcome: undefined, stageBefore: "explore", stageAfter: "verify", verified: false, agentVersion: "disha-advisor v12",
    ...over,
  };
}

const attr = (sp: { attributes: { key: string; value: Record<string, unknown> }[] }, k: string) =>
  sp.attributes.find((a) => a.key === k)?.value;

describe("PII masking", () => {
  it("masks mobile, PAN, Aadhaar and email, keeping the last 4", () => {
    expect(maskText("call +91 9876543210 or 9123456789")).toBe("call XXXXXX3210 or XXXXXX6789");
    expect(maskText("PAN ABCPE1234F")).toBe("PAN XXXXXX234F");
    expect(maskText("Aadhaar 1234 5678 9012")).toBe("Aadhaar XXXX XXXX 9012");
    expect(maskText("mail ravi.k@example.com")).toBe("mail r***@example.com");
    expect(maskText("cover ₹1,00,00,000 for 30 years, premium 12500")).toBe("cover ₹1,00,00,000 for 30 years, premium 12500");
  });
  it("masks nested values and blanks secrets by key", () => {
    expect(mask({ mobile: 9876543210, otp: "123456", deep: [{ pan: "ABCPE1234F" }], confirm_token: "abc" }))
      .toEqual({ mobile: "XXXXXX3210", otp: "***", deep: [{ pan: "XXXXXX234F" }], confirm_token: "***" });
  });
});

describe("live trace shape", () => {
  it("is off unless explicitly enabled with keys", () => {
    expect(liveTracesEnabled({ LANGFUSE_PUBLIC_KEY: "pk", LANGFUSE_SECRET_KEY: "sk" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(liveTracesEnabled({ LANGFUSE_LIVE_TRACES: "1", LANGFUSE_PUBLIC_KEY: "pk" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(liveTracesEnabled(ENV)).toBe(true);
  });
  it("matches the eval shape: root agent -> turn chain -> tool spans, plus a generation for the model call", () => {
    const spans = spansForTurn(turn());
    const tid = liveTraceId("s-1");
    expect(tid).toMatch(/^[0-9a-f]{32}$/);
    expect(spans.every((s) => s.traceId === tid)).toBe(true);
    const [root, t, ...rest] = spans;
    expect(root.parentSpanId).toBeUndefined();
    expect(attr(root, "langfuse.observation.type")).toEqual({ stringValue: "agent" });
    expect(attr(root, "langfuse.trace.public")).toEqual({ boolValue: true });
    expect(attr(root, "langfuse.session.id")).toEqual({ stringValue: "s-1" });
    expect(t.name).toBe("turn 2");
    expect(t.parentSpanId).toBe(root.spanId);
    expect(rest.map((s) => [s.name, (attr(s, "langfuse.observation.type") as { stringValue: string }).stringValue]))
      .toEqual([["_ui_event", "tool"], ["send_otp", "tool"], ["disha-advisor", "generation"], ["_state", "tool"]]);
    expect(rest.every((s) => s.parentSpanId === t.spanId)).toBe(true);
    // Same session -> same root id, so each turn's re-sent root upserts one trace instead of starting another.
    expect(spansForTurn(turn({ turnNo: 3 }))[0].spanId).toBe(root.spanId);
    expect(spansForTurn(turn({ turnNo: 3 }))[1].spanId).not.toBe(t.spanId);
  });
  it("splits cached input tokens out so the total isn't double counted", () => {
    const gen = spansForTurn(turn()).find((s) => s.name === "disha-advisor")!;
    expect(JSON.parse((attr(gen, "langfuse.observation.usage_details") as { stringValue: string }).stringValue))
      .toEqual({ input: 100, output: 40, input_cached: 800 });
  });
  it("never sends the raw mobile number", () => {
    const text = JSON.stringify(spansForTurn(turn()));
    expect(text).not.toContain("9876543210");
    expect(text).toContain("XXXXXX3210");
  });
});

describe("exportTurn", () => {
  it("posts OTLP JSON to the Langfuse OTel endpoint with basic auth", async () => {
    const fetcher = vi.fn(async () => new Response("{}", { status: 200 }));
    expect(await exportTurn(turn(), fetcher as unknown as typeof fetch, ENV)).toBe(true);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://lf.test/api/public/otel/v1/traces");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("pk:sk").toString("base64")}`);
    expect(JSON.parse(init.body as string).resourceSpans[0].scopeSpans[0].spans).toHaveLength(6);
  });
  it("retries once on 429, then gives up quietly", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetcher = vi.fn(async () => new Response("slow down", { status: 429, headers: { "retry-after": "0" } }));
    expect(await exportTurn(turn(), fetcher as unknown as typeof fetch, ENV)).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
  it("swallows network errors and sends nothing when disabled", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const boom = vi.fn(async () => { throw new Error("ECONNRESET"); });
    expect(await exportTurn(turn(), boom as unknown as typeof fetch, ENV)).toBe(false);
    const never = vi.fn();
    expect(await exportTurn(turn(), never as unknown as typeof fetch, {} as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(never).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("chat route", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("exports each turn to Langfuse without changing the reply", async () => {
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v as string);
    vi.stubEnv("BACKEND_URL", "");
    const calls: { url: string; body: string }[] = [];
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (String(url).startsWith("https://lf.test")) {
        calls.push({ url: String(url), body: String(init?.body) });
        return new Response("{}", { status: 200 });
      }
      return realFetch(url, init);
    });
    const { POST } = await import("@/app/api/chat/route");
    const say = async (text: string) => {
      const res = await POST(new NextRequest("http://x/api/chat", { method: "POST", body: JSON.stringify({ sessionId: "lf-route-1", lang: "en", turn: { text } }) }));
      return res.text();
    };
    expect(await say("Hi, I want a term plan")).toContain('"type":"done"');
    await say("My number is 9876543210");
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    const second = JSON.parse(calls[1].body).resourceSpans[0].scopeSpans[0].spans;
    expect(second[1].name).toBe("turn 2");
    expect(calls[1].body).not.toContain("9876543210");
    const input = second[0].attributes.find((a: { key: string }) => a.key === "langfuse.observation.input");
    expect(input.value.stringValue).toBe("Hi, I want a term plan");
  });
});
