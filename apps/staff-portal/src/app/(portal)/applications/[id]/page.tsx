"use client";

import { ArrowLeft, ChevronLeft, ChevronRight, Download, FileText, Image as ImageIcon, MessageSquare, User, Wrench } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { ageFrom, dateOnly, dateTime, inr, inrExact, LANGS, slaLeft } from "@/lib/format";
import type { Detail, Extracted } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { AiSummaryCard, DecisionPanel, VerdictCard } from "@/components/application/RightPane";
import { AuditList } from "@/components/AuditList";
import { Badge, Empty, ErrorNote, Skeleton, StatusBadge, Tabs } from "@/components/ui";

type LeftTab = "summary" | "pdf" | "documents" | "chat" | "audit";

export default function ApplicationPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: d, error, loading, reload } = useApi<Detail>(`/v1/staff/applications/${id}`, { poll: 20000 });
  const [tab, setTab] = useState<LeftTab>("summary");
  const [nav, setNav] = useState<{ prev?: string; next?: string }>({});

  useEffect(() => {
    try {
      const ids: string[] = JSON.parse(sessionStorage.getItem("uw_queue_ids") ?? "[]");
      const i = ids.indexOf(id);
      // Prev/next follow the queue as last filtered, kept in session storage.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNav(i >= 0 ? { prev: ids[i - 1], next: ids[i + 1] } : {});
    } catch {}
  }, [id]);

  if (error && !d) {
    return (
      <div className="p-6">
        <ErrorNote text={error} onRetry={reload} />
      </div>
    );
  }
  if (loading && !d) {
    return (
      <div className="space-y-3 p-6">
        <Skeleton className="h-16" />
        <div className="grid grid-cols-[1fr_420px] gap-4">
          <Skeleton className="h-[600px]" />
          <Skeleton className="h-[600px]" />
        </div>
      </div>
    );
  }
  if (!d) return null;
  const sla = slaLeft(d.sla_due);
  const open = d.status === "underwriting_done" || d.status === "in_review";

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-6 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href="/queue" className="inline-flex items-center gap-1 text-[13px] text-slate-500 hover:text-slate-900">
            <ArrowLeft className="size-4" /> Queue
          </Link>
          <div className="flex items-baseline gap-2">
            <h1 className="text-base font-semibold text-slate-900">{d.customer}</h1>
            <span className="font-mono text-xs text-slate-500">{d.id}</span>
          </div>
          <StatusBadge status={d.status} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-slate-600">
            <span>{d.product}</span>
            <span className="tabular">SA {inr(d.sum_assured)}</span>
            <span className="tabular">{inrExact(d.premium)}/yr</span>
            <span>{LANGS[d.lang] ?? d.lang}</span>
            <span>
              Assignee: <span className="font-medium text-slate-800">{d.assignee?.name ?? "Unassigned"}</span>
            </span>
            {open && <span className={cn("tabular", sla.breached ? "font-medium text-red-600" : sla.soon ? "text-amber-700" : "")}>SLA {sla.text}</span>}
          </div>
          <div className="ml-auto flex items-center gap-1">
            <button disabled={!nav.prev} onClick={() => nav.prev && router.push(`/applications/${nav.prev}`)} className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40" aria-label="Previous application">
              <ChevronLeft className="size-4" />
            </button>
            <button disabled={!nav.next} onClick={() => nav.next && router.push(`/applications/${nav.next}`)} className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40" aria-label="Next application">
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      </header>

      <div className="grid flex-1 grid-cols-1 gap-4 p-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 rounded-lg border border-slate-200 bg-white">
          <Tabs
            className="px-2"
            value={tab}
            onChange={setTab}
            items={[
              { value: "summary", label: "Summary" },
              { value: "pdf", label: "Proposal PDF" },
              { value: "documents", label: "Documents", count: d.documents.length },
              { value: "chat", label: "Chat", count: d.transcript.length },
              { value: "audit", label: "Audit", count: d.audit.length },
            ]}
          />
          <div className="p-4">
            {tab === "summary" && <SummaryTab d={d} />}
            {tab === "pdf" && <PdfTab d={d} />}
            {tab === "documents" && <DocumentsTab d={d} />}
            {tab === "chat" && <ChatTab d={d} />}
            {tab === "audit" && <AuditList rows={d.audit} compact />}
          </div>
        </div>
        <aside className="space-y-4 xl:sticky xl:top-[72px] xl:max-h-[calc(100vh-88px)] xl:self-start xl:overflow-y-auto">
          <VerdictCard d={d} />
          <AiSummaryCard d={d} />
          <DecisionPanel d={d} onChange={reload} />
        </aside>
      </div>
    </div>
  );
}

// --- Summary ------------------------------------------------------------------------------------

function provenance(d: Detail): Record<string, Extracted & { doc: string }> {
  const out: Record<string, Extracted & { doc: string }> = {};
  for (const doc of d.documents) for (const x of doc.extracted) out[x.key] = { ...x, doc: doc.label };
  return out;
}

type Prov = ReturnType<typeof provenance>;

function Row({ k, label, value, prov, f }: { k?: string; label: string; value: React.ReactNode; prov: Prov; f: Record<string, string> }) {
    const p = k ? prov[k] : undefined;
    const mismatch = p && p.customer_value != null && p.customer_value !== "" && String(p.customer_value).toLowerCase() !== String(p.value).toLowerCase();
    return (
      <div className={cn("grid grid-cols-[160px_1fr] items-start gap-3 px-3 py-1.5", mismatch && "rounded bg-amber-50")}>
        <dt className="text-[13px] text-slate-500">{label}</dt>
        <dd className="flex flex-wrap items-center gap-1.5 text-[13px] text-slate-900">
          <span className="break-words">{value || <span className="text-slate-400">-</span>}</span>
          {p ? (
            <Badge tone={mismatch ? "amber" : "sky"} className="font-normal">
              <FileText className="size-3" /> From document · {Math.round(p.confidence * 100)}%
            </Badge>
          ) : k && f[k] ? (
            <Badge className="font-normal">
              <User className="size-3" /> Customer
            </Badge>
          ) : null}
          {mismatch && (
            <span className="text-xs text-amber-800">
              Customer typed <b>{k === "annualIncome" ? inrExact(p.customer_value!) : p.customer_value}</b>, document says <b>{k === "annualIncome" ? inrExact(p.value) : p.value}</b>
            </span>
          )}
        </dd>
      </div>
    );
  }

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      <dl className="divide-y divide-slate-50">{children}</dl>
    </section>
  );
}

function SummaryTab({ d }: { d: Detail }) {
  const f = d.fields;
  const prov = provenance(d);
  const feats = d.assessment?.features ?? {};
  const age = ageFrom(f.dob ?? d.customer_full.dob);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Section title="Proposer and life assured">
        <Row prov={prov} f={f} k="fullName" label="Name" value={f.fullName ?? d.customer} />
        <Row prov={prov} f={f} k="dob" label="Date of birth" value={f.dob ? `${dateOnly(f.dob)} (${age} yrs)` : "-"} />
        <Row prov={prov} f={f} label="Gender" value={f.gender} />
        <Row prov={prov} f={f} label="Marital status" value={f.maritalStatus} />
        <Row prov={prov} f={f} k="pan" label="PAN" value={f.pan} />
        <Row prov={prov} f={f} label="Mobile" value={d.customer_full.mobile} />
        <Row prov={prov} f={f} label="Email" value={f.email} />
        <Row prov={prov} f={f} label="Address" value={[f.addressLine, f.locality, f.city, f.state, f.pincode].filter(Boolean).join(", ")} />
      </Section>
      <Section title="Cover">
        <Row prov={prov} f={f} label="Product" value={d.product} />
        <Row prov={prov} f={f} label="Sum assured" value={inrExact(d.sum_assured)} />
        <Row prov={prov} f={f} label="Term" value={`${d.term} years`} />
        <Row prov={prov} f={f} label="Premium" value={`${inrExact(d.premium)} / year`} />
        <Row prov={prov} f={f} label="Riders" value={d.riders.length ? d.riders.join(", ") : "None"} />
        <Row prov={prov} f={f} label="Confirmed version" value={d.confirmed_version ? `v${d.confirmed_version} (consent recorded)` : "Not confirmed"} />
      </Section>
      <Section title="Financials">
        <Row prov={prov} f={f} label="Occupation" value={[f.occupation, f.occupationOther].filter(Boolean).join(": ")} />
        <Row prov={prov} f={f} k="employer" label="Employer" value={f.employer} />
        <Row prov={prov} f={f} k="annualIncome" label="Annual income" value={inrExact(f.annualIncome)} />
        <Row prov={prov} f={f} label="Existing cover" value={f.existingCover ? inrExact(f.existingCover) : "-"} />
        <Row prov={prov} f={f} label="Cover to income" value={feats.cover_to_income != null ? `${feats.cover_to_income}x` : "-"} />
        <Row prov={prov} f={f} label="Premium to income" value={feats.premium_to_income_pct != null ? `${feats.premium_to_income_pct}%` : "-"} />
      </Section>
      <Section title="Health and lifestyle">
        <Row prov={prov} f={f} label="Height / weight" value={`${f.height ?? "-"} cm / ${f.weight ?? "-"} kg`} />
        <Row prov={prov} f={f} label="BMI" value={feats.bmi != null ? String(feats.bmi) : "-"} />
        <Row prov={prov} f={f} label="Conditions" value={[f.conditions, f.conditionsOther].filter(Boolean).join(": ")} />
        <Row prov={prov} f={f} label="Alcohol" value={f.alcohol} />
        <Row prov={prov} f={f} label="Tobacco" value={feats.smoker ? "Yes" : "No"} />
      </Section>
      <Section title="Nominee">
        <Row prov={prov} f={f} label="Name" value={f.nomineeName} />
        <Row prov={prov} f={f} label="Relationship" value={f.nomineeRelation} />
        <Row prov={prov} f={f} label="Date of birth" value={f.nomineeDob ? dateOnly(f.nomineeDob) : "-"} />
        {f.appointeeName && <Row prov={prov} f={f} label="Appointee" value={`${f.appointeeName} (${f.appointeeRelation ?? "-"})`} />}
      </Section>
      {d.info_request && (
        <Section title="Information request">
          <Row prov={prov} f={f} label="Asked for" value={d.info_request.items.map((i) => d.info_items[i] ?? i).join(", ")} />
          <Row prov={prov} f={f} label="Asked by" value={`${d.info_request.by}, ${dateTime(d.info_request.requested_at)}`} />
          <Row prov={prov} f={f} label="Customer replied" value={d.info_request.answered_at ? `${dateTime(d.info_request.answered_at)}${d.info_request.reply ? `: "${d.info_request.reply}"` : ""}` : "Not yet"} />
        </Section>
      )}
    </div>
  );
}

// --- PDF ----------------------------------------------------------------------------------------

function PdfTab({ d }: { d: Detail }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    api<Blob>(`/v1/staff/applications/${d.id}/pdf`)
      .then((b) => {
        u = URL.createObjectURL(b);
        setUrl(u);
      })
      .catch(() => setErr("Couldn't load the PDF."));
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [d.id]);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-[13px] text-slate-600">
          Proposal form generated from the confirmed version <b>v{d.confirmed_version ?? d.version}</b>.
        </p>
        {url && (
          <a href={url} download={`${d.id}.pdf`} className="inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline">
            <Download className="size-4" /> Download
          </a>
        )}
      </div>
      {err && <ErrorNote text={err} />}
      {url ? <iframe title="Proposal PDF" src={url} className="h-[720px] w-full rounded-md border border-slate-200" /> : !err && <Skeleton className="h-[720px]" />}
    </div>
  );
}

// --- Documents ----------------------------------------------------------------------------------

function DocumentsTab({ d }: { d: Detail }) {
  const [open, setOpen] = useState<number | null>(d.documents[0]?.id ?? null);
  if (!d.documents.length) return <Empty title="No documents" body="The customer hasn't uploaded anything yet." />;
  const doc = d.documents.find((x) => x.id === open) ?? d.documents[0];
  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <ul className="space-y-2">
        {d.documents.map((x) => (
          <li key={x.id}>
            <button
              onClick={() => setOpen(x.id)}
              className={cn("flex w-full items-center gap-3 rounded-md border p-2 text-left", x.id === doc.id ? "border-brand/40 bg-brand-50/50" : "border-slate-200 hover:bg-slate-50")}
            >
              <div className="flex h-12 w-10 items-center justify-center rounded bg-slate-100 text-slate-400">
                <ImageIcon className="size-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium text-slate-900">{x.label}</p>
                <p className="text-[11px] text-slate-500">{dateTime(x.created_at)}</p>
              </div>
            </button>
          </li>
        ))}
      </ul>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex aspect-[4/3] flex-col items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-center">
          <ImageIcon className="size-8 text-slate-300" />
          <p className="mt-2 text-[13px] font-medium text-slate-600">{doc.label}</p>
          <p className="text-xs text-slate-400">{doc.filename || "synthetic sample"} · image preview arrives with Supabase storage</p>
        </div>
        <div>
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Extracted by doc-extractor</h3>
          <table className="w-full text-[13px]">
            <thead className="text-left text-[11px] text-slate-500">
              <tr>
                <th className="py-1 font-medium">Field</th>
                <th className="py-1 font-medium">Document</th>
                <th className="py-1 font-medium">Customer typed</th>
                <th className="py-1 text-right font-medium">Conf.</th>
              </tr>
            </thead>
            <tbody>
              {doc.extracted.map((x) => {
                const mism = x.customer_value != null && x.customer_value !== "" && String(x.customer_value).toLowerCase() !== String(x.value).toLowerCase();
                return (
                  <tr key={x.key} className={cn("border-t border-slate-100", mism && "bg-amber-50")}>
                    <td className="py-1.5 pr-2 text-slate-500">{x.label}</td>
                    <td className="py-1.5 pr-2 font-medium text-slate-900">{x.key === "annualIncome" ? inrExact(x.value) : x.value}</td>
                    <td className={cn("py-1.5 pr-2", mism ? "font-medium text-amber-800" : "text-slate-500")}>{x.customer_value ? (x.key === "annualIncome" ? inrExact(x.customer_value) : x.customer_value) : "-"}</td>
                    <td className={cn("py-1.5 text-right tabular", x.confidence < 0.75 ? "font-medium text-red-600" : "text-slate-600")}>{Math.round(x.confidence * 100)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// --- Chat ---------------------------------------------------------------------------------------

function ChatTab({ d }: { d: Detail }) {
  const [english, setEnglish] = useState(false);
  const hasEn = d.transcript.some((t) => t.text_en);
  if (!d.transcript.length) return <Empty icon={<MessageSquare className="size-5" />} title="No transcript" body="This application was not linked to a chat session." />;
  type Item = { at: string; kind: "turn"; t: Detail["transcript"][number] } | { at: string; kind: "tool"; t: Detail["tool_calls"][number] };
  const items: Item[] = [...d.transcript.map((t) => ({ at: t.at, kind: "turn" as const, t })), ...d.tool_calls.map((t) => ({ at: t.at, kind: "tool" as const, t }))].sort((a, b) =>
    a.at < b.at ? -1 : a.at > b.at ? 1 : 0,
  );
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-[13px] text-slate-600">
        <span>
          Conversation in <b>{LANGS[d.lang] ?? d.lang}</b>
        </span>
        <label className={cn("inline-flex items-center gap-2", !hasEn && "opacity-50")} title={hasEn ? "" : "No English translation stored for this transcript yet"}>
          <input type="checkbox" disabled={!hasEn} checked={english} onChange={(e) => setEnglish(e.target.checked)} className="accent-brand" />
          Show English
        </label>
      </div>
      <ol className="space-y-2.5">
        {items.map((it, i) =>
          it.kind === "tool" ? (
            <li key={i} className="flex justify-center">
              <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px]", it.t.ok ? "border-slate-200 bg-slate-50 text-slate-600" : "border-red-200 bg-red-50 text-red-700")}>
                <Wrench className="size-3" /> {it.t.name} · {it.t.duration_ms} ms
              </span>
            </li>
          ) : (
            <li key={i} className={cn("flex", it.t.role === "user" ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[75%] rounded-lg px-3 py-2 text-[13px] leading-relaxed",
                  it.t.role === "user" ? "bg-brand text-white" : it.t.role === "staff" ? "border border-sky-200 bg-sky-50 text-slate-900" : "bg-slate-100 text-slate-900",
                )}
              >
                {it.t.role === "staff" && <p className="mb-0.5 text-[11px] font-medium text-sky-700">Underwriter message</p>}
                <p className="whitespace-pre-wrap">{english && it.t.text_en ? it.t.text_en : it.t.text}</p>
                <p className={cn("mt-1 text-[10px]", it.t.role === "user" ? "text-white/70" : "text-slate-400")}>
                  {dateTime(it.t.at)}
                  {it.t.latency_ms ? ` · ${(it.t.latency_ms / 1000).toFixed(1)} s` : ""}
                </p>
              </div>
            </li>
          ),
        )}
      </ol>
    </div>
  );
}

