import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/persist", () => ({ hydrate: async () => {} }));
vi.mock("@/lib/backend", () => ({ backendEnabled: () => false, listApplications: async () => [] }));

import { GET } from "./route";
import { db, getSession } from "@/lib/store";

async function home(sid: string) {
  return (await GET(new NextRequest(`http://x/api/session?sid=${sid}`))).json();
}

// The home screen is a new chat that anyone using this device can open: nothing personal before OTP.
describe("home screen before OTP", () => {
  it("shows no name, plan or application id even right after a verified chat", async () => {
    const s = getSession("home-1", "hi");
    s.mobile = "9876500002"; // seeded Priya: a saved draft and an approved application
    s.verified = true;
    const body = await home("home-1");
    expect(body).toEqual({ returning: true, hasDraft: true, hasApplication: false });
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/Priya|SBIL-|Smart|Scholar|Platina/);
  });

  it("offers a status tile without the application id when only a submitted application exists", async () => {
    const s = getSession("home-2", "en");
    s.mobile = "9876500002";
    const draft = db.drafts.get(s.mobile);
    db.drafts.delete(s.mobile);
    try {
      const body = await home("home-2");
      expect(body).toEqual({ returning: true, hasDraft: false, hasApplication: true });
    } finally {
      if (draft) db.drafts.set(s.mobile, draft);
    }
  });

  it("is not returning without a mobile on this device", async () => {
    getSession("home-3", "en");
    expect(await home("home-3")).toEqual({ returning: false });
  });
});
