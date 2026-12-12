import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";
import { db, getSession } from "@/lib/store";
import { runTool } from "@/lib/agent/sarvam/tools";
import { requestWidget } from "@/lib/agent/mock-agent";
import type { AgentEvent, Widget } from "@/lib/types";

// Returning-customer policy (approved 2026-12-12): the application ID + date of birth fallback shows the stage only
// and pauses after 3 wrong tries; a submitted application is never edited from chat; a lower-cover offer is
// answered on its own card by the verified owner.

async function chat(body: Record<string, unknown>): Promise<AgentEvent[]> {
  const res = await POST(new NextRequest("http://x/api/chat", { method: "POST", body: JSON.stringify(body) }));
  return (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l) as AgentEvent);
}
const widgets = (evs: AgentEvent[]) => evs.filter((e): e is Extract<AgentEvent, { type: "widget" }> => e.type === "widget").map((e) => e.widget);
const text = (evs: AgentEvent[]) => evs.map((e) => (e.type === "text" ? e.delta : "")).join("");
const lookup = (sid: string, dob: string) =>
  chat({ sessionId: sid, lang: "en", turn: { text: "check", data: { lookupAppId: "SBIL-2026-004812", dob } } });

describe("application ID + date of birth lookup", () => {
  it("shows the stage only: no PDF link and a generic next step", async () => {
    Object.assign(getSession("ret-1", "en"), { state: "verify", intent: "status" });
    const w = widgets(await lookup("ret-1", "1988-06-14")).find((x) => x.kind === "tracker") as Extract<Widget, { kind: "tracker" }>;
    expect(w.applicationId).toBe("SBIL-2026-004812");
    expect(w.pdfUrl).toBeUndefined();
    expect(w.next).toMatch(/OTP/);
  });
  it("pauses after 3 wrong tries, even for the right date of birth", async () => {
    Object.assign(getSession("ret-2", "en"), { state: "verify", intent: "status" });
    expect(text(await lookup("ret-2", "1990-01-01"))).toMatch(/don't match/);
    expect(text(await lookup("ret-2", "1990-01-02"))).toMatch(/don't match/);
    const third = await lookup("ret-2", "1990-01-03");
    expect(text(third)).toMatch(/paused for 15 minutes/);
    const right = await lookup("ret-2", "1988-06-14");
    expect(text(right)).toMatch(/paused/);
    expect(widgets(right).some((x) => x.kind === "tracker")).toBe(false);
  });
});

describe("change requests after submitting", () => {
  const run = async (sid: string, args: Record<string, unknown>) => {
    const s = db.sessions.get(sid)!;
    const gen = runTool(s, "en", { text: "", cards: [] }, "request_application_change", args);
    let r = await gen.next();
    while (!r.done) r = await gen.next();
    return JSON.parse(r.value.output);
  };
  it("needs the OTP first and says nothing about the application", async () => {
    Object.assign(getSession("ret-3", "en"), { mobile: "9876500001", verified: false });
    const r = await run("ret-3", { change: "nominee", details: "wife" });
    expect(r.status).toBe("not_verified");
    expect(JSON.stringify(r)).not.toMatch(/SBIL/);
  });
  it("records a change for the verified owner without touching the application", async () => {
    Object.assign(getSession("ret-4", "en"), { mobile: "9876500001", verified: true });
    const before = structuredClone(db.applications.get("SBIL-2026-004812"));
    const r = await run("ret-4", { change: "cover_or_term", details: "raise cover to 1.5 crore" });
    expect(r).toMatchObject({ status: "recorded", application_id: "SBIL-2026-004812", material: true });
    expect(db.applications.get("SBIL-2026-004812")).toEqual(before);
  });
  it("sends a registered-mobile change or a withdrawal to a callback", async () => {
    Object.assign(getSession("ret-5", "en"), { mobile: "9876500001", verified: true });
    for (const change of ["registered_mobile", "withdraw"]) {
      const r = await run("ret-5", { change });
      expect(r.status).toBe("routed_to_callback");
      expect(r.reference).toMatch(/^CB-\d{6}$/);
    }
  });
  it("refuses another customer's application", async () => {
    Object.assign(getSession("ret-6", "en"), { mobile: "9876500002", verified: true });
    const r = await run("ret-6", { change: "nominee", application_id: "SBIL-2026-004812" });
    expect(r.status).toBe("not_found");
  });
});

describe("lower-cover offer", () => {
  const app = { ...db.applications.get("SBIL-2026-004812")!, status: "NEEDS_INFO" as const,
    infoRequest: { items: [], message: "We can offer 95 lakh", kind: "counter_offer" as const, offer: { sumAssured: 9_500_000, premium: 13900, previousCover: 10_000_000 } } };
  it("is answered on an offer card, not an upload slot", () => {
    const w = requestWidget(app, "en");
    expect(w).toMatchObject({ kind: "offer", previousCover: 10_000_000, offeredCover: 9_500_000, premium: 13900 });
  });
  it("asks for the OTP before an unverified chat can answer it", async () => {
    Object.assign(getSession("ret-7", "en"), { mobile: "9876500001", verified: false });
    const evs = await chat({ sessionId: "ret-7", lang: "en", turn: { text: "Accept offer", data: { offerResponse: "accept", applicationId: app.id } } });
    expect(widgets(evs).some((x) => x.kind === "otp")).toBe(true);
    expect(text(evs)).toMatch(/verify/i);
  });
});
