"use client";

import { ArrowLeft, ExternalLink, Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { dateTime, LANGS } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import { liveTraceUrl } from "@/lib/langfuse";
import { PageHeader } from "@/components/PageHeader";
import { Badge, ErrorNote, Skeleton } from "@/components/ui";

type Item =
  | { type: "turn"; role: string; text: string; steps: string[]; widgets: string[]; latency_ms: number | null; error: string | null; at: string }
  | { type: "tool"; name: string; args: Record<string, unknown>; result: Record<string, unknown>; ok: boolean; duration_ms: number; at: string };
type Conv = { id: string; lang: string; outcome: string; agent_version: string; started_at: string; applications: string[]; items: Item[] };

export default function Conversation() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useApi<Conv>(`/v1/staff/conversations/${id}`);
  // Live chats are exported to Langfuse, one trace per session; older chats (before the export) have no trace.
  const [trace, setTrace] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    liveTraceUrl(id).then((u) => live && setTrace(u)).catch(() => {});
    return () => { live = false; };
  }, [id]);
  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Link href="/conversations" aria-label="Back" className="text-slate-400 hover:text-slate-700"><ArrowLeft className="size-4" /></Link>
            Session <span className="font-mono text-sm text-slate-500">{id}</span>
          </span>
        }
        sub={data ? `${LANGS[data.lang] ?? data.lang} · ${data.outcome} · agent ${data.agent_version} · started ${dateTime(data.started_at)}` : undefined}
        actions={
          <>
            {data?.applications.map((a) => (
              <Link key={a} href={`/applications/${a}`} className="font-mono text-xs text-brand hover:underline">{a}</Link>
            ))}
            {trace && (
              <a href={trace} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-brand hover:underline">
                Trace in Langfuse <ExternalLink className="size-3" />
              </a>
            )}
          </>
        }
      />
      <div className="mx-auto max-w-3xl space-y-2.5 p-6">
        {error && <ErrorNote text={error} onRetry={reload} />}
        {!data && !error && <Skeleton className="h-96" />}
        {data?.items.map((it, i) =>
          it.type === "tool" ? (
            <details key={i} className={cn("rounded-md border px-3 py-1.5 text-xs", it.ok ? "border-slate-200 bg-white" : "border-red-200 bg-red-50")}>
              <summary className="flex cursor-pointer items-center gap-2 font-mono">
                <Wrench className="size-3.5 text-slate-400" /> {it.name}
                <span className="text-slate-500">{it.duration_ms} ms</span>
                {!it.ok && <Badge tone="red">error</Badge>}
                <span className="ml-auto text-slate-400">{dateTime(it.at)}</span>
              </summary>
              <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-[11px] text-slate-700">args: {JSON.stringify(it.args, null, 2)}{"\n"}result: {JSON.stringify(it.result, null, 2)}</pre>
            </details>
          ) : (
            <div key={i} className={cn("flex", it.role === "user" ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[80%] rounded-lg px-3 py-2 text-[13px]", it.role === "user" ? "bg-brand text-white" : it.role === "staff" ? "border border-sky-200 bg-sky-50" : "border border-slate-200 bg-white")}>
                {it.steps.length > 0 && <p className="mb-1 text-[11px] text-slate-400">{it.steps.join(" → ")}</p>}
                <p className="whitespace-pre-wrap">{it.text?.replace(/\*\*/g, "") || <span className="italic text-slate-400">(widget only)</span>}</p>
                {it.widgets.length > 0 && <p className="mt-1 flex flex-wrap gap-1">{it.widgets.map((w, j) => <Badge key={j}>{w}</Badge>)}</p>}
                {it.error && <p className="mt-1 text-xs text-red-600">Error: {it.error}</p>}
                <p className={cn("mt-1 text-[10px]", it.role === "user" ? "text-white/70" : "text-slate-400")}>
                  {dateTime(it.at)}
                  {it.latency_ms ? ` · ${(it.latency_ms / 1000).toFixed(1)} s` : ""}
                </p>
              </div>
            </div>
          ),
        )}
      </div>
    </>
  );
}
