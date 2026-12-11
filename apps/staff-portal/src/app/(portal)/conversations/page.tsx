"use client";

import { AlertCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { ago, LANGS } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import { PageHeader } from "@/components/PageHeader";
import { Badge, Empty, ErrorNote, inputCls, Skeleton } from "@/components/ui";

type Row = { id: string; started_at: string; last_at: string; lang: string; customer: string | null; turns: number; tool_calls: number; outcome: string; median_latency_ms: number | null; agent_version: string; errors: number };

const OUTCOMES: Record<string, string> = { applied: "Applied", status_check: "Status check", dropped: "Dropped", out_of_scope: "Out of scope", in_progress: "In progress" };

export default function Conversations() {
  const router = useRouter();
  const [outcome, setOutcome] = useState("");
  const [lang, setLang] = useState("");
  const [errs, setErrs] = useState(false);
  const p = new URLSearchParams();
  if (outcome) p.set("outcome", outcome);
  if (lang) p.set("lang", lang);
  if (errs) p.set("has_error", "true");
  const { data, error, loading, reload } = useApi<Row[]>(`/v1/staff/conversations?${p}`, { poll: 20000 });
  return (
    <>
      <PageHeader title="Conversations" sub="Every Disha chat session with its turns, tool calls and latency. The same log feeds the evals." />
      <div className="space-y-3 p-6">
        <div className="flex flex-wrap gap-2">
          <select aria-label="Outcome" className={cn(inputCls, "w-auto")} value={outcome} onChange={(e) => setOutcome(e.target.value)}>
            <option value="">Outcome: all</option>
            {Object.entries(OUTCOMES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <select aria-label="Language" className={cn(inputCls, "w-auto")} value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="">Language: all</option>
            {Object.entries(LANGS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 text-[13px]">
            <input type="checkbox" className="accent-brand" checked={errs} onChange={(e) => setErrs(e.target.checked)} /> Has errors
          </label>
        </div>
        {error && <ErrorNote text={error} onRetry={reload} />}
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[900px] text-left text-[13px]">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                {["Session", "Started", "Customer", "Language", "Turns", "Tool calls", "Outcome", "Median latency", "Agent version"].map((h) => (
                  <th key={h} className="px-3 py-2 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && !data && (
                <tr>
                  <td colSpan={9} className="p-3"><Skeleton className="h-40" /></td>
                </tr>
              )}
              {data?.map((r) => (
                <tr key={r.id} onClick={() => router.push(`/conversations/${r.id}`)} className="h-10 cursor-pointer border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-3 font-mono text-xs text-brand">
                    {r.id.slice(0, 12)}
                    {r.errors > 0 && <AlertCircle className="ml-1 inline size-3.5 text-red-500" aria-label={`${r.errors} errors`} />}
                  </td>
                  <td className="px-3 text-slate-600 tabular">{ago(r.started_at)}</td>
                  <td className="px-3 tabular">{r.customer ?? <span className="text-slate-400">anonymous</span>}</td>
                  <td className="px-3">{LANGS[r.lang] ?? r.lang}</td>
                  <td className="px-3 tabular">{r.turns}</td>
                  <td className="px-3 tabular">{r.tool_calls}</td>
                  <td className="px-3"><Badge tone={r.outcome === "applied" ? "green" : r.outcome === "dropped" ? "amber" : "slate"}>{OUTCOMES[r.outcome] ?? r.outcome}</Badge></td>
                  <td className="px-3 tabular">{r.median_latency_ms ? `${(r.median_latency_ms / 1000).toFixed(1)} s` : "-"}</td>
                  <td className="px-3 font-mono text-xs text-slate-600">{r.agent_version}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data && !data.length && <Empty title="No conversations" body="Sessions appear here once customers chat with Disha." />}
        </div>
      </div>
    </>
  );
}
