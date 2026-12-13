"use client";

import { Fragment, type ReactNode } from "react";
import { parseRich, type Inline } from "@/lib/rich";

function Line({ parts }: { parts: Inline[] }) {
  return <>{parts.map((p, i) => (p.bold ? <strong key={i} className="font-semibold text-ink">{p.text}</strong> : <Fragment key={i}>{p.text}</Fragment>))}</>;
}

// Disha's reply with paragraphs, lists and bold (see lib/rich.ts for what is interpreted).
export function RichText({ text, tail }: { text: string; tail?: ReactNode }) {
  const blocks = parseRich(text);
  const end = (i: number) => (i === blocks.length - 1 ? tail : null);
  return (
    <div className="space-y-2.5">
      {blocks.map((b, i) => {
        if (b.kind === "p") return <p key={i}>{b.lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}<Line parts={l} /></Fragment>)}{end(i)}</p>;
        if (b.kind === "ul") return <ul key={i} className="list-disc space-y-1 pl-5 marker:text-sky">{b.items.map((it, j) => <li key={j}><Line parts={it} />{j === b.items.length - 1 && end(i)}</li>)}</ul>;
        return <ol key={i} start={b.start} className="list-decimal space-y-1 pl-5 marker:font-semibold marker:text-indigo">{b.items.map((it, j) => <li key={j}><Line parts={it} />{j === b.items.length - 1 && end(i)}</li>)}</ol>;
      })}
    </div>
  );
}
