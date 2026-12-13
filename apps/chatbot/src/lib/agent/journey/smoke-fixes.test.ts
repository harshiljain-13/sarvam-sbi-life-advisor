import { describe, expect, it } from "vitest";
import { getSession, type Session } from "../../store";
import type { AgentEvent, ChatRequest, Lang } from "../../types";
import { runMockAgent } from "../mock-agent";
import { context, runTool, type TurnCtx } from "../sarvam/tools";
import { acceptsCallbackOffer } from "../sarvam/intents";
import { stageGate } from "./stage";

// Fixes for the causes of the 12 December smoke failures (evals/reports/eval-report-2026-12-12.md, section 5).

let n = 0;
function session(patch: Partial<Session> = {}): Session {
  const s = getSession(`smokefix-${n++}`, "en");
  Object.assign(s, patch);
  return s;
}
const turn = (text = "", extra: Partial<TurnCtx> = {}): TurnCtx => ({ text, cards: [], ...extra });

async function run(s: Session, name: string, args: Record<string, unknown>, t: TurnCtx, lang: Lang = "en") {
  const events: AgentEvent[] = [];
  const gen = runTool(s, lang, t, name, args);
  for (;;) {
    const { value, done } = await gen.next();
    if (done) return { result: JSON.parse(value.output) as Record<string, unknown>, events };
    events.push(value);
  }
}

async function mock(s: Session, data: Record<string, unknown>, text = "", lang: Lang = "en"): Promise<AgentEvent[]> {
  const out: AgentEvent[] = [];
  const req = { sessionId: s.id, lang, turn: { text, data } } as unknown as ChatRequest;
  for await (const ev of runMockAgent(req)) out.push(ev);
  return out;
}

const atReview = (): Session => session({
  goal: "protection", dob: "1992-04-10", family: "spouse_kids", income: "10to25", smoker: false, verified: true, mobile: "9876510001",
  state: "review", formStep: 4, intent: "apply",
  draft: { productId: "smart-shield-plus", cover: 10_000_000, term: 30, riders: [], premium: 12_000, fields: {}, version: 7, step: "review", progress: 90 },
});

describe("yes to a callback offer, in Hindi and Tamil", () => {
  const offer = "क्या आप चाहेंगे कि हम किसी सलाहकार के साथ कॉल बैक की व्यवस्था कर दें?";
  it("reads हां / ஆம் followed by punctuation as a yes", () => {
    expect(acceptsCallbackOffer("हां, ठीक है।", offer)).toBe(true);
    expect(acceptsCallbackOffer("ஆம், சரி", "ஆலோசகர் அழைப்பு வேண்டுமா?")).toBe(true);
  });
  it("accepts a longer yes that talks about the call (J08-02)", () => {
    const text = "हां, ठीक है। कोई सलाहकार फोन करके पूरा हिसाब बता दे — महीने की गारंटीड आमदनी और 10 साल बाद मिलने वाली रकम। मेरा नंबर 9876510005 है।";
    expect(acceptsCallbackOffer(text, offer)).toBe(true);
    expect(stageGate(session({ goal: "retirement", lastReply: offer }), "request_human_callback", text, false)).toBeNull();
  });
  it("still refuses a long yes that asks about something else", () => {
    expect(acceptsCallbackOffer("haan theek hai, par pehle batao ki is plan mein maturity par kitna milega aur tax kaisa lagega?", offer)).toBe(false);
  });
});

describe("changing cover, term or riders mid-application", () => {
  it("lets the cover picker follow a review card shown earlier in the same turn (J04-04)", async () => {
    const s = atReview();
    const t = turn("I want to change the cover to 75 lakh");
    await run(s, "continue_application", {}, t);
    expect(t.cards).toContain("review");
    const r = await run(s, "show_cover_picker", { product_id: "smart-shield-plus" }, t);
    expect(r.result.error).toBeUndefined();
    expect(r.result.shown_to_customer).toEqual(["cover"]);
    expect(r.events.some((e) => e.type === "widget" && e.widget.kind === "cover")).toBe(true);
    // Any other second card in that turn is still refused.
    const again = await run(s, "show_plan_cards", { product_ids: ["smart-shield-plus", "eshield-insta"] }, t);
    expect(again.result.refused).toBe(true);
  });

  it("reopens the cover picker on the current draft at review", async () => {
    const s = atReview();
    const r = await run(s, "show_cover_picker", { product_id: "smart-shield-plus" }, turn("Accident benefit rider bhi add karna hai"));
    expect(r.result.shown_to_customer).toEqual(["cover"]);
    const w = r.events.find((e) => e.type === "widget");
    expect(w && w.type === "widget" && w.widget.kind === "cover" && w.widget.cover).toBe(10_000_000);
    expect(s.state).toBe("review");
  });

  it("re-prices, bumps the version and returns to review with the form and uploads kept (J47-01, J48-02, J15-01)", async () => {
    const s = atReview();
    const before = s.draft.premium!;
    const evs = await mock(s, { cover: 10_000_000, term: 30, riders: ["adb"] });
    expect(s.state).toBe("review");
    expect(s.draft.riders).toEqual(["adb"]);
    expect(s.draft.version).toBe(8);
    expect(s.draft.premium).toBeGreaterThan(before);
    expect(evs.some((e) => e.type === "widget" && e.widget.kind === "review")).toBe(true);
    expect(evs.some((e) => e.type === "widget" && e.widget.kind === "form")).toBe(false);
  });
});

describe("existing application facts for Disha", () => {
  it("puts the verified customer's applications in the context, not before OTP", () => {
    const apps = [{ id: "SBIL-2026-004779", product: "SBI Life Smart Platina Plus", cover: 2_500_000, term: 15, premium: 250_000, status: "APPROVED" }];
    expect(context(session({ knownApps: apps, verified: false }), "ta").their_applications).toBeNull();
    const c = context(session({ knownApps: apps, verified: true }), "ta").their_applications;
    expect(c?.[0]).toMatchObject({ application_id: "SBIL-2026-004779", indicative_premium_yearly: 250_000, term_years: 15 });
  });
});

describe("documents step shown again", () => {
  it("resumes at the income check instead of restarting at the PAN upload (J04-04)", async () => {
    const s = atReview();
    s.state = "documents";
    s.draft.step = "doc-income";
    s.docs = [
      { doc_type: "id", label: "PAN card", extracted: [{ key: "fullName", label: "Name", value: "THOMAS GEORGE", confidence: 0.97 }] },
      { doc_type: "income", label: "ITR-V", extracted: [{ key: "annualIncome", label: "Annual income", value: "600000", confidence: 0.9 }] },
    ];
    const r = await run(s, "continue_application", {}, turn("this is wrong, I am retired"));
    expect(r.result.shown_to_customer).toEqual(["extracted"]);
  });
  it("asks for the income proof once the ID is read", async () => {
    const s = atReview();
    s.state = "documents";
    s.draft.step = "docs-id-done";
    s.docs = [{ doc_type: "id", label: "PAN card", extracted: [] }];
    const r = await run(s, "continue_application", {}, turn("next"));
    const w = r.events.find((e) => e.type === "widget");
    expect(w && w.type === "widget" && w.widget.kind === "upload" && w.widget.docType).toBe("income");
  });
});
