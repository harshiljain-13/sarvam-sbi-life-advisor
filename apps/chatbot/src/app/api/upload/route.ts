import type { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { extractAndStore } from "@/lib/agent/sarvam/extract";

// Live agent turns (several tool rounds) and document extraction can take tens of seconds.
export const maxDuration = 120;

// Upload: accepts a photo or screenshot of a document (PNG, JPEG or WebP), checks type and size, returns an id.
// With AGENT_MODE=sarvam, images are read by the doc-extractor agent right here, while the bytes are in hand,
// and only the extracted fields are kept (the file itself is not stored). PDFs are refused: the extractor reads
// images only, and an upload nobody read must never turn into document values (review item G1).
export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "no_file" }, { status: 400 });
  if (file.size > 8 * 1024 * 1024) return Response.json({ error: "too_large" }, { status: 413 });
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return Response.json({ error: "bad_type" }, { status: 415 });
  const uploadId = randomUUID();
  if (process.env.AGENT_MODE === "sarvam") {
    try {
      const slot = form.get("slot") === "income" ? "income" : "id";
      await extractAndStore(uploadId, new Uint8Array(await file.arrayBuffer()), file.type, file.name, slot);
    } catch (e) {
      console.error("extraction failed; the chat will ask for a clearer photo", e);
    }
  }
  return Response.json({ uploadId, name: file.name, size: file.size });
}
