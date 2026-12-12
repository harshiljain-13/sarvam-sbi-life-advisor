import { afterEach, describe, expect, it, vi } from "vitest";
import { getSession, type Session } from "../../store";
import type { AgentEvent, ChatRequest, Lang } from "../../types";
import { agentHooks, runMockAgent } from "../mock-agent";

// Fixes from the 12 December architecture review (Pragalbh's review pack, items C1/C2/M1/M2).

let n = 0;
function session(patch: Partial<Session> = {}): Session {
  const s = getSession(`reviewfix-${n++}`, "en");
  Object.assign(s, patch);
  return s;
}

async function mock(s: Session, data: Record<string, unknown>, text = "", lang: Lang = "en"): Promise<AgentEvent[]> {
  const out: AgentEvent[] = [];
  const req = { sessionId: s.id, lang, turn: { text, data } } as unknown as ChatRequest;
  for await (const ev of runMockAgent(req)) out.push(ev);
  return out;
}

const atDocuments = (): Session => session({
  goal: "protection", dob: "1992-04-10", family: "spouse_kids", income: "10to25", smoker: false, verified: true, mobile: "9876510002",
  state: "documents", formStep: 4, intent: "apply",
  draft: { productId: "smart-shield-plus", cover: 10_000_000, term: 30, riders: [], premium: 12_000, fields: { fullName: "Asha Rao", annualIncome: "1500000" }, version: 3, step: "documents", progress: 70 },
});

describe("C1: an upload with no extraction never becomes document values", () => {
  const saved = agentHooks.extract;
  afterEach(() => { agentHooks.extract = saved; });

  it.each(["id", "income"])("asks for a new photo when the extractor has nothing for a %s upload", async (docType) => {
    agentHooks.extract = async () => null; // extractor failed or never saw the file
    const s = atDocuments();
    const events = await mock(s, { uploadId: `up-${docType}`, docType, fileName: "slip.pdf" });
    expect(s.docs.filter((d) => d.doc_type === docType)).toEqual([]);
    expect(events.some((e) => e.type === "widget" && e.widget.kind === "extracted")).toBe(false);
    const text = events.filter((e) => e.type === "text").map((e) => (e as { text?: string }).text ?? "").join(" ");
    expect(text).not.toMatch(/Acme|ABCDE1234F/);
    expect(s.turnGuards?.some((g) => g.guard === "no_extraction")).toBe(true);
    expect(s.reuploads?.[docType]).toBe(1);
  });

  it("offers a person after the third unreadable upload", async () => {
    agentHooks.extract = async () => null;
    const s = atDocuments();
    for (let i = 0; i < 3; i++) await mock(s, { uploadId: `up-${i}`, docType: "income", fileName: "x.jpg" });
    expect(s.docs).toEqual([]);
    expect(s.reuploads?.income).toBe(3);
  }, 20_000);

  it("still uses the simulated reader when no extractor is configured (AGENT_MODE=mock)", async () => {
    agentHooks.extract = undefined;
    const s = atDocuments();
    await mock(s, { uploadId: "up-mock", docType: "id", fileName: "pan.jpg" });
    expect(s.docs.find((d) => d.doc_type === "id")?.label).toMatch(/synthetic/);
  });
});

describe("M1 + H6: submit is idempotent and carries the Confirm tap", () => {
  const input = {
    mobile: "9876510009", lang: "en", sessionId: "chat-1", productId: "smart-shield-plus", cover: 10_000_000, term: 30,
    premium: 12000, riders: [], fields: { fullName: "A" }, docs: [{ doc_type: "id", label: "PAN card", extracted: [] }],
    clientRef: "chat-1:v7",
    consent: { tapped_at: "2026-12-12T10:00:00.000Z", token_hash: "abcd1234abcd1234", chat_draft_version: 7, declaration_ticked: true, source: "review_card_tap" },
  };
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } });
  afterEach(() => { vi.unstubAllGlobals(); calls.length = 0; });

  it("sends the key and the tap evidence on a first submit", async () => {
    const { submitApplication } = await import("../../backend");
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      calls.push({ url, body: init.body ? JSON.parse(String(init.body)) : {} });
      if (url.endsWith("/v1/applications")) return json({ id: "SBIL-1", version: 1, status: "draft", existing: false, documents: 0 });
      return json({ id: "SBIL-1", status: "UNDER_REVIEW" });
    });
    await submitApplication(input);
    expect(calls[0].body.client_ref).toBe("chat-1:v7");
    const confirm = calls.find((c) => c.url.endsWith("/confirm"))!;
    expect(confirm.body.consent).toMatchObject({ token_hash: "abcd1234abcd1234", draft_version: 1, chat_draft_version: 7 });
  });

  it("a retry after a lost response returns the already-submitted application, with no second confirm or submit", async () => {
    const { submitApplication } = await import("../../backend");
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      calls.push({ url, body: init.body ? JSON.parse(String(init.body)) : {} });
      if (url.endsWith("/v1/applications")) return json({ id: "SBIL-1", version: 1, status: "underwriting_done", existing: true, documents: 1 });
      if (url.includes("/v1/customers/")) return json([{ id: "SBIL-1", status: "UNDER_REVIEW" }]);
      throw new Error(`unexpected call ${url}`);
    });
    const app = await submitApplication(input);
    expect(app.id).toBe("SBIL-1");
    expect(calls.some((c) => /\/(documents|confirm|submit)$/.test(c.url))).toBe(false);
  });
});

describe("M2: plans after a status check move the stage back to browsing", () => {
  it("leaves stage I once plan cards are shown, through the real tool", async () => {
    const { runTool } = await import("../sarvam/tools");
    const { stageOf } = await import("./stage");
    const s = session({ goal: "protection", dob: "1990-01-01", family: "spouse_kids", income: "10to25", smoker: false,
      state: "status", intent: "status", verified: true, mobile: "9876510011" });
    expect(stageOf(s)).toBe("I");
    const gen = runTool(s, "en", { text: "show me term plans", cards: [] }, "show_plan_cards", { goal: "protection" });
    let r = await gen.next();
    while (!r.done) r = await gen.next();
    expect(JSON.parse(r.value.output).refused).toBeFalsy();
    expect(s.state).toBe("explore");
    expect(stageOf(s)).toBe("C");
  });
});
