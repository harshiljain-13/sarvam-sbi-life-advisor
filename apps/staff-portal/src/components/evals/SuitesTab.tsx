"use client";

import { ChevronRight, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { pct, useEval, type Index, type SuiteRun } from "@/lib/evalData";
import { Badge, Card, ErrorNote, Skeleton, inputCls } from "@/components/ui";

const SUITE: Record<SuiteRun["suite"], { name: string; what: string }> = {
  kb: { name: "Knowledge-base questions", what: "One question per fresh chat. Passes when Disha states the gold numbers, cites the right document, doesn't punt on an answerable question, and replies in the asked language. Unanswerable or withdrawn-product questions pass when Disha says so." },
  language: { name: "Language pairs", what: "The same question in English and in Hindi, Hinglish, Marathi or Tamil. Passes when both replies carry the same gold facts, each in its own language." },
  extraction: { name: "Document extractor", what: "Synthetic PAN, masked Aadhaar, salary slips, Form 16 / ITR and bank statements (clean, degraded, tampered, wrong type). Passes when every field rule holds and the status is right; inventing a value is critical." },
  pdf: { name: "Proposal-form PDF", what: "Applications rendered to the proposal-form PDF. Passes when every answer is on the page next to its label, the confirmed version is used, numbers are in Indian format and Indic scripts render." },
  underwriting: { name: "Underwriting rules", what: "Written cases through the live rule set. Passes when the verdict matches the written guideline; an approval the guideline would refer or decline is unsafe." },
};
const ORDER: SuiteRun["suite"][] = ["kb", "language", "extraction", "pdf", "underwriting"];

type Item = { id: string; passed: boolean; fails: string[] } & Record<string, unknown>;

export function SuitesTab({ index, pick, onPick }: { index: Index; pick: string | null; onPick: (k: string) => void }) {
  const key = (s: SuiteRun) => `${s.suite}:${s.run}`;
  // "Latest" is the newest run over the whole set (smaller runs are language or re-check subsets).
  const latest = (suite: string) => {
    const rs = index.suites.filter((s) => s.suite === suite);
    const full = Math.max(...rs.map((s) => s.n));
    return [...rs].reverse().find((s) => s.n === full);
  };
  const cur = index.suites.find((s) => key(s) === pick) ?? latest("kb") ?? index.suites[0];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {ORDER.map((s) => {
          const l = latest(s);
          if (!l) return null;
          const runs = index.suites.filter((x) => x.suite === s).length;
          return (
            <button key={s} onClick={() => onPick(key(l))} aria-pressed={cur.suite === s} className={cn("card p-4 text-left transition-colors", cur.suite === s ? "border-[var(--ink)]! bg-[var(--soft2)]!" : "hover:bg-[var(--soft2)]!")}>
              <div className="text-[14px] font-medium">{SUITE[s].name}</div>
              <div className="tabular text-[24px] font-semibold">{l.passed} / {l.n}</div>
              <div className="text-[13px] text-[var(--mute)]">{pct(l.n ? l.passed / l.n : null)} · latest full run, {runs} runs in all</div>
            </button>
          );
        })}
      </div>
      <Card
        title={SUITE[cur.suite].name}
        actions={
          <select value={key(cur)} onChange={(e) => onPick(e.target.value)} className={cn(inputCls, "h-8 w-auto text-[13.5px]")} aria-label="Choose a suite run">
            {index.suites.filter((s) => s.suite === cur.suite).map((s) => (
              <option key={key(s)} value={key(s)}>{s.run} · {s.passed}/{s.n}</option>
            ))}
          </select>
        }
      >
        <p className="text-[14px] text-[var(--ink2)]">{SUITE[cur.suite].what}</p>
        {cur.summary && <p className="mt-2 text-[14px] font-medium">{cur.summary}</p>}
        {cur.suite === "extraction" && index.field_coverage.length > 0 && (
          <p className="mt-2 text-[13.5px] text-[var(--ink2)]">
            Field coverage of the application form:{" "}
            {index.field_coverage.map((f) => `${f.run.replace(".jsonl", "")} ${pct(f.field_coverage, 1)} (${f.correct}/${f.fillable}, ${f.invented} invented)`).join("; ")}
          </p>
        )}
        {cur.path && <p className="mono mt-2 text-[var(--mute)]">{cur.path}</p>}
      </Card>
      <SuiteItems s={cur} />
    </div>
  );
}

function SuiteItems({ s }: { s: SuiteRun }) {
  const { data, error, retry } = useEval<Item[]>(`suite/${s.suite}/${s.run}.json`);
  const [q, setQ] = useState("");
  const [fails, setFails] = useState(false);
  const shown = useMemo(
    () => (data ?? []).filter((r) => (!fails || !r.passed) && (!q || JSON.stringify(r).toLowerCase().includes(q.toLowerCase()))),
    [data, q, fails],
  );
  return (
    <Card
      title="Items"
      pad={false}
      actions={
        <div className="flex items-center gap-2">
          <label className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[var(--mute)]" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className={cn(inputCls, "h-8 w-48 pl-9 text-[13.5px]")} aria-label="Search items" />
          </label>
          <div className="seg" role="group" aria-label="Show">
            <button className={!fails ? "on" : ""} aria-pressed={!fails} onClick={() => setFails(false)}>All {data?.length ?? ""}</button>
            <button className={fails ? "on" : ""} aria-pressed={fails} onClick={() => setFails(true)}>Failures {data ? data.filter((r) => !r.passed).length : ""}</button>
          </div>
        </div>
      }
    >
      {error && <div className="p-4"><ErrorNote text={error} onRetry={retry} /></div>}
      {!data && !error && <Skeleton className="m-4 h-48" />}
      {data && (
        <ul className="divide-y divide-[var(--line)]">
          {shown.map((r) => (
            <li key={r.id} className="px-5 py-2">
              <details className="group">
                <summary className="flex min-h-8 cursor-pointer list-none items-center gap-3 text-[14px]">
                  <ChevronRight className="size-4 text-[var(--mute)] transition group-open:rotate-90" aria-hidden />
                  <span className="mono w-20">{r.id}</span>
                  <Badge tone={r.passed ? "green" : "red"}>{r.passed ? "Pass" : "Fail"}</Badge>
                  <span className="truncate text-[13px] text-[var(--ink2)]">{summary(s.suite, r)}</span>
                  <span className="ml-auto flex flex-wrap justify-end gap-1">
                    {r.fails.slice(0, 3).map((f) => <Badge key={f} tone="amber">{f}</Badge>)}
                  </span>
                </summary>
                <ItemDetail r={r} />
              </details>
            </li>
          ))}
          {!shown.length && <li className="p-5 text-[14px] text-[var(--mute)]">Nothing matches.</li>}
        </ul>
      )}
    </Card>
  );
}

function summary(suite: SuiteRun["suite"], r: Item): string {
  if (suite === "kb") return [r.type, r.lang, typeof r.reply === "string" ? r.reply.slice(0, 110) : ""].filter(Boolean).join(" · ");
  if (suite === "language") return `${r.lang} · gold ${r.gold_id}`;
  if (suite === "extraction") return [((r.output as Record<string, unknown>)?.document_type as string) ?? "", (r.output as Record<string, unknown>)?.status as string].filter(Boolean).join(" · ");
  if (suite === "pdf") return String(r.description ?? "");
  if (suite === "underwriting") return `${r.description ?? ""} · expected ${r.expected}, got ${r.got}`;
  return "";
}

function ItemDetail({ r }: { r: Item }) {
  const skip = new Set(["id", "passed", "fails"]);
  return (
    <dl className="mt-2 ml-7 grid gap-1.5 text-[13px]">
      {Object.entries(r).filter(([k, v]) => !skip.has(k) && v != null && !(Array.isArray(v) && !v.length)).map(([k, v]) => (
        <div key={k} className="grid grid-cols-[160px_1fr] gap-3">
          <dt className="text-[var(--mute)]">{k.replace(/_/g, " ")}</dt>
          <dd className="m-0 whitespace-pre-wrap break-words">{typeof v === "string" ? v : <code className="mono">{JSON.stringify(v, null, 1)}</code>}</dd>
        </div>
      ))}
    </dl>
  );
}
