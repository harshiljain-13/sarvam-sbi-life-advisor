"use client";

import { Check, Download, FileText, MessageSquare, Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { isMismatch, showVal, type Src } from "@/lib/caseModel";
import { dateTime, LANGS } from "@/lib/format";
import type { Detail } from "@/lib/types";
import { Drawer, Empty, ErrorNote, Skeleton } from "@/components/ui";

// Evidence opens beside the case, never in place of it: the proposal PDF, each uploaded document
// with what doc-extractor read from it, and the chat with Disha.

const clean = (s: string) => s.replace(/ \(synthetic\)/, "");

export function EvidenceDrawer({ d, src, onSrc, onClose }: { d: Detail; src: Src | null; onSrc: (s: Src) => void; onClose: () => void }) {
  const tabs: [Src, string][] = [["form", "Proposal form"], ...d.documents.map((x) => [`doc:${x.id}` as Src, clean(x.label)] as [Src, string]), ["chat", "Chat"]];
  const doc = src?.startsWith("doc:") ? d.documents.find((x) => x.id === Number(src.slice(4))) : undefined;
  const title = src === "form" ? "Proposal form" : src === "chat" ? `Chat with Disha, in ${LANGS[d.lang] ?? d.lang}` : doc ? clean(doc.label) : "Evidence";
  return (
    <Drawer
      open={src != null}
      onClose={onClose}
      title={title}
      sub={
        <>
          {d.customer} · <span className="mono">{d.id}</span>
        </>
      }
      tabs={
        <div className="evtabs" role="tablist" aria-label="Evidence">
          {tabs.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={k === src} className={k === src ? "on" : ""} onClick={() => onSrc(k)}>
              {l}
            </button>
          ))}
        </div>
      }
    >
      {src === "form" && <Pdf d={d} />}
      {doc && <Doc d={d} doc={doc} />}
      {src === "chat" && <Chat d={d} />}
    </Drawer>
  );
}

function Pdf({ d }: { d: Detail }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    let live = true;
    api<Blob>(`/v1/staff/applications/${d.id}/pdf`)
      .then((b) => {
        u = URL.createObjectURL(b);
        if (live) setUrl(u);
      })
      .catch(() => live && setErr("Couldn't load the proposal PDF. The rest of the case still works."));
    return () => {
      live = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [d.id]);
  return (
    <div className="pdfwrap">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="mute sm">
          Generated from the version the customer confirmed in chat (v{d.confirmed_version ?? d.version}).
        </span>
        {url && (
          <a className="pill sm" href={url} download={`${d.id}.pdf`}>
            <Download /> Download
          </a>
        )}
      </div>
      {err && <ErrorNote text={err} />}
      {url ? <iframe title="Proposal form PDF" src={url} /> : !err && <Skeleton className="h-[70vh]" />}
    </div>
  );
}

function Doc({ d, doc }: { d: Detail; doc: Detail["documents"][number] }) {
  return (
    <div className="docs">
      <div className="doclist">
        <div className="doc on" aria-hidden>
          <div className="thumb">
            <FileText />
          </div>
          <b className="sm">{clean(doc.label)}</b>
          <small className="mute">
            {doc.filename || "synthetic sample"} · {dateTime(doc.created_at)}
          </small>
        </div>
        <p className="mute sm" style={{ margin: 0 }}>
          Image previews are not stored for synthetic samples.
        </p>
      </div>
      <div>
        <h2 className="cs">What doc-extractor read</h2>
        <p className="mute sm" style={{ margin: "4px 0 12px" }}>
          Compared with what the customer typed. A mismatch fires UW-DOC-01; income read below 75% fires UW-DOC-02.
        </p>
        {doc.extracted.length === 0 ? (
          <Empty title="Nothing extracted" body="The extractor returned no fields for this upload." />
        ) : (
          <div className="scroll">
            <table className="tb stack">
              <thead>
                <tr>
                  <th>Field</th>
                  <th>On the document</th>
                  <th>Customer typed</th>
                  <th className="num">Confidence</th>
                </tr>
              </thead>
              <tbody>
                {doc.extracted.map((x) => {
                  const mm = isMismatch(x);
                  const low = x.confidence < 0.75;
                  return (
                    <tr key={x.key} className={mm || low ? "hl" : ""}>
                      <td data-l="Field">{x.label}</td>
                      <td data-l="On the document">{showVal(x.key, x.value)}</td>
                      <td data-l="Customer typed">{showVal(x.key, x.customer_value ?? d.fields[x.key])}</td>
                      <td data-l="Confidence" className="num">
                        {mm ? <span className="tag r">Mismatch</span> : low ? <span className="tag a">Low</span> : <span className="ok" title="Matches"><Check className="inline size-4" /></span>}{" "}
                        {Math.round(x.confidence * 100)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Chat({ d }: { d: Detail }) {
  const [en, setEn] = useState(false);
  const hasEn = d.transcript.some((t) => t.text_en);
  if (!d.transcript.length) return <Empty icon={<MessageSquare />} title="No chat" body="This application was not linked to a chat session." />;
  type Item = { at: string; turn?: Detail["transcript"][number]; tool?: Detail["tool_calls"][number] };
  const items: Item[] = [...d.transcript.map((turn) => ({ at: turn.at, turn })), ...d.tool_calls.map((tool) => ({ at: tool.at, tool }))].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="conv">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="mute sm">
          {d.transcript.length} messages, in {LANGS[d.lang] ?? d.lang}
        </span>
        {d.lang !== "en" && (
          <button className="pill sm" aria-pressed={en} disabled={!hasEn} title={hasEn ? "" : "No English translation is stored for this chat"} onClick={() => setEn((x) => !x)}>
            {en ? "Hide English" : "Show English"}
          </button>
        )}
      </div>
      {items.map((it, i) =>
        it.tool ? (
          <div key={i} className="row" style={{ justifyContent: "center" }}>
            <span className={it.tool.ok ? "tool" : "tool err"}>
              <Wrench /> {it.tool.name} <span className="mute">{it.tool.duration_ms} ms</span>
            </span>
          </div>
        ) : it.turn!.role === "user" ? (
          <div key={i} className="bu" lang={d.lang === "en" ? "en" : d.lang === "hinglish" ? "en" : d.lang}>
            {it.turn!.text}
            {en && it.turn!.text_en && <div className="gloss">{it.turn!.text_en}</div>}
          </div>
        ) : (
          <div key={i} className="ba">
            <div className="bt">
              {it.turn!.role === "staff" && <b className="sm">Underwriter message · </b>}
              {it.turn!.text}
              {en && it.turn!.text_en && <div className="gloss">{it.turn!.text_en}</div>}
            </div>
            <span className="at">
              {it.turn!.role === "staff" ? "Underwriter" : "Disha"} · {time(it.turn!.at)}
              {it.turn!.latency_ms ? ` · ${(it.turn!.latency_ms / 1000).toFixed(1)} s` : ""}
            </span>
          </div>
        ),
      )}
    </div>
  );
}
