"use client";

import { MessageSquareReply, PenLine, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, errorText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { ago, inr, LANGS, PRODUCTS, slaLeft } from "@/lib/format";
import { avatarColor, initials } from "@/lib/people";
import type { QueueRow } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { Empty, ErrorNote, Skeleton, StatusBadge, useToast, VerdictBadge } from "@/components/ui";

type Tab = "review" | "unassigned" | "awaiting" | "decided" | "mine";
type Kpis = { waiting: number; breaching: number; decided_today: number; agreement_rate: number | null; agreement_n: number; sla_hours: number };
const TABS: { value: Tab; label: string }[] = [
  { value: "review", label: "Needs review" },
  { value: "unassigned", label: "Unassigned" },
  { value: "awaiting", label: "Awaiting customer" },
  { value: "decided", label: "Decided" },
];

export function QueueView({ mine = false }: { mine?: boolean }) {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>(mine ? "mine" : "review");
  const [verdict, setVerdict] = useState("");
  const [product, setProduct] = useState("");
  const [lang, setLang] = useState("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(-1);
  const [now, setNow] = useState(() => Date.now());
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    sessionStorage.setItem("uw_from", mine ? "mine" : "queue");
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, [mine]);

  const params = new URLSearchParams({ tab: mine ? "mine" : tab });
  if (verdict) params.set("verdict", verdict);
  if (product) params.set("product", product);
  if (lang) params.set("lang", lang);
  const queue = useApi<{ rows: QueueRow[]; counts: Record<string, number> }>(`/v1/staff/queue?${params}`, { poll: 15000 });
  const kpis = useApi<Kpis>("/v1/staff/kpis", { poll: 30000 });

  const rows = useMemo(() => {
    const all = queue.data?.rows ?? [];
    const s = q.trim().toLowerCase();
    if (!s) return all;
    return all.filter((r) => r.id.toLowerCase().includes(s) || r.customer.toLowerCase().includes(s) || r.product.toLowerCase().includes(s));
  }, [queue.data, q]);

  useEffect(() => {
    sessionStorage.setItem("uw_queue_ids", JSON.stringify(rows.map((r) => r.id)));
  }, [rows]);

  const open = (id: string) => router.push(`/applications/${id}`);
  const pick = async (id: string) => {
    try {
      await api(`/v1/staff/applications/${id}/pick-up`, { method: "POST" });
      toast("The case is yours");
      open(id);
    } catch (e) {
      toast(errorText(e), "err");
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName) || e.metaKey || e.ctrlKey) return;
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "j") setSel((i) => Math.min(i + 1, rows.length - 1));
      if (e.key === "k") setSel((i) => Math.max(i - 1, 0));
      if (e.key === "Enter" && rows[sel]) open(rows[sel].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sel]);

  const k = kpis.data;
  const counts = queue.data?.counts ?? {};
  const slaH = k?.sla_hours ?? 24;

  return (
    <div className="wrap">
      <div className="head">
        <div>
          <h1 className="t">{mine ? "My cases" : "Work queue"}</h1>
          <p className="sub">{mine ? `Cases assigned to ${user?.name.split(" ")[0]}, past SLA first.` : "Cases from the last hour first, then past SLA, then the engine's most serious outcome."}</p>
        </div>
        <label className="search">
          <Search className="size-4" aria-hidden />
          <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, ID or plan" aria-label="Search the queue" />
          <kbd>/</kbd>
        </label>
      </div>

      <div className="statbar" aria-label="Today at a glance">
        <div className="st">
          <span className="l">Waiting for a decision</span>
          <span className="v">{k ? k.waiting : "–"}</span>
          <span className="d">{counts.unassigned ?? 0} unassigned</span>
        </div>
        <div className="st">
          <span className="l">Past {slaH}h SLA</span>
          <span className="v" style={{ color: k && k.breaching ? "var(--rF)" : undefined }}>
            {k ? k.breaching : "–"}
          </span>
          <span className="d">Shown first</span>
        </div>
        <div className="st">
          <span className="l">Decided today</span>
          <span className="v">{k ? k.decided_today : "–"}</span>
          <span className="d">Offers and info requests not counted</span>
        </div>
        <div className="st">
          <span className="l">Agreed with engine</span>
          <span className="v">{k?.agreement_rate != null ? `${Math.round(k.agreement_rate * 100)}%` : "–"}</span>
          <span className="d">{k ? `${k.agreement_n} approve or decline calls, 7 days` : ""}</span>
        </div>
      </div>

      <div className="qbar">
        {mine ? (
          <span className="mute sm">{rows.length} open, including cases waiting for the customer</span>
        ) : (
          <div className="seg" role="tablist" aria-label="Queue">
            {TABS.map((t) => (
              <button key={t.value} role="tab" aria-selected={tab === t.value} className={tab === t.value ? "on" : ""} onClick={() => (setTab(t.value), setSel(-1))}>
                {t.label}
                {counts[t.value] != null && <span className="ct">{counts[t.value]}</span>}
              </button>
            ))}
          </div>
        )}
        <div className="row" style={{ gap: 8 }}>
          <select className="fsel" value={verdict} onChange={(e) => setVerdict(e.target.value)} aria-label="Engine verdict">
            <option value="">Any verdict</option>
            <option value="decline">Decline</option>
            <option value="refer">Refer</option>
            <option value="approve">Approve</option>
          </select>
          <select className="fsel hide-s" value={product} onChange={(e) => setProduct(e.target.value)} aria-label="Plan">
            <option value="">Any plan</option>
            {Object.entries(PRODUCTS).map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </select>
          <select className="fsel hide-s" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language">
            <option value="">Any language</option>
            {Object.entries(LANGS).map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </select>
        </div>
      </div>

      {queue.error && <ErrorNote text={queue.error} onRetry={queue.reload} />}
      <div className="card overflow-x-auto px-2">
        {queue.loading && !queue.data ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <Empty title={q ? "Nothing matches that search" : tab === "awaiting" ? "Nobody is waiting on a customer" : "The queue is clear"} body={q ? "Try a name, an application ID or a plan." : "New applications arrive here as customers submit them in chat."} />
        ) : (
          <table className="tb stack">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Why it is here</th>
                <th className="num">Cover</th>
                <th>Status</th>
                <th>SLA</th>
                <th>Owner</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const s = slaLeft(r.sla_due, now);
                const left = r.sla_due ? (Date.parse(r.sla_due) - now) / 3.6e6 : null;
                const open_ = !["approved", "rejected"].includes(r.status);
                const pct = left == null ? 0 : Math.max(4, Math.min(100, ((slaH - left) / slaH) * 100));
                return (
                  <tr key={r.id} className={cn("click", i === sel && "cur")} onClick={() => open(r.id)}>
                    <td data-l="Customer">
                      <div className="who">
                        <span className="av sm" style={{ background: "var(--soft)", color: "var(--ink2)" }} aria-hidden>
                          {initials(r.customer)}
                        </span>
                        <span>
                          <a
                            href={`/applications/${r.id}`}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              open(r.id);
                            }}
                            className="text-[var(--ink)] no-underline"
                          >
                            <b>{r.customer}</b>
                          </a>
                          <small>
                            {LANGS[r.lang] ?? r.lang} · <span className="mono">{r.id}</span>
                          </small>
                        </span>
                      </div>
                    </td>
                    <td data-l="Why it is here">
                      <div className="flex flex-col items-start gap-1">
                        <span className="row" style={{ gap: 6 }}>
                          <VerdictBadge verdict={r.engine_verdict} />
                          {r.info_answered && r.status !== "awaiting_customer" && (
                            <span className="tag b">
                              <MessageSquareReply aria-hidden />
                              {r.offer_response === "accepted" ? "Accepted the offer" : r.offer_response === "declined" ? "Declined the offer" : "Customer replied"}
                            </span>
                          )}
                          {r.open_change_requests > 0 && (
                            <span className="tag a">
                              <PenLine aria-hidden />
                              Change requested
                            </span>
                          )}
                        </span>
                        <span className="why">{r.top_reason}</span>
                      </div>
                    </td>
                    <td data-l="Cover" className="num">
                      <b className="font-medium">{inr(r.sum_assured)}</b>
                      <div className="mute sm">
                        {r.product} · {inr(r.premium)}/yr
                      </div>
                    </td>
                    <td data-l="Status">
                      <StatusBadge status={r.status} returned={r.info_answered} />
                    </td>
                    <td data-l="SLA">
                      {open_ && r.status !== "awaiting_customer" && r.sla_due ? (
                        <div className="meter" title={`Due ${new Date(r.sla_due).toLocaleString("en-IN")}`}>
                          <div className="bar">
                            <i style={{ width: `${s.breached ? 100 : pct}%`, background: s.breached ? "var(--rF)" : s.soon ? "var(--aF)" : "var(--gS)" }} />
                          </div>
                          <small style={{ color: s.breached ? "var(--rF)" : "var(--ink2)" }}>{s.text}</small>
                        </div>
                      ) : (
                        <span className="mute sm">{r.submitted_at ? `Applied ${ago(r.submitted_at, now)}` : "-"}</span>
                      )}
                    </td>
                    <td data-l="Owner">
                      {r.assignee ? (
                        <span className="av sm" style={{ background: avatarColor(r.assignee.id) }} title={r.assignee.name} aria-label={`Owner ${r.assignee.name}`}>
                          {initials(r.assignee.name)}
                        </span>
                      ) : open_ ? (
                        <button
                          className="pill sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            pick(r.id);
                          }}
                        >
                          Pick up
                        </button>
                      ) : (
                        <span className="mute sm">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <p className="mute sm mt-3 hide-s">Keys: J and K move, Enter opens, / searches.</p>
    </div>
  );
}
