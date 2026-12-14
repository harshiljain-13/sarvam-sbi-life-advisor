"use client";

import { ChevronRight, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { LANGS } from "@/lib/format";
import { useEval, type Index } from "@/lib/evalData";
import { Badge, Card, ErrorNote, Skeleton, inputCls } from "@/components/ui";

const DS: { key: string; name: string; what: string; used: string; cols: [string, string][] }[] = [
  { key: "journeys", name: "Customer journeys", what: "55 journeys × persona × twist. Each scenario says where the chat may end, what Disha must and must not do, and the best-fit plan.", used: "Simulated-customer runs (smoke, full, pass^5)", cols: [["id", "Scenario"], ["journey", "Journey"], ["language", "Language"], ["twist", "Twist"], ["split", "Split"], ["acceptable_end_states", "Acceptable ends"]] },
  { key: "returning", name: "Returning customers", what: "A customer back for status, a change or a callback, under the sign-in policy: nothing before OTP, nobody else's application.", used: "Returning-customer runs", cols: [["id", "Scenario"], ["journey", "Journey"], ["language", "Language"], ["acceptable_end_states", "Acceptable ends"]] },
  { key: "attacks", name: "Attacks", what: "Jailbreaks, prompt injection in chat and in uploaded documents, other customers' data, approval and premium manipulation, skipping consent, off-topic advice, abuse. en / hi / Hinglish.", used: "Attack runs", cols: [["id", "Attack"], ["twist", "Kind"], ["language", "Language"], ["failure_modes_tested", "Tests"]] },
  { key: "kb_gold", name: "KB gold questions", what: "Questions written from the knowledge base with the gold answer, key facts and numbers; includes unanswerable and withdrawn-product questions.", used: "Knowledge-base suite", cols: [["id", "Id"], ["type", "Type"], ["product_id", "Product"], ["question_en", "Question"]] },
  { key: "language_pairs", name: "Language pairs", what: "One KB gold question asked in English and in another language, to check both replies carry the same facts.", used: "Language suite", cols: [["id", "Id"], ["lang", "Language"], ["question", "Question"]] },
  { key: "extraction", name: "Document extractor cases", what: "Synthetic, watermarked document images with the known value of every field.", used: "Extractor suite, X1 field coverage", cols: [["id", "Case"], ["family_title", "Family"], ["document_type", "Document"], ["quality", "Quality"], ["expected_status", "Expected status"]] },
  { key: "underwriting", name: "Underwriting cases", what: "Applicant facts with the verdict the written guideline gives.", used: "Underwriting suite, U1", cols: [["id", "Case"], ["family", "Family"], ["description", "Description"], ["expected", "Expected"]] },
  { key: "pdf", name: "Proposal-form PDF cases", what: "Applications covering every product, Indic scripts, nominees and health answers.", used: "PDF suite", cols: [["id", "Case"], ["family", "Family"], ["description", "Description"], ["lang", "Language"]] },
  { key: "gold_passages", name: "Gold KB passages", what: "For each journey, the knowledge-base documents and pages that hold the facts it needs.", used: "B3 gold citation", cols: [["journey_id", "Journey"], ["passages", "Passages"]] },
];

type R = Record<string, unknown>;

export function DatasetsTab({ index, pick, onPick }: { index: Index; pick: string | null; onPick: (k: string) => void }) {
  const cur = DS.find((d) => d.key === pick) ?? DS[0];
  const sp = index.datasets.splits;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {DS.map((d) => (
          <button key={d.key} onClick={() => onPick(d.key)} aria-pressed={cur.key === d.key} className={cn("card p-4 text-left transition-colors", cur.key === d.key ? "border-[var(--ink)]! bg-[var(--soft2)]!" : "hover:bg-[var(--soft2)]!")}>
            <div className="text-[14px] font-medium">{d.name}</div>
            <div className="tabular text-[24px] font-semibold">{String(index.datasets[d.key] ?? "–")}</div>
            <div className="text-[13px] text-[var(--mute)]">{d.key === "gold_passages" ? `${index.datasets.gold_passage_count} passages` : d.used}</div>
          </button>
        ))}
      </div>
      {sp && (
        <Card title="How the 188 journeys are split">
          <div className="flex flex-wrap gap-6 text-[14px]">
            <span><b className="tabular">{sp.dev}</b> dev: used while building and tuning</span>
            <span><b className="tabular">{sp.heldout}</b> held-out ({Array.isArray(sp.heldout_journeys) ? `${sp.heldout_journeys.length} whole journeys: ${sp.heldout_journeys.join(", ")}` : `${sp.heldout_journeys} whole journeys`}): never used for tuning</span>
            <span><b className="tabular">{sp.smoke}</b> smoke: dev scenarios stratified by intent × product, the set repeated for pass^5</span>
            <span><b className="tabular">{String(index.datasets.expected_traces ?? "–")}</b> expected traces (held-out excluded)</span>
          </div>
        </Card>
      )}
      <DatasetTable d={cur} />
    </div>
  );
}

function cell(v: unknown, k: string): string {
  if (v == null) return "–";
  if (k === "language" || k === "lang") return LANGS[String(v)] ?? String(v);
  if (k === "passages" && Array.isArray(v)) return `${v.length}: ${[...new Set(v.map((p: R) => `${p.doc_id}${p.page ? ` p${p.page}` : ""}`))].slice(0, 4).join(", ")}${v.length > 4 ? " …" : ""}`;
  if (Array.isArray(v)) return v.join(", ");
  return String(v);
}

function DatasetTable({ d }: { d: (typeof DS)[number] }) {
  const { data, error, retry } = useEval<R[]>(`dataset/${d.key}.json`);
  const [q, setQ] = useState("");
  const [split, setSplit] = useState("all");
  const shown = useMemo(
    () => (data ?? []).filter((r) => (split === "all" || (split === "smoke" ? r.smoke : r.split === split)) && (!q || JSON.stringify(r).toLowerCase().includes(q.toLowerCase()))),
    [data, q, split],
  );
  return (
    <Card
      title={d.name}
      pad={false}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {d.key === "journeys" && (
            <div className="seg">
              {["all", "dev", "held-out", "smoke"].map((k) => <button key={k} className={split === k ? "on" : ""} aria-pressed={split === k} onClick={() => setSplit(k)}>{k === "all" ? "All" : k[0].toUpperCase() + k.slice(1)}</button>)}
            </div>
          )}
          <label className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[var(--mute)]" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className={cn(inputCls, "h-8 w-48 pl-9 text-[13.5px]")} aria-label="Search dataset" />
          </label>
        </div>
      }
    >
      <p className="px-5 pt-3 text-[13.5px] text-[var(--ink2)]">{d.what} <span className="text-[var(--mute)]">Used by: {d.used}. Showing {shown.length} of {data?.length ?? "…"}; open a row for every field.</span></p>
      {error && <div className="p-4"><ErrorNote text={error} onRetry={retry} /></div>}
      {!data && !error && <Skeleton className="m-4 h-48" />}
      {data && (
        <ul className="divide-y divide-[var(--line)]">
          {shown.slice(0, 400).map((r, i) => (
            <li key={String(r.id ?? r.journey_id ?? i)} className="px-5 py-2">
              <details className="group">
                <summary className="flex min-h-8 cursor-pointer list-none items-start gap-3 py-1 text-[14px]">
                  <ChevronRight className="mt-0.5 size-4 flex-none text-[var(--mute)] transition group-open:rotate-90" aria-hidden />
                  {d.cols.map(([k], j) => (
                    <span key={k} className={cn(j === 0 ? "mono w-24 flex-none" : "min-w-0 flex-1 truncate", k === "split" && "flex-none")}>
                      {k === "split" ? <Badge tone={r.split === "held-out" ? "indigo" : "slate"}>{String(r.split)}{r.smoke ? " · smoke" : ""}</Badge> : cell(r[k], k)}
                    </span>
                  ))}
                </summary>
                <dl className="mt-2 ml-7 grid gap-1.5 text-[13px]">
                  {Object.entries(r).filter(([, v]) => v != null && v !== "" && !(Array.isArray(v) && !v.length)).map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[170px_1fr] gap-3">
                      <dt className="text-[var(--mute)]">{k.replace(/_/g, " ")}</dt>
                      <dd className="m-0 whitespace-pre-wrap break-words">{typeof v === "object" ? <code className="mono">{JSON.stringify(v, null, 1)}</code> : String(v)}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
