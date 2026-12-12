import type { NextRequest } from "next/server";
import { infoUploadWidget, needsUpload, trackerFor } from "@/lib/agent/mock-agent";
import { backendEnabled, sessionUpdates } from "@/lib/backend";
import { db } from "@/lib/store";
import { hydrate } from "@/lib/persist";
import type { Lang, Widget } from "@/lib/types";

// Polled by the open chat. Returns staff decisions (approve, reject, request info) that this
// customer hasn't seen yet, already in their language, with SMS/WhatsApp previews.
export async function GET(req: NextRequest) {
  const sid = req.nextUrl.searchParams.get("sessionId") ?? "";
  const lang = (req.nextUrl.searchParams.get("lang") ?? "en") as Lang;
  if (!backendEnabled() || !sid) return Response.json([]);
  await hydrate(sid);
  const s = db.sessions.get(sid);
  try {
    const ups = await sessionUpdates(sid, s?.verified ? s.mobile : undefined);
    return Response.json(
      ups.map((u) => {
        const tracker = trackerFor(u.application, lang);
        tracker.notices = u.previews.map((p) => ({ channel: p.channel === "whatsapp_preview" ? "whatsapp" : "sms", text: p.text }));
        tracker.celebrate = u.kind === "approved";
        const widgets: Widget[] = [tracker];
        if (u.kind === "info_requested" && needsUpload(u.application)) widgets.push(infoUploadWidget(u.application, lang));
        return { kind: u.kind, text: u.text, widgets };
      }),
    );
  } catch (e) {
    console.warn("updates failed", e);
    return Response.json([]);
  }
}
