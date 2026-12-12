import type { NextRequest } from "next/server";
import { infoUploadWidget, offerWidget, trackerFor } from "@/lib/agent/mock-agent";
import { backendEnabled, sessionUpdates } from "@/lib/backend";
import { db } from "@/lib/store";
import { hydrate, persist } from "@/lib/persist";
import type { Lang, Widget } from "@/lib/types";

// Polled by the open chat. Returns staff decisions (approve, reject, request info, offer a lower cover) that this
// customer hasn't seen yet, already in their language, with SMS/WhatsApp previews.
export async function GET(req: NextRequest) {
  const sid = req.nextUrl.searchParams.get("sessionId") ?? "";
  const lang = (req.nextUrl.searchParams.get("lang") ?? "en") as Lang;
  if (!backendEnabled() || !sid) return Response.json([]);
  await hydrate(sid);
  const s = db.sessions.get(sid);
  try {
    const ups = await sessionUpdates(sid, s?.verified ? s.mobile : undefined);
    const out = ups.map((u) => {
        const tracker = trackerFor(u.application, lang);
        tracker.notices = u.previews.map((p) => ({ channel: p.channel === "whatsapp_preview" ? "whatsapp" : "sms", text: p.text }));
        tracker.celebrate = u.kind === "approved";
        const widgets: Widget[] = [tracker];
        if (u.kind === "info_requested") widgets.push(infoUploadWidget(u.application, lang));
        // A lower-cover offer: Accept / Decline right under the message. Answering it needs the verified owner.
        const offer = u.kind === "offer_made" ? offerWidget(u.application, lang) : null;
        if (offer) widgets.push(offer);
        // Disha's context carries the open offer, so a typed "haan, theek hai" can answer it too.
        if (offer && s) {
          s.openOffer = { applicationId: offer.applicationId, offeredCover: offer.offeredCover, premium: offer.premium, previousCover: offer.previousCover };
          s.screen = { kind: "offer", active: true };
        }
        return { kind: u.kind, text: u.text, widgets };
      });
    if (s && out.some((u) => u.widgets.some((w) => w.kind === "offer"))) await persist(sid);
    return Response.json(out);
  } catch (e) {
    console.warn("updates failed", e);
    return Response.json([]);
  }
}
