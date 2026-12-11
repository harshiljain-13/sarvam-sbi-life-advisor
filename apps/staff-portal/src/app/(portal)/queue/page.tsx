"use client";

import { AlertTriangle, CheckCircle2, Clock4, Handshake, Search, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, errorText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { ago, inr, LANG_SHORT, LANGS, PRODUCTS, slaLeft } from "@/lib/format";
import type { QueueRow } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { PageHeader } from "@/components/PageHeader";
import { Badge, Button, Empty, ErrorNote, inputCls, Skeleton, StatusBadge, Tabs, useToast, VerdictBadge } from "@/components/ui";

type Tab = "review" | "mine" | "unassigned" | "awaiting" | "decided";
type Kpis = { waiting: number; breaching: number; decided_today: number; agreement_rate: number | null; agreement_n: number; sla_hours: number };

const FILTER_KEY = "uw_queue_filters";

export default function QueuePage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("review");
  const [verdict, setVerdict] = useState("");
  const [product, setProduct] = useState("");
  const [lang, setLang] = useState("");
  const [assignee, setAssignee] = useState("any");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    try {
      const f = JSON.parse(localStorage.getItem(FILTER_KEY) ?? "{}");
      // Restoring saved filters from storage after mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (f.tab) setTab(f.tab);
      if (f.verdict) setVerdict(f.verdict);
      if (f.product) setProduct(f.product);
      if (f.lang) setLang(f.lang);
      if (f.assignee) setAssignee(f.assignee);
    } catch {}
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const params = new URLSearchParams({ tab, assignee });
  if (verdict) params.set("verdict", verdict);
  if (product) params.set("product", product);
  if (lang) params.set("lang", lang);
  const path = `/v1/staff/queue?${params}`;
  useEffect(() => {
    localStorage.setItem(FILTER_KEY, JSON.stringify({ tab, verdict, product, lang, assignee }));
  }, [tab, verdict, product, lang, assignee]);

  const queue = useApi<{ rows: QueueRow[]; counts: Record<string, number> }>(path, { poll: 15000 });
  const kpis = useApi<Kpis>("/v1/staff/kpis", { poll: 15000 });

  const rows = useMemo(() => {
    const all = queue.data?.rows ?? [];
    const s = q.trim().toLowerCase();
    if (!s) return all;
    return all.filter((r) => r.id.toLowerCase().includes(s) || r.customer.toLowerCase().includes(s) || r.mobile.includes(s.slice(-2)));
  }, [queue.data, q]);
  const selected = Math.min(sel, Math.max(rows.length - 1, 0));
  useEffect(() => {
    sessionStorage.setItem("uw_queue_ids", JSON.stringify(rows.map((r) => r.id)));
  }, [rows]);

  // Keyboard: j/k to move, Enter to open (ignored while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName)) return;
      if (e.key === "j") setSel((i) => Math.min(i + 1, rows.length - 1));
      if (e.key === "k") setSel((i) => Math.max(i - 1, 0));
      if (e.key === "Enter" && rows[selected]) router.push(`/applications/${rows[selected].id}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rows, selected, router]);

  async function pickUp(id: string) {
    try {
      await api(`/v1/staff/applications/${id}/pick-up`, { method: "POST", json: {} });
      toast(`Picked up ${id}`);
      router.push(`/applications/${id}`);
    } catch (e) {
      toast(errorText(e), "err");
      queue.reload();
    }
  }

  const counts = queue.data?.counts;
  const k = kpis.data;
  return (
    <>
      <PageHeader title="Work queue" sub={`Applications Disha has submitted. The SLA is ${k?.sla_hours ?? 24} hours from submission. Updates every 15 seconds.`} />
      <div className="space-y-4 p-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi icon={Clock4} label="Waiting for review" value={k?.waiting} />
          <Kpi icon={AlertTriangle} label="Breaching SLA" value={k?.breaching} tone={k && k.breaching > 0 ? "red" : undefined} />
          <Kpi icon={CheckCircle2} label="Decided today" value={k?.decided_today} />
          <Kpi
            icon={Handshake}
            label="Engine agreement (7 days)"
            value={k ? (k.agreement_rate == null ? "-" : `${Math.round(k.agreement_rate * 100)}%`) : undefined}
            hint={k ? `Human decisions matching approve or decline verdicts, n=${k.agreement_n}` : undefined}
          />
        </div>

        <div className="rounded-lg border border-slate-200 bg-white">
          <Tabs
            className="px-2"
            value={tab}
            onChange={(v) => {
              setTab(v);
              setSel(0);
            }}
            items={[
              { value: "review", label: "Awaiting review", count: counts?.review },
              { value: "mine", label: "My cases", count: counts?.mine },
              { value: "unassigned", label: "Unassigned", count: counts?.unassigned },
              { value: "awaiting", label: "Awaiting customer", count: counts?.awaiting },
              { value: "decided", label: "Decided" },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2.5">
            <div className="relative w-64">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-slate-400" />
              <input aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="App ID, name or last digits" className={cn(inputCls, "pl-8")} />
            </div>
            <Select label="Engine verdict" value={verdict} onChange={setVerdict} options={{ approve: "Approve", refer: "Refer", decline: "Decline" }} />
            <Select label="Product" value={product} onChange={setProduct} options={PRODUCTS} />
            <Select label="Language" value={lang} onChange={setLang} options={LANGS} />
            <Select label="Assignee" value={assignee === "any" ? "" : assignee} onChange={(v) => setAssignee(v || "any")} options={{ me: "Me", unassigned: "Unassigned" }} anyLabel="Anyone" />
            {(verdict || product || lang || assignee !== "any" || q) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setVerdict("");
                  setProduct("");
                  setLang("");
                  setAssignee("any");
                  setQ("");
                }}
              >
                Clear filters
              </Button>
            )}
            <span className="ml-auto hidden text-[11px] text-slate-400 md:block">
              <kbd className="rounded border border-slate-200 px-1">j</kbd> <kbd className="rounded border border-slate-200 px-1">k</kbd> to move,{" "}
              <kbd className="rounded border border-slate-200 px-1">Enter</kbd> to open
            </span>
          </div>
          {queue.error && (
            <div className="p-3">
              <ErrorNote text={queue.error} onRetry={queue.reload} />
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-left text-[13px]">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  {["Application", "Customer", "Product", "Sum assured", "Engine", "Top reason", "Lang", "Submitted", "SLA", "Status", "Assignee"].map((h) => (
                    <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {queue.loading && !queue.data &&
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td colSpan={11} className="px-3 py-2">
                        <Skeleton className="h-6" />
                      </td>
                    </tr>
                  ))}
                {rows.map((r, i) => {
                  const sla = slaLeft(r.sla_due, now);
                  const open = r.status === "underwriting_done" || r.status === "in_review";
                  return (
                    <tr
                      key={r.id}
                      onClick={() => router.push(`/applications/${r.id}`)}
                      onMouseEnter={() => setSel(i)}
                      className={cn("group h-10 cursor-pointer border-t border-slate-100", i === selected ? "bg-accent-50/60" : "hover:bg-slate-50")}
                    >
                      <td className="whitespace-nowrap px-3 font-mono text-xs">
                        <Link href={`/applications/${r.id}`} onClick={(e) => e.stopPropagation()} className="text-brand hover:underline">
                          {r.id}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-3 py-1">
                        <div className="font-medium leading-tight text-slate-900">{r.customer}</div>
                        <div className="text-[11px] leading-tight text-slate-500 tabular">{r.mobile}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 text-slate-700">{r.product}</td>
                      <td className="whitespace-nowrap px-3 tabular">{inr(r.sum_assured)}</td>
                      <td className="px-3">
                        <VerdictBadge verdict={r.engine_verdict} />
                      </td>
                      <td className="max-w-[240px] truncate px-3 text-slate-600" title={r.top_reason}>
                        {r.top_rule && <span className="mr-1 font-mono text-[11px] text-slate-400">{r.top_rule}</span>}
                        {r.top_reason}
                      </td>
                      <td className="px-3">
                        <span title={LANGS[r.lang]} className="text-xs text-slate-600">
                          {LANG_SHORT[r.lang] ?? r.lang}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 text-slate-600 tabular">{ago(r.submitted_at, now)}</td>
                      <td className={cn("whitespace-nowrap px-3 tabular", open ? (sla.breached ? "font-medium text-red-600" : sla.soon ? "text-amber-700" : "text-slate-600") : "text-slate-400")}>
                        {open ? sla.text : "-"}
                      </td>
                      <td className="px-3">
                        <div className="flex items-center gap-1">
                          <StatusBadge status={r.status} />
                          {r.info_answered && r.status !== "awaiting_customer" && <Badge tone="sky">Info received</Badge>}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3">
                        {r.assignee ? (
                          <span className={cn("text-slate-700", r.assignee.id === user?.id && "font-medium text-brand")}>{r.assignee.id === user?.id ? "You" : r.assignee.name}</span>
                        ) : open ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                            onClick={(e) => {
                              e.stopPropagation();
                              pickUp(r.id);
                            }}
                          >
                            <UserPlus className="size-3.5" /> Pick up
                          </Button>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!queue.loading && rows.length === 0 && !queue.error && (
              <Empty title={tab === "review" ? "No applications waiting" : "Nothing here"} body={tab === "review" ? "New ones appear here as Disha submits them." : "Try another tab or clear the filters."} />
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function Kpi({ icon: Icon, label, value, tone, hint }: { icon: typeof Clock4; label: string; value: number | string | undefined; tone?: "red"; hint?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3" title={hint}>
      <div className="flex items-center gap-1.5 text-xs text-slate-500">
        <Icon className="size-3.5" aria-hidden />
        {label}
      </div>
      {value === undefined ? <Skeleton className="mt-1.5 h-7 w-12" /> : <div className={cn("mt-1 text-2xl font-semibold tabular", tone === "red" ? "text-red-600" : "text-slate-900")}>{value}</div>}
    </div>
  );
}

function Select({ label, value, onChange, options, anyLabel }: { label: string; value: string; onChange: (v: string) => void; options: Record<string, string>; anyLabel?: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={cn(inputCls, "w-auto pr-7", value && "border-brand/40 bg-brand-50/50")}>
      <option value="">{anyLabel ?? `${label}: all`}</option>
      {Object.entries(options).map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  );
}
