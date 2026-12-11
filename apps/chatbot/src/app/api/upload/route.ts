import type { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { holdUpload } from "@/lib/uploads";

// Demo upload: accepts the file, checks type and size, and returns an id.
// With AGENT_MODE=sarvam the bytes are held briefly in memory for the doc-extractor agent; otherwise the mock
// agent simulates extraction.
export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "no_file" }, { status: 400 });
  if (file.size > 8 * 1024 * 1024) return Response.json({ error: "too_large" }, { status: 413 });
  if (!/^(image\/(png|jpe?g|webp)|application\/pdf)$/.test(file.type)) return Response.json({ error: "bad_type" }, { status: 415 });
  const uploadId = randomUUID();
  if (process.env.AGENT_MODE === "sarvam" && file.type.startsWith("image/")) {
    holdUpload(uploadId, new Uint8Array(await file.arrayBuffer()), file.type, file.name);
  }
  return Response.json({ uploadId, name: file.name, size: file.size });
}
