import type { NextRequest } from "next/server";
import { db, appsFor, isVerified } from "@/lib/store";
import { byId } from "@/lib/products";
import { hydrate } from "@/lib/persist";
import { backendEnabled, listApplications } from "@/lib/backend";

// Returns what the homepage needs for "Continue where you left off".
export async function GET(req: NextRequest) {
  const sid = req.nextUrl.searchParams.get("sid") ?? "";
  await hydrate(sid);
  const s = db.sessions.get(sid);
  if (!s?.mobile) return Response.json({ returning: false });
  const cust = db.customers.get(s.mobile);
  const draft = db.drafts.get(s.mobile);
  const apps = backendEnabled() ? await listApplications(s.mobile).catch(() => []) : appsFor(s.mobile);
  const latest = apps.at(-1);
  return Response.json({
    returning: true,
    // No name before OTP: anyone using this browser sees this screen.
    name: isVerified(s) ? (cust?.name?.split(" ")[0] ?? "") : "",
    draft: draft ? { product: byId(draft.productId ?? "")?.name ?? "", progress: draft.progress } : null,
    latest: latest ? { id: latest.id, product: latest.productName, status: latest.status } : null,
  });
}
