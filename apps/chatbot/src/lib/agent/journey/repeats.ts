// The model sometimes writes a second block in the same turn (after a search or a tool call) that repeats what the
// first block already said: "We note you don't use tobacco ... Do you have any existing life cover?" twice (demo
// rehearsal, 14 Dec). Sentences that closely repeat one already shown this turn are dropped; new facts stay.
const SENTENCE = /[^.!?।]+[.!?।]*/g;
const words = (s: string) => new Set((s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []));

function similar(a: Set<string>, b: Set<string>): boolean {
  if (a.size < 4 || b.size < 4) return false;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared / Math.min(a.size, b.size) >= 0.7;
}

export function dropRepeats(text: string, spoken: string[]): string {
  if (!spoken.length) return text;
  const seen = spoken.flatMap((x) => x.match(SENTENCE) ?? []).map(words);
  return text.split(/\n{2,}/).map((para) => (para.match(SENTENCE) ?? [para])
    .filter((s) => !seen.some((w) => similar(words(s), w))).join("").trim())
    .filter(Boolean).join("\n\n");
}
