import type { NextRequest } from "next/server";
import { randomUUID } from "crypto";

// Demo upload: accepts the file, checks type and size, and returns an id.
// Extraction is simulated by the mock agent; the backend will run real OCR on synthetic docs.
export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "no_file" }, { status: 400 });
  if (file.size > 8 * 1024 * 1024) return Response.json({ error: "too_large" }, { status: 413 });
  if (!/^(image\/(png|jpe?g|webp)|application\/pdf)$/.test(file.type)) return Response.json({ error: "bad_type" }, { status: 415 });
  return Response.json({ uploadId: randomUUID(), name: file.name, size: file.size });
}
