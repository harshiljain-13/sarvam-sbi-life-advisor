"use client";

import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { dateTime } from "@/lib/format";
import type { EvalRunRow } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { PageHeader } from "@/components/PageHeader";
import { Badge, Card, Empty, ErrorNote, Skeleton } from "@/components/ui";


type Run = EvalRunRow;

export default function Evals() {
  const router = useRouter();
  const { data, error, reload } = useApi<Run[]>("/v1/staff/evals");
  const trend = data ? [...data].reverse() : [];
  return (
    <>
      <PageHeader title="Eval runs" sub="Results uploaded by the pytest + DeepEval harness. This page reads results; it doesn't run evals." />
      <div className="space-y-4 p-6">
        {error && <ErrorNote text={error} onRetry={reload} />}
        {!data && !error && <Skeleton className="h-64" />}
        {data && data.length === 0 && <Empty title="No eval runs yet" body="Run the harness with the upload flag to see results here." />}
        {trend.length > 1 && (
          <Card title="Pass rate over recent runs">
            <div className="flex h-24 items-end gap-2">
              {trend.map((r) => (
                <div key={r.id} className="flex flex-1 flex-col items-center gap-1" title={`${Math.round(r.pass_rate * 100)}% · ${r.git_sha}`}>
                  <div className="w-full rounded-t bg-brand/80" style={{ height: `${r.pass_rate * 100}%` }} />
                  <span className="font-mono text-[10px] text-slate-500">{r.git_sha.slice(0, 7)}</span>
                </div>
              ))}
            </div>
          </Card>
        )}
        {data && data.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  {["Run", "Date", "Commit", "Agent", "Dataset", "Pass rate", "Critical", "Gates"].map((h) => (
                    <th key={h} className="px-3 py-2 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map((r) => {
                  const failedGates = r.areas.filter((a) => a.passed / a.total < a.gate).length;
                  return (
                    <tr key={r.id} onClick={() => router.push(`/evals/${r.id}`)} className="h-10 cursor-pointer border-t border-slate-100 hover:bg-slate-50">
                      <td className="px-3 font-mono text-xs text-brand">#{r.id}</td>
                      <td className="px-3 text-slate-600">{dateTime(r.created_at)}</td>
                      <td className="px-3 font-mono text-xs">{r.git_sha.slice(0, 7)}</td>
                      <td className="px-3 font-mono text-xs">{r.agent_version}</td>
                      <td className="px-3 font-mono text-xs">{r.dataset_version}</td>
                      <td className="px-3 font-medium tabular">{(r.pass_rate * 100).toFixed(1)}% <span className="font-normal text-slate-500">({r.passed}/{r.total})</span></td>
                      <td className={cn("px-3 tabular", r.critical_failures ? "font-medium text-red-600" : "text-slate-600")}>{r.critical_failures}</td>
                      <td className="px-3">{failedGates ? <Badge tone="amber">{failedGates} below gate</Badge> : <Badge tone="green">All gates met</Badge>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
