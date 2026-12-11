import "server-only";

// Short-lived in-memory copy of uploaded files so the doc-extractor agent can read them. Demo only: files are
// synthetic, kept at most 30 minutes, and never written to disk. With several server instances, the upload and
// the chat turn may land on different instances; extraction then falls back to the simulated reader.
type Held = { bytes: Uint8Array<ArrayBuffer>; mime: string; name: string; at: number };
const g = globalThis as unknown as { __uploads?: Map<string, Held> };
const held = (g.__uploads ??= new Map());
const TTL = 30 * 60 * 1000;

export function holdUpload(id: string, bytes: Uint8Array<ArrayBuffer>, mime: string, name: string) {
  const now = Date.now();
  for (const [k, v] of held) if (now - v.at > TTL) held.delete(k);
  while (held.size >= 50) held.delete(held.keys().next().value as string);
  held.set(id, { bytes, mime, name, at: now });
}

export function takeUpload(id: string): Held | undefined {
  const v = held.get(id);
  if (v) held.delete(id);
  return v;
}
