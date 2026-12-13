// A small, safe subset of Markdown for Disha's replies: paragraphs, "-" / "1." lists and **bold**. Nothing else is
// interpreted (no links, HTML, headings or tables), so a reply can never inject markup.

export type Inline = { text: string; bold?: boolean };
export type Block =
  | { kind: "p"; lines: Inline[][] }
  | { kind: "ul"; items: Inline[][] }
  | { kind: "ol"; items: Inline[][]; start: number };

const BULLET = /^\s*(?:[-*•●▪]|–)\s+(.*)$/;
const NUMBERED = /^\s*(\d{1,2})[.)]\s+(.*)$/;

export function inline(text: string): Inline[] {
  const out: Inline[] = [];
  // While streaming, a "**" with no partner yet is hidden instead of flashing on screen.
  const parts = text.split("**");
  const closed = parts.length % 2 === 1;
  parts.forEach((part, i) => {
    if (!part) return;
    const bold = i % 2 === 1 && (closed || i < parts.length - 1);
    out.push(bold ? { text: part, bold } : { text: part });
  });
  return out;
}

export function parseRich(src: string): Block[] {
  const blocks: Block[] = [];
  const lines = src.replace(/\r/g, "").split("\n");
  let para: Inline[][] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", lines: para });
    para = [];
  };
  for (const raw of lines) {
    // Headings become a bold line: the chat bubble has no room for heading sizes.
    const line = raw.replace(/^\s*#{1,6}\s+(.*)$/, "**$1**").replace(/\s+$/, "");
    if (!line.trim()) { flush(); continue; }
    const b = BULLET.exec(line);
    const n = b ? null : NUMBERED.exec(line);
    if (b || n) {
      flush();
      const kind = b ? "ul" : "ol";
      const item = inline((b ? b[1] : n![2]).trim());
      const last = blocks[blocks.length - 1];
      if (last && last.kind === kind) last.items.push(item);
      else if (kind === "ul") blocks.push({ kind: "ul", items: [item] });
      else blocks.push({ kind: "ol", items: [item], start: Number(n![1]) });
      continue;
    }
    // A plain line straight after a list item (no blank line) continues that item.
    const last = blocks[blocks.length - 1];
    if (!para.length && last && last.kind !== "p" && /^\s{2,}/.test(raw)) {
      last.items[last.items.length - 1].push({ text: " " }, ...inline(line.trim()));
      continue;
    }
    para.push(inline(line.trim()));
  }
  flush();
  return blocks;
}

// Plain text of a reply for places that cannot show formatting (the PDF, the portal transcript, Langfuse).
export function plainText(src: string): string {
  return src.replace(/\*\*/g, "").replace(/^\s*#{1,6}\s+/gm, "");
}
