import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";
import { GET as pdf } from "../pdf/[id]/route";
import { db, expireVerification, getSession, OTP_TTL_MS } from "@/lib/store";

// The bug: a new tab showed an empty chat, but the server session from an earlier chat in the same browser still
// held the answers (and the OTP), so Disha said "We have your details on file" to an unverified visitor.

function earlierChat(id: string) {
  const s = getSession(id, "en");
  Object.assign(s, {
    goal: "protection", dob: "2000-03-01", family: "spouse_kids", income: "10to25", smoker: false,
    mobile: "9876543210", verified: true, sarvamConversationId: "conv-old", shortlisted: ["smart-shield-plus"],
    state: "explore", lastReply: "Smart Shield Plus fits you best.",
  });
  return s;
}

async function chat(body: Record<string, unknown>) {
  const res = await POST(new NextRequest("http://x/api/chat", { method: "POST", body: JSON.stringify(body) }));
  await res.text();
}

describe("a new conversation does not inherit the last one", () => {
  it("forgets earlier answers, the OTP and the agent's memory when the screen is empty", async () => {
    earlierChat("priv-1");
    await chat({ sessionId: "priv-1", lang: "en", fresh: true, turn: { text: "Hello, I need a term life plan for me" } });
    const s = db.sessions.get("priv-1")!;
    expect(s.dob).toBeUndefined();
    expect(s.income).toBeUndefined();
    expect(s.family).toBeUndefined();
    expect(s.verified).toBe(false);
    expect(s.sarvamConversationId).toBeUndefined();
    expect(s.shortlisted).toEqual([]);
    // Kept so a saved draft can be resumed, after a new OTP.
    expect(s.mobile).toBe("9876543210");
  });
  it("keeps the conversation going while the transcript is on screen", async () => {
    earlierChat("priv-2");
    await chat({ sessionId: "priv-2", lang: "en", turn: { text: "what about riders?" } });
    const s = db.sessions.get("priv-2")!;
    expect(s.dob).toBe("2000-03-01");
    expect(s.verified).toBe(true);
  });
  it("lets an idle OTP lapse after 30 minutes", () => {
    const s = earlierChat("priv-3");
    expect(expireVerification(s, s.lastActive + OTP_TTL_MS - 1000)).toBe(false);
    expect(expireVerification(s, s.lastActive + OTP_TTL_MS + 1000)).toBe(true);
    expect(s.verified).toBe(false);
  });
});

describe("proposal PDF", () => {
  const get = (cookie?: string) => pdf(new NextRequest("http://x/api/pdf/SBIL-2026-001", cookie ? { headers: { cookie } } : {}),
    { params: Promise.resolve({ id: "SBIL-2026-001" }) } as never);
  it("is refused without a verified chat that owns it", async () => {
    expect((await get()).status).toBe(403);
    const s = getSession("priv-4", "en");
    Object.assign(s, { mobile: "9000000001", verified: false });
    expect((await get("disha_sid=priv-4")).status).toBe(403);
    s.verified = true; // verified, but the application belongs to someone else
    expect((await get("disha_sid=priv-4")).status).toBe(403);
  });
});
