"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { dateTime } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import { PageHeader } from "@/components/PageHeader";
import { Badge, Card, ErrorNote, Skeleton } from "@/components/ui";
import type { EvalRunRow as Run } from "@/lib/types";

type Failure = { case_id: string; area: string; severity: string; expected: string; got: string; judge_reason: string; transcript: { role: string; text: string }[] };

export default function EvalRun() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useApi<Run & { failures: Failure[] }>(`/v1/staff/evals/${id}`);
  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Link href="/evals" aria-label="Back" className="text-slate-400 hover:text-slate-700"><ArrowLeft className="size-4" /></Link>
            Eval run #{id}
          </span>
        }
        sub={data ? `${dateTime(data.created_at)} · commit ${data.git_sha} · agent ${data.agent_version} · ${data.dataset_version}` : undefined}
      />
      <div className="space-y-4 p-6">
        {error && <ErrorNote text={error} onRetry={reload} />}
        {!data && !error && <Skeleton className="h-96" />}
        {data && (
          <>
            <Card title={`Pass rate by area · overall ${(data.pass_rate * 100).toFixed(1)}%, ${data.critical_failures} critical`}>
              <ul className="space-y-2">
                {data.areas.map((a) => {
                  const rate = a.passed / a.total;
                  const ok = rate >= a.gate;
                  return (
                    <li key={a.area} className="grid grid-cols-[48px_220px_1fr_120px] items-center gap-3 text-[13px]">
                      <span className="font-mono text-xs text-slate-500">{a.area}</span>
                      <span className="truncate text-slate-800">{a.name}</span>
                      <div className="relative h-2.5 rounded-full bg-slate-100">
                        <div className={cn("h-full rounded-full", ok ? "bg-emerald-500" : "bg-amber-500")} style={{ width: `${rate * 100}%` }} />
                        <div className="absolute -top-1 h-4.5 w-0.5 bg-slate-700" style={{ left: `${a.gate * 100}%` }} title={`Gate ${a.gate * 100}%`} />
                      </div>
                      <span className={cn("tabular", ok ? "text-slate-700" : "font-medium text-amber-700")}>
                        {Math.round(rate * 100)}% <span className="text-slate-400">/ gate {Math.round(a.gate * 100)}%</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>
            <Card title={`Failing cases (${data.failures.length})`} pad={false}>
              <ul className="divide-y divide-slate-100">
                {data.failures.map((f) => (
                  <li key={f.case_id} className="px-4 py-3">
                    <details>
                      <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-[13px]">
                        <span className="font-mono text-xs">{f.case_id}</span>
                        <Badge>{f.area}</Badge>
                        <Badge tone={f.severity === "critical" ? "red" : f.severity === "major" ? "amber" : "slate"}>{f.severity}</Badge>
                        <span className="text-slate-700">{f.got}</span>
                      </summary>
                      <div className="mt-2 grid gap-3 text-[13px] md:grid-cols-2">
                        <div>
                          <p className="text-[11px] font-semibold uppercase text-slate-500">Expected</p>
                          <p>{f.expected}</p>
                          <p className="mt-2 text-[11px] font-semibold uppercase text-slate-500">Judge</p>
                          <p className="text-slate-700">{f.judge_reason}</p>
                        </div>
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-semibold uppercase text-slate-500">Transcript</p>
                          {f.transcript.map((t, i) => (
                            <p key={i} className={cn("rounded px-2 py-1", t.role === "user" ? "bg-brand-50" : "bg-slate-100")}>
                              <span className="text-[11px] text-slate-500">{t.role}: </span>
                              {t.text}
                            </p>
                          ))}
                        </div>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        )}
      </div>
    </>
  );
}
