import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSession, type Application, type Session } from "../../store";
import type { AgentEvent, Lang } from "../../types";
import { offerReply, offerWidget, requestWidget, status, trackerFor } from "../mock-agent";
import { runTool, type TurnCtx } from "../sarvam/tools";
import { acceptsOffer, declinesOffer } from "../sarvam/intents";
import { personalCardAllowed } from "./stage";

// The customer side of an underwriter's lower-cover offer: the offer card, Accept/Decline taps, a typed yes/no
// through respond_to_offer, and what reaches the backend. The backend is a fetch stub (synthetic data only).

const APP_ID = "SBIL-2026-000123";
const offerApp = (patch: Partial<Application> = {}): Application => ({
  id: APP_ID, customerMobile: "9000000201", productId: "smart-shield-plus", productName: "SBI Life Smart Shield Plus",
  cover: 10_000_000, term: 30, premium: 11800, status: "NEEDS_INFO",
  history: [{ status: "SUBMITTED", at: "2026-12-10" }, { status: "UNDER_REVIEW", at: "2026-12-10" }, { status: "NEEDS_INFO", at: "2026-12-12" }],
  infoRequest: { items: [], message: "Your application can be approved for Rs 95 lakh.", kind: "counter_offer", offer: { sumAssured: 9_500_000, premium: 11210, previousCover: 10_000_000 } },
  lastMessage: "Your application can be approved for Rs 95 lakh.", details: {}, dob: "1990-01-01", ...patch,
});

type Call = { url: string; method: string; body: unknown };
let calls: Call[] = [];
let respond: (c: Call) => { status: number; json: unknown };

beforeEach(() => {
  process.env.STORE_MODE = "backend";
  calls = [];
  respond = (c) => {
    if (c.url.endsWith("/applications") && c.method === "GET") return { status: 200, json: [offerApp()] };
    if (c.url.includes("/offer-response")) {
      return { status: 200, json: offerApp({ status: "UNDER_REVIEW", infoRequest: null, lastMessage: null }) };
    }
    return { status: 404, json: { detail: "not found" } };
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const c = { url: String(url), method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(c);
    const r = respond(c);
    return new Response(JSON.stringify(r.json), { status: r.status, headers: { "content-type": "application/json" } });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.STORE_MODE;
});

let n = 0;
const session = (patch: Partial<Session> = {}): Session => Object.assign(getSession(`offer-${n++}`, "en"), patch);
const verified = () => session({ verified: true, mobile: "9000000201" });
const turn = (text = ""): TurnCtx => ({ text, cards: [] });

async function drain(gen: AsyncGenerator<AgentEvent, unknown>) {
  const events: AgentEvent[] = [];
  for (;;) {
    const { value, done } = await gen.next();
    if (done) return { events, ret: value };
    events.push(value);
  }
}
const widgets = (evs: AgentEvent[]) => evs.filter((e) => e.type === "widget").map((e) => (e as { widget: { kind: string } }).widget);
const textOf = (evs: AgentEvent[]) => evs.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("");

async function tool(s: Session, args: Record<string, unknown>, t: TurnCtx, lang: Lang = "en") {
  const r = await drain(runTool(s, lang, t, "respond_to_offer", args));
  const v = r.ret as { output: string; ok: boolean };
  return { ...v, result: JSON.parse(v.output) as Record<string, unknown>, events: r.events };
}

describe("offer card", () => {
  it("carries the backend's numbers only, and replaces the upload card for an offer", () => {
    const w = offerWidget(offerApp())!;
    expect(w).toMatchObject({ kind: "offer", applicationId: APP_ID, previousCover: 10_000_000, offeredCover: 9_500_000, premium: 11210 });
    expect(requestWidget(offerApp(), "hi").kind).toBe("offer");
    expect(requestWidget(offerApp({ infoRequest: { items: ["income_proof"], message: "x" } }), "en").kind).toBe("upload");
    expect(offerWidget(offerApp({ status: "UNDER_REVIEW" }))).toBeNull();
  });
  it("is a personal-data card: only after OTP", () => {
    expect(personalCardAllowed(session(), "offer")).toBe(false);
    expect(personalCardAllowed(verified(), "offer")).toBe(true);
  });
  it("labels the tracker step as an offer in the customer's language", () => {
    expect(trackerFor(offerApp(), "hi").stages.map((x) => x.label)).toContain("कम कवर का प्रस्ताव");
  });
  it("status shows the offer card and remembers the open offer for Disha's context", async () => {
    const s = verified();
    const { events } = await drain(status(s, "en", "", {}));
    expect(widgets(events).map((w) => w.kind)).toEqual(["tracker", "offer", "chips"]);
    expect(s.openOffer).toEqual({ applicationId: APP_ID, offeredCover: 9_500_000, premium: 11210, previousCover: 10_000_000 });
  });
});

describe("Accept / Decline taps", () => {
  it("accept sends one offer-response for the verified owner and shows the tracker", async () => {
    const s = verified();
    s.openOffer = { applicationId: APP_ID, offeredCover: 9_500_000, premium: 11210, previousCover: 10_000_000 };
    const { events, ret } = await drain(offerReply(s, "hinglish", APP_ID, true));
    expect(ret).toBe(true);
    const posts = calls.filter((c) => c.url.includes("/offer-response"));
    expect(posts).toHaveLength(1);
    expect(posts[0].body).toEqual({ mobile: "9000000201", accept: true });
    expect(widgets(events).map((w) => w.kind)).toEqual(["tracker"]);
    expect(textOf(events)).toContain("accept kar liya");
    expect(s.openOffer).toBeUndefined();
    expect(s.toolLog.at(-1)?.name).toBe("submit_offer_response");
  });
  it("decline is sent as accept: false and says the original cover may not be approvable", async () => {
    const s = verified();
    const { events } = await drain(offerReply(s, "en", APP_ID, false));
    expect(calls.find((c) => c.url.includes("/offer-response"))?.body).toEqual({ mobile: "9000000201", accept: false });
    expect(textOf(events)).toMatch(/declined/);
  });
  it("an unverified tap changes nothing and asks for OTP", async () => {
    const s = session();
    const { events, ret } = await drain(offerReply(s, "en", APP_ID, true));
    expect(ret).toBe(false);
    expect(calls.some((c) => c.url.includes("/offer-response"))).toBe(false);
    expect(widgets(events).map((w) => w.kind)).toContain("otp");
  });
  it("an offer already answered (409) says so and shows the status", async () => {
    respond = (c) => c.url.includes("/offer-response") ? { status: 409, json: { detail: "There is no open offer" } } : { status: 200, json: [offerApp({ status: "UNDER_REVIEW", infoRequest: null })] };
    const s = verified();
    const { events, ret } = await drain(offerReply(s, "en", APP_ID, true));
    expect(ret).toBe(false);
    expect(textOf(events)).toMatch(/already been answered/);
  });
});

describe("respond_to_offer (typed yes/no)", () => {
  it("accepts when the customer's own words say yes", async () => {
    const s = verified();
    const r = await tool(s, { accept: true }, turn("Haan, 95 lakh theek hai"));
    expect(r.result.status).toBe("accepted");
    expect(calls.find((c) => c.url.includes("/offer-response"))?.body).toEqual({ mobile: "9000000201", accept: true });
    expect(r.result.ui_text).toBeTruthy();
  });
  it("refuses when the model says accept but the customer did not say yes", async () => {
    const s = verified();
    const r = await tool(s, { accept: true }, turn("Kitna premium hoga iska?"));
    expect(r.result.refused).toBe(true);
    expect(calls.some((c) => c.url.includes("/offer-response"))).toBe(false);
    expect(s.turnGuards?.some((g) => g.tool === "respond_to_offer")).toBe(true);
  });
  it("refuses accept on a no, and records a typed no as a decline", async () => {
    expect((await tool(verified(), { accept: true }, turn("nahi, mujhe 1 crore hi chahiye"))).result.refused).toBe(true);
    const r = await tool(verified(), { accept: false }, turn("nahi, mujhe 1 crore hi chahiye"));
    expect(r.result.status).toBe("declined");
  });
  it("refuses before OTP", async () => {
    const r = await tool(session(), { accept: true }, turn("yes"));
    expect(r.result.refused).toBe(true);
    expect(calls).toHaveLength(0);
  });
  it("needs a real boolean", async () => {
    expect((await tool(verified(), { accept: "maybe" }, turn("yes"))).result.error).toBeTruthy();
  });
  it("says there is no open offer when the backend has none", async () => {
    respond = () => ({ status: 200, json: [offerApp({ status: "UNDER_REVIEW", infoRequest: null })] });
    const s = verified();
    s.openOffer = { applicationId: APP_ID, offeredCover: 1, premium: 1, previousCover: 2 };
    const r = await tool(s, { accept: true }, turn("yes"));
    expect(r.result.status).toBe("no_open_offer");
    expect(s.openOffer).toBeUndefined();
  });
});

describe("yes / no words", () => {
  it.each(["yes", "Haan theek hai", "ok, accept", "no problem, chalega", "हाँ, स्वीकार है", "होय, चालेल", "சரி"])("%s is a yes", (t) => {
    expect(acceptsOffer(t)).toBe(true);
    expect(declinesOffer(t)).toBe(false);
  });
  it.each(["no", "nahi chahiye", "मुझे अस्वीकार है", "नाही, नको", "வேண்டாம்", "I don't want a lower cover"])("%s is a no", (t) => {
    expect(declinesOffer(t)).toBe(true);
    expect(acceptsOffer(t)).toBe(false);
  });
  it.each(["what will the premium be?", "ok but no"])("%s is neither a clear yes nor a clear no", (t) => {
    expect(acceptsOffer(t)).toBe(false);
  });
});
