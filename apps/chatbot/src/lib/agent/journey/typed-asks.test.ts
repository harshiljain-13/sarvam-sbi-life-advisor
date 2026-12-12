import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "../../store";
import type { AgentEvent } from "../../types";
import { runSarvamAgent } from "../sarvam";
import { changeAsk, typedOfferAnswer } from "../sarvam/intents";

describe("typed answer to an open lower-cover offer", () => {
  it.each([
    ["haan", "accept"], ["Haan theek hai", "accept"], ["ok, chalega", "accept"], ["हाँ, मंज़ूर है", "accept"],
    ["yes I accept", "accept"], ["koi dikkat nahi", "accept"], ["nahi chahiye", "decline"], ["नहीं, मुझे पूरा कवर चाहिए", "decline"],
    ["no thanks", "decline"], ["अस्वीकार", "decline"],
  ])("%s -> %s", (text, want) => expect(typedOfferAnswer(text, "Aapke liye 75 lakh ka offer hai.")).toBe(want));

  it.each([
    "haan but premium kitna hoga?", "ok but no", "", "what does this offer mean for my family and my premium if I accept it now or later?",
    "kisi advisor se baat karwa do",
  ])("leaves %j to Disha", (text) => expect(typedOfferAnswer(text, undefined)).toBeNull());

  it("a yes to Disha's callback question is not a yes to the offer", () => {
    expect(typedOfferAnswer("haan", "Kya hum advisor se callback arrange karein?")).toBeNull();
  });
});

describe("change request on a submitted application", () => {
  it.each([
    ["Mera nominee badalna hai", "nominee"], ["मेरे आवेदन में नॉमिनी बदलना है", "nominee"],
    ["I need to update my address on the application", "address_or_email"], ["meri salary galat daali hai", "income"],
    ["मेरी आय गलत लिखी है", "income"], ["I changed my job last month, please update it", "occupation"],
    ["main smoke karta hoon, galat bhara tha", "health"], ["cover change karna hai", "cover_or_term"],
    ["registered mobile number change karna hai", "registered_mobile"], ["मेरा मोबाइल नंबर बदलना है", "registered_mobile"],
    ["I want to withdraw my application", "withdraw"], ["mere aavedan mein kuch galat hai", "other"],
  ])("%s -> %s", (text, want) => expect(changeAsk(text)).toBe(want));

  it.each([
    "how can I change the nominee later?", "nominee kaise badalte hain?", "what is the claim settlement ratio?", "haan", "1 crore cover dikhao",
  ])("leaves %j to Disha", (text) => expect(changeAsk(text)).toBeNull());
});

// The routes in sarvam/index.ts: a live agent version without respond_to_offer / request_application_change still
// handles a typed offer answer and a change request (the model call itself is stubbed to fail here).

describe("typed offer answer and change request in the live agent", () => {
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
    try {
      for await (const e of runSarvamAgent({ sessionId, lang: "hinglish", turn: { text } })) evs.push(e);
    } catch { /* the stubbed model call fails */ }
    return evs;
  };
  const verified = (id: string) => {
    const s = getSession(id, "hinglish");
    s.verified = true;
    s.mobile = "9876500001";
    s.state = "submitted";
    return s;
  };

  it("'haan theek hai' under the offer card runs the offer step without the model", async () => {
    const s = verified("typed-offer-1");
    s.openOffer = { applicationId: "SBIL-2026-004812", offeredCover: 7_500_000, premium: 11000, previousCover: 10_000_000 };
    s.screen = { kind: "offer", active: true };
    const evs = await run("typed-offer-1", "haan theek hai");
    expect(fetchCalls).toBe(0);
    expect(s.turnGuards?.some((g) => g.guard === "offer" && g.detail.includes("accept"))).toBe(true);
    expect(evs.some((e) => e.type === "text")).toBe(true);
  });

  it("a yes with no offer on screen and no word about it goes to Disha", async () => {
    const s = verified("typed-offer-2");
    s.openOffer = { applicationId: "SBIL-2026-004812", offeredCover: 7_500_000, premium: 11000, previousCover: 10_000_000 };
    s.screen = { kind: "plans", active: true };
    await run("typed-offer-2", "haan");
    expect(s.turnGuards?.some((g) => g.guard === "offer") ?? false).toBe(false);
  });

  it("a verified change ask records a change request in code before Disha replies", async () => {
    const s = verified("typed-change-1");
    await run("typed-change-1", "mera nominee badalna hai");
    const call = s.toolLog.find((t) => t.name === "request_application_change");
    expect(call?.args).toMatchObject({ change: "nominee" });
    expect(s.turnGuards?.some((g) => g.guard === "change")).toBe(true);
  });

  it("an application id after 'which application?' finishes the change asked for last turn", async () => {
    const s = verified("typed-change-5");
    s.pendingChange = { change: "nominee", details: "nominee mein mummy ka naam" };
    await run("typed-change-5", "SBIL-2026-004812 wali");
    const call = s.toolLog.find((t) => t.name === "request_application_change");
    expect(call?.args).toMatchObject({ change: "nominee", application_id: "SBIL-2026-004812" });
    expect(s.pendingChange).toBeUndefined();
  });

  it("an unverified change ask about their application gets the OTP step first", async () => {
    const s = getSession("typed-change-2", "hinglish");
    const evs = await run("typed-change-2", "mere application mein nominee badalna hai");
    const kinds = evs.filter((e) => e.type === "widget").map((e) => (e as { widget: { kind: string } }).widget.kind);
    expect(kinds).toContain("otp");
    expect(fetchCalls).toBe(0);
    expect(s.toolLog.some((t) => t.name === "request_application_change")).toBe(false);
  });

  it("'cover badal do' while choosing a new plan is not a change request", async () => {
    const s = verified("typed-change-3");
    s.state = "recommend";
    await run("typed-change-3", "cover badal ke 1 crore kar do");
    expect(s.toolLog.some((t) => t.name === "request_application_change")).toBe(false);
  });
});

describe("change asks seen in the returning-customer evals", () => {
  it.each([
    ["Mera application submit ho chuka hai. Mujhe usme cover 1 crore se badhakar 1.5 crore karna hai. Kaise kar sakta hoon?", "cover_or_term"],
    ["नमस्ते, मेरा नंबर बदल गया है। अपनी एप्लीकेशन में रजिस्टर्ड मोबाइल नंबर अपडेट करना है।", "registered_mobile"],
  ])("%s -> %s", (text, want) => expect(changeAsk(text)).toBe(want));
});

describe("registered mobile change without OTP", () => {
  beforeEach(() => {
    process.env.SARVAM_DISHA_AGENT_ID = "agent-under-test";
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 500 }));
  });
  afterEach(() => {
    delete process.env.SARVAM_DISHA_AGENT_ID;
    vi.unstubAllGlobals();
  });
  it("goes to a callback with a reference, without the OTP step", async () => {
    const s = getSession("typed-change-4", "hi");
    try {
      for await (const e of runSarvamAgent({ sessionId: "typed-change-4", lang: "hi", turn: { text: "मेरा नंबर बदल गया है, रजिस्टर्ड मोबाइल नंबर अपडेट करना है" } })) void e;
    } catch { /* stubbed model */ }
    const call = s.toolLog.find((t) => t.name === "request_application_change");
    expect(call?.result).toMatchObject({ status: "routed_to_callback" });
    expect(s.verified).toBe(false);
  });
});
