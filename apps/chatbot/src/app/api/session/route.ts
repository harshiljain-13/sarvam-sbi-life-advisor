import type { NextRequest } from "next/server";
import { db, appsFor } from "@/lib/store";
import { hydrate } from "@/lib/persist";
import { backendEnabled, listApplications } from "@/lib/backend";

// Returns what the homepage needs for "Continue where you left off".
// The home screen is a new chat on a device that anyone may be using, and the first turn from it starts a new
// conversation that drops the earlier OTP (store.startNewConversation). So it shows nothing personal: no name, no
// plan, no application id. Only whether this device has a saved draft or a submitted application, so it can offer
// a tile that leads to the OTP step.
export async function GET(req: NextRequest) {
  const sid = req.nextUrl.searchParams.get("sid") ?? "";
  await hydrate(sid);
  const s = db.sessions.get(sid);
  if (!s?.mobile) return Response.json({ returning: false });
  const hasDraft = db.drafts.has(s.mobile);
  const apps = hasDraft ? [] : backendEnabled() ? await listApplications(s.mobile).catch(() => []) : appsFor(s.mobile);
  return Response.json({ returning: true, hasDraft, hasApplication: apps.length > 0 });
}
