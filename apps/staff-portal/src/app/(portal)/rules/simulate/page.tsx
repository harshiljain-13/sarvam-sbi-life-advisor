"use client";

import { ArrowRight, ChevronDown, ChevronRight, FlaskConical, Rocket } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { api, errorText } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { RuleSetMeta, SimResult, Verdict } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { TraceRow } from "@/components/application/RightPane";
import { PageHeader } from "@/components/PageHeader";
import { Button, Card, Dialog, Empty, ErrorNote, Field, inputCls, Skeleton, StatusBadge, useToast, VerdictBadge } from "@/components/ui";

const VERDICTS: Verdict[] = ["approve", "refer", "decline"];

export default function SimulatePage() {
  const router = useRouter();
  const toast = useToast();
  const versions = useApi<RuleSetMeta[]>("/v1/staff/rulesets");
  const [version, setVersion] = useState<number | null>(null);
  const [days, setDays] = useState(30);
  const [sim, setSim] = useState<SimResult | null>(null);
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [note, setNote] = useState("");
  const [publishing, setPublishing] = useState(false);

  const live = versions.data?.find((v) => v.status === "live");
  const candidates = versions.data?.filter((v) => v.status !== "live") ?? [];

  useEffect(() => {
    if (!versions.data || version != null) return;
    const fromUrl = Number(new URLSearchParams(window.location.search).get("v"));
    const pick = fromUrl || versions.data.find((v) => v.status === "draft")?.version || null;
    // Pick the version from the URL (or the newest draft) once the list loads.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVersion(pick);
    if (pick) run(pick, days);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versions.data]);

  async function run(v = version, d = days) {
    if (!v) return;
    setRunning(true);
    setErr(null);
    try {
      setSim(await api<SimResult>(`/v1/staff/rulesets/${v}/simulate`, { method: "POST", json: { days: d } }));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setRunning(false);
    }
  }

  async function publish() {
    if (!version) return;
    setPublishing(true);
    try {
      await api(`/v1/staff/rulesets/${version}/publish`, { method: "POST", json: { note } });
      toast(`Rules v${version} are live for new submissions`);
      router.push("/rules");
    } catch (e) {
      toast(errorText(e), "err");
    } finally {
      setPublishing(false);
    }
  }

  const selected = versions.data?.find((v) => v.version === version);
  return (
    <>
      <PageHeader
        title="Rule simulator"
        sub="Re-run a draft rule set over past applications and see whose outcome would change, before anything goes live."
        actions={
          sim && selected && selected.status !== "live" ? (
            <Button variant="primary" onClick={() => setPublishOpen(true)}>
              <Rocket className="size-4" /> Publish v{version}
            </Button>
          ) : null
        }
      />
      <div className="space-y-4 p-6">
        <Card>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Rule set to test">
              <select className={cn(inputCls, "w-72")} value={version ?? ""} onChange={(e) => setVersion(Number(e.target.value) || null)}>
                <option value="">Choose a version…</option>
                {candidates.map((v) => (
                  <option key={v.version} value={v.version}>
                    v{v.version} ({v.status}){v.note ? `: ${v.note}` : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Past applications">
              <select className={cn(inputCls, "w-44")} value={days} onChange={(e) => setDays(Number(e.target.value))}>
                <option value={7}>Last 7 days</option>
                <option value={30}>Last 30 days</option>
                <option value={90}>Last 90 days</option>
              </select>
            </Field>
            <Button onClick={() => run()} loading={running} disabled={!version}>
              <FlaskConical className="size-4" /> Run simulation
            </Button>
            {live && <span className="ml-auto text-xs text-slate-500">Compared against live v{live.version}</span>}
          </div>
        </Card>
        {err && <ErrorNote text={err} onRetry={() => run()} />}
        {!version && versions.data && <Empty title="No draft to test" body="Change a rule on the Rules page and save it as a draft first." />}
        {running && !sim && <Skeleton className="h-64" />}
        {sim && (
          <>
            <div className="grid gap-3 md:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
                <p className="text-xs text-slate-500">Applications re-run</p>
                <p className="mt-1 text-2xl font-semibold tabular">{sim.summary.applications}</p>
              </div>
              {VERDICTS.map((v) => {
                const b = sim.summary.before[v];
                const a = sim.summary.after[v];
                const delta = a - b;
                return (
                  <div key={v} className="rounded-lg border border-slate-200 bg-white px-4 py-3">
                    <VerdictBadge verdict={v} />
                    <p className="mt-1.5 flex items-baseline gap-2 tabular">
                      <span className="text-sm text-slate-500">{b}</span>
                      <ArrowRight className="size-3.5 self-center text-slate-400" />
                      <span className="text-2xl font-semibold">{a}</span>
                      {delta !== 0 && <span className={cn("text-xs font-medium", delta > 0 ? "text-emerald-700" : "text-red-700")}>{delta > 0 ? `+${delta}` : delta}</span>}
                    </p>
                  </div>
                );
              })}
            </div>
            <Card title={`${sim.summary.changed} application${sim.summary.changed === 1 ? "" : "s"} would change outcome`} pad={false}>
              {sim.changed.length === 0 ? (
                <Empty title="No outcome changes" body="This draft gives the same verdict on every application in the window." />
              ) : (
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium" />
                      <th className="px-3 py-2 font-medium">Application</th>
                      <th className="px-3 py-2 font-medium">Customer</th>
                      <th className="px-3 py-2 font-medium">Status now</th>
                      <th className="px-3 py-2 font-medium">Verdict</th>
                      <th className="px-3 py-2 font-medium">Because</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sim.changed.map((c) => (
                      <Fragment key={c.application_id}>
                        <tr className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => setOpen(open === c.application_id ? null : c.application_id)}>
                          <td className="w-8 px-3">{open === c.application_id ? <ChevronDown className="size-4 text-slate-400" /> : <ChevronRight className="size-4 text-slate-400" />}</td>
                          <td className="px-3 py-2 font-mono text-xs">
                            <Link href={`/applications/${c.application_id}`} onClick={(e) => e.stopPropagation()} className="text-brand hover:underline">
                              {c.application_id}
                            </Link>
                          </td>
                          <td className="px-3 py-2">
                            {c.customer}
                            <span className="block text-[11px] text-slate-500">{c.product.replace("SBI Life ", "")}</span>
                          </td>
                          <td className="px-3 py-2">
                            <StatusBadge status={c.status} />
                          </td>
                          <td className="px-3 py-2">
                            <span className="inline-flex items-center gap-1.5">
                              <VerdictBadge verdict={c.before} /> <ArrowRight className="size-3.5 text-slate-400" /> <VerdictBadge verdict={c.after} />
                            </span>
                          </td>
                          <td className="px-3 py-2 text-xs text-slate-600">
                            {c.rules_stopped.length > 0 && <span>No longer fires: {c.rules_stopped.join(", ")}</span>}
                            {c.rules_started.length > 0 && <span className="block">Now fires: {c.rules_started.join(", ")}</span>}
                          </td>
                        </tr>
                        {open === c.application_id && (
                          <tr className="bg-slate-50/60">
                            <td />
                            <td colSpan={5} className="px-3 pb-3">
                              <p className="pt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">New trace</p>
                              {c.new_trace.length ? <ul className="divide-y divide-slate-100">{c.new_trace.map((t) => <TraceRow key={t.id} t={t} />)}</ul> : <p className="text-[13px] text-slate-600">No rule fires. The engine would recommend approve.</p>}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </>
        )}
      </div>
      <Dialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        title={`Publish rules v${version}?`}
        footer={
          <>
            <Button onClick={() => setPublishOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={publish} loading={publishing}>
              Publish
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-[13px] text-slate-700">
          <p>
            v{version} becomes the live rule set for <b>new submissions only</b>. Cases already in review keep their verdict and show a banner that a newer rule set exists. To roll back, publish an earlier version again.
          </p>
          {sim && (
            <p>
              On the last {sim.days} days, this changes {sim.summary.changed} of {sim.summary.applications} outcomes.
            </p>
          )}
          <Field label="Change note">
            <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder={selected?.note || "What changed and why"} />
          </Field>
        </div>
      </Dialog>
    </>
  );
}
