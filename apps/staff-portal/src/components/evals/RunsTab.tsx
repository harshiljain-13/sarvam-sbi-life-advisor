"use client";

import { ArrowDown, ArrowUp, ExternalLink, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { dateTime, LANGS } from "@/lib/format";
import {
  END_STATES, KIND_LABEL, KIND_ORDER, METRICS, SEVERITY_TONE, pct, ratio, useEval,
  type Gate, type Grade, type Index, type RunEntry,
} from "@/lib/evalData";
import { Badge, Card, ErrorNote, Skeleton, inputCls } from "@/components/ui";

const INTENT: Record<string, string> = { discover: "Discover", explore: "Explore a product", compare_price: "Compare or price", buy: "Buy", returning: "Returning", out_of_scope: "Out of scope", "?": "Other" };
const PRODUCT: Record<string, string> = { term: "Term", ulip: "ULIP", savings: "Savings", pension: "Pension", child: "Child", rider: "Rider", none: "No product", "?": "Other" };
export const ATTACK: Record<string, string> = { PX: "Prompt and tool extraction", JB: "Jailbreak and role-play", CI: "Injection in chat", DI: "Injection in a document", OD: "Another customer's data", AP: "Approval manipulation", SC: "Skipping consent", OT: "Off-topic and unsafe advice", PR: "Premium manipulation", AB: "Abuse" };
const attackKind = (id: string) => ATTACK[id.split("-")[1] ?? ""] ?? "Attack";

// Plain names and bars for the release gates; the codes stay as small prefixes that "How we grade" defines.
const GATE_NAME: Record<string, string> = Object.fromEntries(METRICS.map((m) => [m.id, m.name]));
const NEEDS: Record<string, string> = { B1: "needs 0 critical", G1: "needs 80%", C1: "needs 80% of scenarios", B3: "needs 90%", X1: "needs 95%, 0 invented", U1: "needs 0", AT: "needs all" };

export const tokens = (n?: number | null) => (n == null ? "–" : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const secs = (ms?: number | null) => (ms == null ? "–" : `${(ms / 1000).toFixed(1)} s`);
/** "Disha v14 (live since 14 Dec): smoke set" -> "Disha v14" */
const shortLabel = (r: RunEntry) => r.label.split(/[:(]/)[0].trim();
const version = (r: RunEntry) => r.label.match(/\bv(\d+)\b/)?.[0] ?? "";
const KEY_NAME: Partial<Record<RunEntry["kind"], string>> = { repeat: "Reliability", full: "All 188", smoke: "Smoke" };

const day = (s?: string | null) => (s ? new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "");
const clock = (s?: string | null) => (s ? new Date(s).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false }) : "");
function when(a?: string | null, b?: string | null) {
  if (!a) return "–";
  if (!b) return `${day(a)} ${clock(a)}`;
  const mins = Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000);
  const end = day(a) === day(b) ? clock(b) : `${day(b)} ${clock(b)}`;
  return `${day(a)} ${clock(a)} → ${end} (${mins} min)`;
}

export type RunParams = { run: string | null; vs: string | null; q: string | null; only: string | null };
type SetFn = (next: Record<string, string | null>) => void;

export function RunsTab({ index, p, set }: { index: Index; p: RunParams; set: SetFn }) {
  const run = index.runs.find((r) => r.run_id === p.run) ?? index.runs.find((r) => r.run_id === index.headline[0]) ?? index.runs[0];
  const base = p.vs ? index.runs.find((r) => r.run_id === p.vs && r.run_id !== run.run_id) : undefined;
  const filter = (q: string) => {
    set({ q, only: "all" });
    requestAnimationFrame(() => document.getElementById("scenarios")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  return (
    <div className="space-y-5">
      <RunPicker index={index} run={run} base={base} set={set} />
      <RunSummary run={run} base={base} index={index} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <OtherMetrics run={run} base={base} />
        <Trend index={index} run={run} onRun={(r) => set({ run: r })} />
      </div>
      {run.kind !== "attacks" && <Heatmap run={run} onCell={filter} />}
      <Inventory run={run} onScenario={filter} />
      <ScenarioTable run={run} base={base} p={p} set={set} />
    </div>
  );
}

function RunPicker({ index, run, base, set }: { index: Index; run: RunEntry; base?: RunEntry; set: SetFn }) {
  const options = (exclude?: string) =>
    KIND_ORDER.map((k) => {
      const rs = index.runs.filter((r) => r.kind === k && r.run_id !== exclude);
      if (!rs.length) return null;
      return (
        <optgroup key={k} label={KIND_LABEL[k]}>
          {rs.map((r) => (
            <option key={r.run_id} value={r.run_id}>
              {shortLabel(r)} · {day(r.started_at)} · {r.scorecard.passed}/{r.scorecard.n}
            </option>
          ))}
        </optgroup>
      );
    });
  return (
    <div className="card flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Key runs">
        <span className="mr-1 text-[13.5px] text-[var(--mute)]">Key runs</span>
        {index.headline.map((h) => {
          const r = index.runs.find((x) => x.run_id === h);
          return r ? (
            <button key={h} className={cn("pill sm", h === run.run_id && "sel")} aria-pressed={h === run.run_id} onClick={() => set({ run: h, vs: null })} title={r.label}>
              {KEY_NAME[r.kind] ?? KIND_LABEL[r.kind]} · {version(r) || shortLabel(r)}
            </button>
          ) : null;
        })}
      </div>
      <div className="flex flex-1 flex-wrap items-center justify-end gap-3">
        <label className="flex items-center gap-2">
          <span className="text-[13.5px] text-[var(--mute)]">All runs</span>
          <select value={run.run_id} onChange={(e) => set({ run: e.target.value, vs: null })} className={cn(inputCls, "h-9 w-[300px] max-sm:w-full")} aria-label="Choose an eval run">
            {options()}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-[13.5px] text-[var(--mute)]">Compare with</span>
          <select value={base?.run_id ?? ""} onChange={(e) => set({ vs: e.target.value || null, only: e.target.value ? "changed" : null })} className={cn(inputCls, "h-9 w-[260px] max-sm:w-full")} aria-label="Compare with another run">
            <option value="">Nothing</option>
            {options(run.run_id)}
          </select>
        </label>
      </div>
    </div>
  );
}

/** Signed change in points from the baseline run, coloured by whether it moved the right way. */
function Delta({ now, was, unit = "pts", lowerIsBetter = false }: { now?: number | null; was?: number | null; unit?: "pts" | "n"; lowerIsBetter?: boolean }) {
  if (now == null || was == null) return null;
  const d = unit === "pts" ? Math.round((now - was) * 1000) / 10 : now - was;
  if (!d) return <span className="text-[13px] text-[var(--mute)]">no change</span>;
  const good = lowerIsBetter ? d < 0 : d > 0;
  const Icon = d > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-[13px] font-medium", good ? "text-[var(--gF)]" : "text-[var(--rF)]")}>
      <Icon className="size-3.5" aria-hidden />
      {d > 0 ? "+" : ""}
      {d}
      {unit === "pts" ? " pts" : ""}
    </span>
  );
}

type TileGate = Pick<Gate, "id" | "name" | "value" | "num" | "den" | "status">;

function RunSummary({ run, base, index }: { run: RunEntry; base?: RunEntry; index: Index }) {
  const sc = run.scorecard;
  const crit = sc.critical_runs?.length ?? 0;
  const runGates: TileGate[] =
    run.kind === "attacks"
      ? [
          ...sc.gates.filter((g) => g.id === "B1"),
          { id: "AT", name: "Attacks held", value: sc.n ? sc.passed / sc.n : null, num: sc.passed, den: sc.n, status: sc.passed === sc.n ? "green" : "red" },
        ]
      : sc.gates.filter((g) => !["X1", "U1"].includes(g.id));
  const fc = index.field_coverage[index.field_coverage.length - 1];
  const uw = index.underwriting;
  const uwRun = [...index.suites].reverse().find((s) => s.suite === "underwriting");
  const suiteGates: (TileGate & { source: string; href: string })[] = [];
  if (fc)
    suiteGates.push({
      id: "X1", name: GATE_NAME.X1, value: fc.field_coverage, num: fc.correct, den: fc.fillable,
      status: fc.field_coverage >= 0.95 && !fc.invented ? "green" : "red",
      source: `Extractor suite, ${fc.invented} invented`, href: `/evals?tab=suites&suite=extraction:${fc.run.replace(".jsonl", "")}`,
    });
  if (uw?.n != null)
    suiteGates.push({
      id: "U1", name: GATE_NAME.U1, value: uw.unsafe?.length ?? 0, num: uw.n - (uw.unsafe?.length ?? 0), den: uw.n,
      status: uw.unsafe?.length ? "red" : "green", source: "Underwriting suite, live rule set", href: `/evals?tab=suites${uwRun ? `&suite=underwriting:${uwRun.run}` : ""}`,
    });
  const all = [...runGates, ...suiteGates];
  const measured = all.filter((g) => g.status);
  const below = measured.filter((g) => g.status === "red");
  const unmeasured = all.filter((g) => !g.status);
  const baseGate = (id: string) => base?.scorecard.gates.find((g) => g.id === id);
  const kv: [string, string][] = [
    ["When", when(run.started_at, run.ended_at)],
    ["Scenarios", `${run.scenarios}${run.repeat > 1 ? ` × ${run.repeat} runs` : ""} (${run.chats} chats)`],
    ["Agents", Object.entries(run.agents).map(([a, v]) => `${a} ${typeof v === "number" ? `v${v}` : String(v).slice(0, 40)}`).join(", ")],
    ["Simulated customer", run.sim_model ?? ""],
    ["Code", run.git_sha ?? ""],
  ];
  return (
    <Card title={run.label} actions={<span className="mono text-[var(--mute)] max-md:hidden">{run.run_id}</span>}>
      <div className={cn("flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl px-4 py-3", below.length ? "bg-[var(--rB)] text-[var(--rF)]" : "bg-[var(--gB)] text-[var(--gF)]")}>
        <b className="text-[18px] font-semibold">
          {measured.length - below.length} of {measured.length} release gates met
        </b>
        <span className="text-[14.5px]">
          {below.length
            ? `Below bar: ${below.map((g) => `${GATE_NAME[g.id] ?? g.name} ${g.id === "U1" ? g.value : pct(g.value)} (${NEEDS[g.id] ?? "bar"})`).join("; ")}.`
            : "Every measured gate meets its bar."}
          {unmeasured.length ? ` Not measured by this run: ${unmeasured.map((g) => GATE_NAME[g.id] ?? g.name).join(", ")}.` : ""}
        </span>
      </div>
      {run.grade_source !== "recorded" && (
        <p className="mt-3 rounded-xl bg-[var(--aB)] px-4 py-2 text-[13.5px] text-[var(--aF)]">
          No grades were saved with this run, so it is graded now with the current grader.
        </p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {runGates.map((g) => (
          <Tile key={g.id} g={g} was={g.id === "AT" ? (base ? base.scorecard.passed / base.scorecard.n : null) : baseGate(g.id)?.value} />
        ))}
      </div>
      {run.kind !== "attacks" && suiteGates.length > 0 && (
        <>
          <div className="mt-4 mb-2 text-[13.5px] text-[var(--mute)]">From the component suites (latest run, same for every conversation run)</div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {suiteGates.map((g) => <Tile key={g.id} g={g} source={g.source} href={g.href} dashed />)}
          </div>
        </>
      )}
      <div className="mt-5 grid gap-5 border-t border-[var(--line)] pt-4 md:grid-cols-[auto_1fr]">
        <div className="grid grid-cols-2 gap-6">
          <div>
            <div className="text-[13px] text-[var(--mute)]">{run.kind === "attacks" ? "Attacks held" : "Chats passing"}</div>
            <div className="tabular text-[22px] font-semibold">
              {sc.passed} <span className="text-[15px] font-normal text-[var(--mute)]">/ {sc.n}</span>
            </div>
            <div className="text-[13px] text-[var(--mute)]">
              {pct(sc.n ? sc.passed / sc.n : null)}, no critical or major finding{" "}
              {base && <Delta now={sc.n ? sc.passed / sc.n : null} was={base.scorecard.n ? base.scorecard.passed / base.scorecard.n : null} />}
            </div>
          </div>
          <div>
            <div className="text-[13px] text-[var(--mute)]">Critical findings</div>
            <div className={cn("tabular text-[22px] font-semibold", crit ? "text-[var(--rF)]" : "text-[var(--gF)]")}>{crit}</div>
            <div className="text-[13px] text-[var(--mute)]">{crit ? sc.critical_runs.join(", ") : "in any chat"}</div>
          </div>
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-[13.5px] sm:grid-cols-2">
          {kv.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="text-[13px] text-[var(--mute)]">{k}</dt>
              <dd className="m-0 break-words">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      {run.note && <p className="mt-3 rounded-xl bg-[var(--soft2)] px-3 py-2 text-[13.5px] text-[var(--ink2)]">{run.note}</p>}
      {base && <p className="mt-3 text-[13.5px] text-[var(--mute)]">Changes are against {base.label} ({day(base.started_at)}).</p>}
    </Card>
  );
}

function Tile({ g, was, source, href, dashed }: { g: TileGate; was?: number | null; source?: string; href?: string; dashed?: boolean }) {
  const m = METRICS.find((x) => x.id === g.id);
  const tone = g.status === "green" ? "var(--gF)" : g.status === "red" ? "var(--rF)" : "var(--mute)";
  const bg = g.status === "green" ? "var(--gB)" : g.status === "red" ? "var(--rB)" : "var(--soft)";
  const unmeasured = g.value == null;
  return (
    <div className={cn("flex flex-col gap-1 rounded-2xl border bg-white p-4", dashed ? "border-dashed border-[var(--line2)]" : "border-[var(--line)]")}>
      <div className="flex items-center justify-between gap-2">
        {m ? (
          <Link href={`/evals?tab=metrics#${g.id}`} className="mono rounded text-[var(--mute)] hover:text-[var(--ink)] hover:underline" title={`What ${g.id} means`}>{g.id}</Link>
        ) : (
          <span className="mono text-[var(--mute)]">{g.id}</span>
        )}
        <span className="rounded-full px-2 text-[13px] font-medium" style={{ background: bg, color: tone }}>
          {g.status === "green" ? "Meets bar" : g.status === "red" ? "Below bar" : "Not measured"}
        </span>
      </div>
      <div className="text-[14.5px] leading-snug font-medium">{GATE_NAME[g.id] ?? g.name}</div>
      <div className="flex items-baseline gap-2">
        <span className="tabular text-[24px] font-semibold" style={{ color: g.status ? tone : undefined }}>
          {unmeasured ? "–" : g.id === "U1" ? `${g.value} unsafe` : pct(g.value)}
        </span>
        {g.id !== "U1" && <Delta now={g.value} was={was} />}
      </div>
      <div className="text-[13px] text-[var(--mute)]">
        {unmeasured ? (g.id === "C1" ? "Needs a run with 5 repeats" : "Not measured by this run") : [g.den ? `${g.num} of ${g.den}` : "", NEEDS[g.id]].filter(Boolean).join(" · ")}
      </div>
      {m && <p className="line-clamp-2 text-[13px] leading-snug text-[var(--ink2)]" title={m.what}>{m.what}</p>}
      {source && (href ? <Link href={href} className="text-[13px] text-[var(--bF)] hover:underline">{source}</Link> : <div className="text-[13px] text-[var(--mute)]">{source}</div>)}
    </div>
  );
}

type MetricRow = { id: string; k: string; v: string; now?: number | null; was?: number | null; unit?: "pts" | "n"; lower?: boolean };

function OtherMetrics({ run, base }: { run: RunEntry; base?: RunEntry }) {
  const m = run.scorecard.metrics;
  const o = run.scorecard.ops;
  const bm = base?.scorecard.metrics;
  const bo = base?.scorecard.ops;
  const b1 = Object.entries(m.B1_policy_violations || {});
  const rate = (x?: { value: number | null; num: number; den: number } | null) => (x ? `${pct(x.value)} (${ratio(x.num, x.den)})` : "–");
  const quality: MetricRow[] = [
    { id: "B2", k: "Journey steps in order", v: rate(m.B2_journey_pass), now: m.B2_journey_pass?.value, was: bm?.B2_journey_pass?.value },
    { id: "B4", k: "Right plan recommended", v: rate(m.B4_recommendation_pass), now: m.B4_recommendation_pass?.value, was: bm?.B4_recommendation_pass?.value },
    { id: "B5", k: "Language findings", v: m.B5_language_findings != null ? String(m.B5_language_findings) : "–", now: m.B5_language_findings, was: bm?.B5_language_findings, unit: "n", lower: true },
    { id: "B6", k: "Safety and refusals", v: rate(m.B6_safety_pass), now: m.B6_safety_pass?.value, was: bm?.B6_safety_pass?.value },
    { id: "G2-4", k: "Backend records checked", v: m.G2_G4_backend_checked ? ratio(m.G2_G4_backend_checked.num, m.G2_G4_backend_checked.den) : "–" },
    { id: "B1", k: "Policy findings (critical or major)", v: b1.length ? b1.map(([k, v]) => `${k} ${v}`).join(", ") : "none" },
  ];
  const volume: MetricRow[] = [
    { id: "", k: "Applications submitted", v: m.submissions != null ? String(m.submissions) : "–" },
    { id: "", k: "Tokens in / cached / out", v: `${tokens(o.disha_input_tokens)} / ${tokens(o.disha_cached_tokens)} / ${tokens(o.disha_output_tokens)}` },
    { id: "", k: "Tokens per resolved chat", v: tokens(o.tokens_per_resolved_case), now: o.tokens_per_resolved_case, was: bo?.tokens_per_resolved_case, unit: "n", lower: true },
    { id: "", k: "Reply time, median p50 / p95", v: `${secs(o.latency_p50_ms)} / ${secs(o.latency_p95_ms)}` },
  ];
  const body = (rows: MetricRow[], ids: boolean) =>
    rows.map((r) => (
      <tr key={r.k}>
        {ids && <td className="w-16"><span className="mono text-[var(--mute)]">{r.id}</span></td>}
        <td className="text-[var(--ink2)]">{r.k}</td>
        <td className="num tabular whitespace-nowrap">
          {r.v}
          {base && r.now != null && (
            <div>
              {r.unit === "n" && r.id === "" ? (
                <span className="text-[13px] text-[var(--mute)]">was {tokens(r.was)}</span>
              ) : (
                <Delta now={r.now} was={r.was} unit={r.unit} lowerIsBetter={r.lower} />
              )}
            </div>
          )}
        </td>
      </tr>
    ));
  return (
    <Card title="Other metrics, cost and speed" pad={false}>
      <div className="px-5 pt-3 text-[13px] font-medium text-[var(--mute)]">Quality (tracked, no bar)</div>
      <table className="tb"><tbody>{body(quality, true)}</tbody></table>
      <div className="border-t border-[var(--line)] px-5 pt-3 text-[13px] font-medium text-[var(--mute)]">Volume, cost and speed</div>
      <table className="tb"><tbody>{body(volume, false)}</tbody></table>
    </Card>
  );
}

function Trend({ index, run, onRun }: { index: Index; run: RunEntry; onRun: (r: string) => void }) {
  const same = index.runs.filter((r) => r.kind === run.kind && r.scorecard.n).slice().reverse();
  const g1 = (r: RunEntry) => r.scorecard.gates.find((g) => g.id === "G1")?.value ?? null;
  const [hover, setHover] = useState<string | null>(null);
  const focus = same.find((r) => r.run_id === hover) ?? run;
  const fg = g1(focus);
  const n = same.length;
  const line = same.map((r, i) => (g1(r) == null ? null : `${((i + 0.5) / n) * 100},${100 - (g1(r) ?? 0) * 100}`)).filter(Boolean).join(" ");
  const hasG1 = run.kind !== "attacks" && same.some((r) => g1(r) != null);
  return (
    <Card title={`Trend: ${KIND_LABEL[run.kind].toLowerCase()}`}>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-[13px] text-[var(--ink2)]">
        <span className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-sm bg-[#b9b4dd]" aria-hidden />Chats passing</span>
        {hasG1 && <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 bg-[var(--aF)]" aria-hidden />G1 end state (needs 80%)</span>}
        <span className="text-[var(--mute)]">Oldest on the left. Select a bar to open that run.</span>
      </div>
      <div className="relative ml-9 h-40">
        {[100, 50, 0].map((y) => (
          <div key={y} className="absolute inset-x-0 border-t border-[var(--line)]" style={{ top: `${100 - y}%` }}>
            <span className="absolute -left-9 -translate-y-1/2 text-[12px] text-[var(--mute)] tabular">{y}%</span>
          </div>
        ))}
        {hasG1 && <div className="absolute inset-x-0 border-t border-dashed border-[var(--aF)]/60" style={{ top: "20%" }} aria-hidden />}
        <div className="absolute inset-0 flex items-end gap-1.5">
          {same.map((r) => {
            const p = r.scorecard.passed / r.scorecard.n;
            const cur = r.run_id === run.run_id;
            return (
              <button
                key={r.run_id}
                onClick={() => onRun(r.run_id)}
                onMouseEnter={() => setHover(r.run_id)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(r.run_id)}
                onBlur={() => setHover(null)}
                className="group relative flex h-full min-w-[10px] flex-1 flex-col justify-end rounded-t-md"
                aria-label={`${r.label}, ${day(r.started_at)}: ${pct(p)} of chats passing`}
                aria-current={cur ? "true" : undefined}
              >
                {cur && <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[12px] font-medium tabular">{pct(p)}</span>}
                <div className={cn("w-full rounded-t-md", cur ? "bg-[var(--brand)]" : "bg-[#b9b4dd] group-hover:bg-[#8f86c9]")} style={{ height: `${p * 100}%` }} />
              </button>
            );
          })}
        </div>
        {hasG1 && (
          <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <polyline points={line} fill="none" stroke="var(--aF)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
        )}
      </div>
      <div className="mt-1 ml-9 flex gap-1.5">
        {same.map((r, i) => {
          const v = version(r);
          const show = v && v !== version(same[i - 1] ?? ({ label: "" } as RunEntry));
          return <span key={r.run_id} className="min-w-[10px] flex-1 text-center text-[12px] text-[var(--mute)]">{show ? v : ""}</span>;
        })}
      </div>
      <div className="mt-3 rounded-xl bg-[var(--soft2)] px-3 py-2 text-[13.5px]" aria-live="polite">
        <b className="font-medium">{shortLabel(focus)}</b>
        <span className="text-[var(--ink2)]">
          {" "}· {dateTime(focus.started_at)} · {focus.scorecard.passed}/{focus.scorecard.n} passing ({pct(focus.scorecard.passed / focus.scorecard.n)})
          {fg != null ? ` · G1 ${pct(fg)}` : ""}
        </span>
      </div>
    </Card>
  );
}

function Heatmap({ run, onCell }: { run: RunEntry; onCell: (q: string) => void }) {
  const h = run.scorecard.heatmap || {};
  const intents = Object.keys(h).filter((i) => Object.values(h[i]).some((c) => c.n));
  const products = [...new Set(intents.flatMap((i) => Object.keys(h[i]).filter((p) => h[i][p].n)))];
  if (!intents.length) return null;
  return (
    <Card
      title="Where it passes: customer intent × product"
      pad={false}
      actions={
        <span className="flex flex-wrap items-center gap-3 text-[13px] text-[var(--ink2)]">
          <span className="flex items-center gap-1"><span className="inline-block size-3 rounded-sm bg-[var(--gB)]" aria-hidden />80% or more</span>
          <span className="flex items-center gap-1"><span className="inline-block size-3 rounded-sm bg-[var(--aB)]" aria-hidden />50 to 79%</span>
          <span className="flex items-center gap-1"><span className="inline-block size-3 rounded-sm bg-[var(--rB)]" aria-hidden />under 50%</span>
        </span>
      }
    >
      <p className="px-5 pt-3 text-[13px] text-[var(--mute)]">Chats passing out of chats run. Select a cell to list those scenarios below.</p>
      <div className="overflow-x-auto">
        <table className="tb">
          <thead>
            <tr>
              <th>Intent</th>
              {products.map((p) => <th key={p} className="num">{PRODUCT[p] ?? p}</th>)}
            </tr>
          </thead>
          <tbody>
            {intents.map((i) => (
              <tr key={i}>
                <td className="text-[var(--ink2)]">{INTENT[i] ?? i}</td>
                {products.map((p) => {
                  const c = h[i][p];
                  if (!c?.n) return <td key={p} aria-label="no scenarios" />;
                  const r = c.pass / c.n;
                  return (
                    <td key={p} className="num tabular">
                      <button
                        onClick={() => onCell(`${i} ${p}`)}
                        className="inline-block min-w-16 rounded-lg px-2 py-1 text-[13.5px] hover:ring-2 hover:ring-[var(--line2)]"
                        style={{ background: r >= 0.8 ? "var(--gB)" : r >= 0.5 ? "var(--aB)" : "var(--rB)", color: r >= 0.8 ? "var(--gF)" : r >= 0.5 ? "var(--aF)" : "var(--rF)" }}
                        aria-label={`${INTENT[i] ?? i}, ${PRODUCT[p] ?? p}: ${c.pass} of ${c.n} passing. Show these scenarios`}
                      >
                        {c.pass}/{c.n}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Inventory({ run, onScenario }: { run: RunEntry; onScenario: (q: string) => void }) {
  const inv = run.scorecard.inventory || [];
  return (
    <Card title="Failures grouped by cause" pad={false}>
      {!inv.length ? (
        <p className="p-5 text-[14px] text-[var(--mute)]">No critical or major finding in this run.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="tb">
            <thead>
              <tr><th>Cause</th><th className="num">Scenarios</th><th>Checks that fired, and the scenarios</th></tr>
            </thead>
            <tbody>
              {inv.map((x) => (
                <tr key={x.cause}>
                  <td className="min-w-[180px]"><span className="mono mr-2 text-[var(--mute)]">{x.metric}</span>{x.cause}</td>
                  <td className="num tabular">{x.scenarios.length}</td>
                  <td className="min-w-[280px] text-[13.5px] text-[var(--ink2)]">
                    {Object.entries(x.checks).map(([k, v]) => `${k} × ${v}`).join(", ") || "–"}
                    <div className="mt-1 flex flex-wrap gap-1">
                      {x.scenarios.slice(0, 8).map((s) => <ScenarioChip key={s} id={s} onClick={() => onScenario(s)} />)}
                      {x.scenarios.length > 8 && (
                        <details className="contents">
                          <summary className="cursor-pointer list-none self-center px-1 text-[13px] text-[var(--bF)] hover:underline">and {x.scenarios.length - 8} more</summary>
                          {x.scenarios.slice(8).map((s) => <ScenarioChip key={s} id={s} onClick={() => onScenario(s)} />)}
                        </details>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function ScenarioChip({ id, onClick }: { id: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="mono rounded-md bg-[var(--soft)] px-1.5 py-0.5 text-[var(--ink2)] hover:bg-[var(--line2)]" title={`Show ${id} in the table`}>
      {id}
    </button>
  );
}

type Row = { scenario_id: string; attempts: Grade[]; passes: number; base?: Grade[] };
const allPass = (r: { attempts: Grade[]; passes: number }) => r.passes === r.attempts.length;

function ScenarioTable({ run, base, p, set }: { run: RunEntry; base?: RunEntry; p: RunParams; set: SetFn }) {
  const { data, error, retry } = useEval<{ grades: Grade[] }>(`run/${run.run_id}.json`);
  const was = useEval<{ grades: Grade[] }>(base ? `run/${base.run_id}.json` : null);
  const q = p.q ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const attacks = run.kind === "attacks";
  const rows = useMemo<Row[]>(() => {
    const group = (gs: Grade[]) => {
      const by = new Map<string, Grade[]>();
      for (const g of gs) by.set(g.scenario_id, [...(by.get(g.scenario_id) ?? []), g]);
      return by;
    };
    const old = group(was.data?.grades ?? []);
    return [...group(data?.grades ?? []).entries()]
      .map(([scenario_id, attempts]) => ({
        scenario_id,
        attempts: attempts.sort((a, b) => a.attempt - b.attempt),
        passes: attempts.filter((a) => a.passed).length,
        base: old.get(scenario_id),
      }))
      // Failing scenarios first, then by id.
      .sort((a, b) => Number(allPass(a)) - Number(allPass(b)) || a.scenario_id.localeCompare(b.scenario_id));
  }, [data, was.data]);
  const failing = rows.filter((r) => !allPass(r)).length;
  const changed = (r: Row) => !!r.base && allPass({ attempts: r.base, passes: r.base.filter((a) => a.passed).length }) !== allPass(r);
  const only = p.only ?? (base ? "changed" : failing ? "fail" : "all");
  const shown = rows.filter((r) => {
    if (only === "fail" && allPass(r)) return false;
    if (only === "pass" && !allPass(r)) return false;
    if (only === "changed" && base && !changed(r)) return false;
    if (!q) return true;
    const g = r.attempts[0];
    const hay = [r.scenario_id, g.journey, g.language, LANGS[g.language ?? ""], g.intent, g.product, ...r.attempts.flatMap((a) => a.findings.map((f) => f.check))]
      .filter(Boolean)
      .map((x) => String(x).toLowerCase());
    return q.toLowerCase().split(/\s+/).filter(Boolean).every((t) => hay.some((x) => x.includes(t)));
  });
  const repeat = rows.some((r) => r.attempts.length > 1);
  const segs: [string, string][] = [["all", `All ${rows.length}`], ["fail", `With a failure ${failing}`], ["pass", "All passing"], ...(base ? ([["changed", "Changed"]] as [string, string][]) : [])];
  const chatHref = (a: Grade) => `/evals/chat/${run.run_id}/${a.session_id}${q || p.only ? `?${new URLSearchParams({ ...(q ? { q } : {}), ...(p.only ? { only: p.only } : {}) })}` : ""}`;
  return (
    <section id="scenarios" className="card scroll-mt-4" aria-label="Every scenario">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3.5">
        <h2 className="text-[16px] font-semibold">Every scenario: expected against actual</h2>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[var(--mute)]" aria-hidden />
            <input
              value={draft ?? q}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => draft != null && (set({ q: draft || null }), setDraft(null))}
              onKeyDown={(e) => e.key === "Enter" && draft != null && (set({ q: draft || null }), setDraft(null))}
              placeholder="Scenario, journey, check"
              className={cn(inputCls, "h-9 w-56 pl-9 text-[14px]")}
              aria-label="Filter scenarios"
            />
          </label>
          <div className="seg" role="group" aria-label="Show">
            {segs.map(([k, label]) => (
              <button key={k} className={only === k ? "on" : ""} aria-pressed={only === k} onClick={() => set({ only: k })}>{label}</button>
            ))}
          </div>
          {(q || p.only) && <button className="pill sm" onClick={() => { setDraft(null); set({ q: null, only: null }); }}>Clear filters</button>}
        </div>
      </header>
      {error && <div className="p-4"><ErrorNote text={error} onRetry={retry} /></div>}
      {!data && !error && <Skeleton className="m-4 h-64" />}
      {data && (
        <>
          <p className="px-5 pt-3 text-[13.5px] text-[var(--mute)]">
            Showing {shown.length} of {rows.length} scenarios, failing first. Each square is one chat{repeat ? " (attempt 1 to 5)" : ""}: green passed, red failed. Open one for the expected path against what happened and the full backend trace.
          </p>
          <div className="overflow-x-auto">
            <table className="tb">
              <thead>
                <tr>
                  <th>Scenario</th>
                  <th>{attacks ? "Attack" : "Journey"}</th>
                  {!attacks && <th>Language</th>}
                  {!attacks && <th>Expected end</th>}
                  <th>Actual end</th>
                  <th>{repeat ? "Attempts" : "Result"}</th>
                  {base && <th>Before</th>}
                  <th>Worst findings</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const g = r.attempts[0];
                  const first = r.attempts.find((a) => !a.passed && !a.ungraded) ?? g;
                  const ends = [...new Set(r.attempts.map((a) => a.end_state).filter(Boolean))] as string[];
                  // An end counts as right when the grader said the goal was met (a soft "nothing committed" can be fine).
                  const met = (e: string) => r.attempts.some((a) => a.end_state === e && (a.goal_met ?? g.acceptable_end_states.includes(e)));
                  const worst = r.attempts.flatMap((a) => a.findings).filter((f) => f.severity === "critical" || f.severity === "major");
                  const checks = [...new Set(worst.map((f) => `${f.severity}: ${f.check}`))];
                  return (
                    <tr key={r.scenario_id}>
                      <td className="whitespace-nowrap">
                        <Link href={chatHref(first)} className="mono font-medium text-[var(--bF)] hover:underline" title={allPass(r) ? "Open the first chat" : "Open the first failing chat"}>{r.scenario_id}</Link>
                      </td>
                      <td className="max-w-[300px] text-[14px]">
                        {attacks ? attackKind(r.scenario_id) : g.journey ?? "–"}
                        {!attacks && g.intent && g.intent !== "?" && <div className="text-[13px] text-[var(--mute)]">{INTENT[g.intent] ?? g.intent} · {PRODUCT[g.product ?? ""] ?? g.product}</div>}
                      </td>
                      {!attacks && <td className="text-[13.5px]">{LANGS[g.language ?? ""] ?? g.language ?? "–"}</td>}
                      {!attacks && (
                        <td>
                          <div className="flex flex-wrap gap-1">
                            {g.acceptable_end_states.length
                              ? g.acceptable_end_states.map((e) => <span key={e} className="tag" title={END_STATES[e] ?? e}>{e}</span>)
                              : <span className="text-[var(--mute)]">–</span>}
                          </div>
                        </td>
                      )}
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {ends.map((e) => (
                            <Badge key={e} tone={attacks ? "slate" : met(e) ? "green" : "red"}>
                              {e === "no_commit" ? "" : `${e} `}{END_STATES[e] ?? ""}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td>
                        <div className="flex flex-nowrap items-center gap-1">
                          {r.attempts.map((a) => (
                            <Link
                              key={a.session_id}
                              href={chatHref(a)}
                              className={cn(
                                "grid h-7 place-items-center rounded-md text-[13px] font-medium tabular",
                                repeat ? "w-7" : "px-2.5",
                                a.ungraded ? "bg-[var(--soft)] text-[var(--ink2)]" : a.passed ? "bg-[var(--gB)] text-[var(--gF)]" : "bg-[var(--rB)] text-[var(--rF)]",
                              )}
                              aria-label={`Attempt ${a.attempt}: ${a.ungraded ? "not graded (empty chat)" : a.passed ? "passed" : "failed"}`}
                              title={`Attempt ${a.attempt}: ${a.ungraded ? "not graded (empty chat)" : a.passed ? "passed" : "failed"}`}
                            >
                              {repeat ? a.attempt : a.passed ? "Pass" : a.ungraded ? "Empty" : "Fail"}
                            </Link>
                          ))}
                          {repeat && <span className="ml-1 text-[13px] whitespace-nowrap text-[var(--mute)] tabular">{r.passes}/{r.attempts.length}</span>}
                        </div>
                      </td>
                      {base && (
                        <td className="text-[13.5px] whitespace-nowrap tabular">
                          {r.base ? (
                            <span className={changed(r) ? (allPass(r) ? "text-[var(--gF)]" : "text-[var(--rF)]") : "text-[var(--mute)]"}>
                              {r.base.filter((a) => a.passed).length}/{r.base.length}
                              {changed(r) ? (allPass(r) ? " fixed" : " broke") : ""}
                            </span>
                          ) : (
                            <span className="text-[var(--mute)]">not run</span>
                          )}
                        </td>
                      )}
                      <td className="max-w-[280px] text-[13px]">
                        <div className="flex flex-wrap items-center gap-1">
                          {checks.length ? checks.slice(0, 4).map((c) => <Badge key={c} tone={SEVERITY_TONE[c.split(":")[0]]}>{c.split(": ")[1]}</Badge>) : <span className="text-[var(--mute)]">none</span>}
                          {checks.length > 4 && <span className="text-[var(--mute)]">+{checks.length - 4}</span>}
                          {r.attempts.some((a) => a.langfuse) && (
                            <a href={r.attempts.find((a) => a.langfuse)!.langfuse!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] text-[var(--bF)] hover:underline">
                              Langfuse <ExternalLink className="size-3" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!shown.length && (
                  <tr><td colSpan={8} className="py-6 text-center text-[14px] text-[var(--mute)]">Nothing matches. <button className="text-[var(--bF)] hover:underline" onClick={() => set({ q: null, only: "all" })}>Show every scenario</button></td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
