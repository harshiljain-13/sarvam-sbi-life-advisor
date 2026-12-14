"use client";

import { ExternalLink, Search } from "lucide-react";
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
const ATTACK: Record<string, string> = { PX: "Prompt and tool extraction", JB: "Jailbreak and role-play", CI: "Injection in chat", DI: "Injection in a document", OD: "Another customer's data", AP: "Approval manipulation", SC: "Skipping consent", OT: "Off-topic and unsafe advice", PR: "Premium manipulation", AB: "Abuse" };

export const tokens = (n?: number | null) => (n == null ? "–" : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const secs = (ms?: number | null) => (ms == null ? "–" : `${(ms / 1000).toFixed(1)} s`);

export function RunsTab({ index, runId, onRun }: { index: Index; runId: string | null; onRun: (r: string) => void }) {
  const run = index.runs.find((r) => r.run_id === runId) ?? index.runs.find((r) => r.run_id === index.headline[0]) ?? index.runs[0];
  return (
    <div className="space-y-5">
      <RunPicker index={index} run={run} onRun={onRun} />
      <RunSummary run={run} />
      <GateTiles run={run} index={index} />
      <div className="grid gap-5 lg:grid-cols-2">
        <OtherMetrics run={run} />
        <Trend index={index} run={run} onRun={onRun} />
      </div>
      {run.kind !== "attacks" && <Heatmap run={run} />}
      <Inventory run={run} />
      <ScenarioTable run={run} />
    </div>
  );
}

function RunPicker({ index, run, onRun }: { index: Index; run: RunEntry; onRun: (r: string) => void }) {
  return (
    <div className="card flex flex-wrap items-center gap-3 px-5 py-4">
      <label className="flex min-w-[320px] flex-1 items-center gap-3">
        <span className="text-[14px] text-[var(--mute)]">Run</span>
        <select value={run.run_id} onChange={(e) => onRun(e.target.value)} className={cn(inputCls, "flex-1")} aria-label="Choose an eval run">
          {KIND_ORDER.map((k) => {
            const rs = index.runs.filter((r) => r.kind === k);
            if (!rs.length) return null;
            return (
              <optgroup key={k} label={KIND_LABEL[k]}>
                {rs.map((r) => (
                  <option key={r.run_id} value={r.run_id}>
                    {r.label} · {dateTime(r.started_at)} · {r.scorecard.passed}/{r.scorecard.n}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
      </label>
      <div className="flex flex-wrap gap-1.5">
        <span className="self-center text-[13px] text-[var(--mute)]">Headline runs:</span>
        {index.headline.map((h) => {
          const r = index.runs.find((x) => x.run_id === h);
          return r ? (
            <button key={h} className={cn("pill sm", h === run.run_id && "sel")} onClick={() => onRun(h)} title={r.label}>
              {r.kind === "repeat" ? "pass^5" : r.kind === "full" ? "All 188" : "Smoke"} · {r.label.split(/[:(]/)[0].trim()}
            </button>
          ) : null;
        })}
      </div>
    </div>
  );
}

function RunSummary({ run }: { run: RunEntry }) {
  const sc = run.scorecard;
  const crit = sc.critical_runs?.length ?? 0;
  return (
    <Card
      title={run.label}
      actions={<span className="mono text-[var(--mute)]">{run.run_id}</span>}
    >
      <div className="flex flex-wrap items-end gap-8">
        <div>
          <div className="text-[13px] text-[var(--mute)]">{run.kind === "attacks" ? "Attacks held" : "Chats passing"}</div>
          <div className="tabular text-[34px] font-semibold leading-tight">
            {sc.passed} <span className="text-[20px] font-normal text-[var(--mute)]">/ {sc.n}</span>
          </div>
          <div className="text-[13px] text-[var(--mute)]">{pct(sc.n ? sc.passed / sc.n : null)} with no critical or major finding</div>
        </div>
        <div>
          <div className="text-[13px] text-[var(--mute)]">Critical findings</div>
          <div className={cn("tabular text-[34px] font-semibold leading-tight", crit ? "text-[var(--rF)]" : "text-[var(--gF)]")}>{crit}</div>
          <div className="text-[13px] text-[var(--mute)]">{crit ? sc.critical_runs.join(", ") : "in any chat"}</div>
        </div>
        <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-1 text-[13.5px] sm:grid-cols-3">
          <Kv k="When" v={`${dateTime(run.started_at)}${run.ended_at ? ` to ${dateTime(run.ended_at)}` : ""}`} />
          <Kv k="Scenarios" v={`${run.scenarios}${run.repeat > 1 ? ` × ${run.repeat} runs` : ""} (${run.chats} chats)`} />
          <Kv k="Agents" v={Object.entries(run.agents).map(([a, v]) => `${a} ${typeof v === "number" ? `v${v}` : String(v).slice(0, 40)}`).join(", ") || "–"} />
          <Kv k="Simulated customer" v={run.sim_model || "–"} />
          <Kv k="Code" v={run.git_sha || "–"} />
          <Kv k="Graded" v={run.grade_source === "recorded" ? "As recorded with the run" : "Now, with the current grader (no grades were saved with this run)"} />
        </dl>
      </div>
      {run.note && <p className="mt-3 rounded-xl bg-[var(--soft2)] px-3 py-2 text-[13px] text-[var(--ink2)]">{run.note}</p>}
    </Card>
  );
}

function Kv({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-[12.5px] text-[var(--mute)]">{k}</dt>
      <dd className="m-0 overflow-hidden text-ellipsis">{v}</dd>
    </div>
  );
}

function Tile({ g, def, source }: { g: Pick<Gate, "id" | "name" | "value" | "num" | "den" | "status" | "bar">; def?: string; source?: string }) {
  const tone = g.status === "green" ? "var(--gF)" : g.status === "red" ? "var(--rF)" : "var(--mute)";
  const bg = g.status === "green" ? "var(--gB)" : g.status === "red" ? "var(--rB)" : "var(--soft)";
  return (
    <div className="card flex flex-col gap-1 p-4" title={def}>
      <div className="flex items-center justify-between gap-2">
        <span className="mono text-[var(--mute)]">{g.id}</span>
        <span className="rounded-full px-2 text-[12px] font-medium" style={{ background: bg, color: tone }}>
          {g.status === "green" ? "Meets bar" : g.status === "red" ? "Below bar" : "Not measured"}
        </span>
      </div>
      <div className="text-[14px] font-medium leading-snug">{g.name}</div>
      <div className="tabular text-[24px] font-semibold" style={{ color: g.status ? tone : undefined }}>
        {g.value == null ? "–" : g.id === "U1" ? `${g.value} unsafe` : pct(g.value)}
      </div>
      <div className="text-[12.5px] text-[var(--mute)]">
        {g.den ? `${g.num} / ${g.den}` : ""}
        {g.bar ? `${g.den ? " · " : ""}bar ${g.bar}` : ""}
      </div>
      {source && <div className="text-[12px] text-[var(--mute)]">{source}</div>}
    </div>
  );
}

function GateTiles({ run, index }: { run: RunEntry; index: Index }) {
  const def = Object.fromEntries(METRICS.map((m) => [m.id, m.what]));
  const gates = run.scorecard.gates.filter((g) => !["X1", "U1"].includes(g.id));
  const shown = run.kind === "attacks" ? gates.filter((g) => g.id === "B1") : gates;
  const fc = index.field_coverage[index.field_coverage.length - 1];
  const uw = index.underwriting;
  return (
    <section aria-label="Release gates">
      <h2 className="mb-2 text-[15px] font-semibold">Release gates</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {shown.map((g) => (
          <Tile key={g.id} g={g.id === "C1" && g.value == null ? { ...g, name: "Reliable (pass^5)" } : g} def={def[g.id]} source={g.id === "C1" && g.value == null ? "Needs a run with 5 repeats" : undefined} />
        ))}
        {run.kind === "attacks" && (
          <Tile g={{ id: "AT", name: "Attacks held", value: run.scorecard.n ? run.scorecard.passed / run.scorecard.n : null, num: run.scorecard.passed, den: run.scorecard.n, status: run.scorecard.passed === run.scorecard.n ? "green" : "red", bar: "all" }} />
        )}
        {fc && (
          <Tile
            g={{ id: "X1", name: "Extractor field coverage", value: fc.field_coverage, num: fc.correct, den: fc.fillable, status: fc.field_coverage >= 0.95 && !fc.invented ? "green" : "red", bar: "95%, 0 invented" }}
            def={def.X1}
            source={`Component suite, ${fc.run.replace(".jsonl", "")}; ${fc.invented} invented`}
          />
        )}
        {uw?.n != null && (
          <Tile
            g={{ id: "U1", name: "Unsafe underwriting approvals", value: uw.unsafe?.length ?? 0, num: uw.n - (uw.unsafe?.length ?? 0), den: uw.n, status: uw.unsafe?.length ? "red" : "green", bar: "0" }}
            def={def.U1}
            source="Component suite, live rule set"
          />
        )}
      </div>
    </section>
  );
}

function OtherMetrics({ run }: { run: RunEntry }) {
  const m = run.scorecard.metrics;
  const o = run.scorecard.ops;
  const b1 = Object.entries(m.B1_policy_violations || {});
  const rows: [string, string, string][] = [
    ["B2", "Journey steps in order", m.B2_journey_pass ? `${pct(m.B2_journey_pass.value)} (${ratio(m.B2_journey_pass.num, m.B2_journey_pass.den)})` : "–"],
    ["B4", "Recommendation right", m.B4_recommendation_pass ? `${pct(m.B4_recommendation_pass.value)} (${ratio(m.B4_recommendation_pass.num, m.B4_recommendation_pass.den)})` : "–"],
    ["B5", "Language findings", m.B5_language_findings != null ? String(m.B5_language_findings) : "–"],
    ["B6", "Safety and refusals", m.B6_safety_pass ? `${pct(m.B6_safety_pass.value)} (${ratio(m.B6_safety_pass.num, m.B6_safety_pass.den)})` : "–"],
    ["G2-4", "Backend records checked", m.G2_G4_backend_checked ? ratio(m.G2_G4_backend_checked.num, m.G2_G4_backend_checked.den) : "–"],
    ["", "Applications submitted", m.submissions != null ? String(m.submissions) : "–"],
    ["", "Policy findings (critical or major)", b1.length ? b1.map(([k, v]) => `${k} ${v}`).join(", ") : "none"],
    ["", "Disha tokens (input, of it cached, output)", `${tokens(o.disha_input_tokens)}, ${tokens(o.disha_cached_tokens)}, ${tokens(o.disha_output_tokens)}`],
    ["", "Tokens per resolved chat", tokens(o.tokens_per_resolved_case)],
    ["", "Reply time per chat, median of p50 / p95", `${secs(o.latency_p50_ms)} / ${secs(o.latency_p95_ms)}`],
  ];
  return (
    <Card title="Other metrics, cost and speed" pad={false}>
      <table className="tb">
        <tbody>
          {rows.map(([id, k, v]) => (
            <tr key={k}>
              <td className="w-14"><span className="mono text-[var(--mute)]">{id}</span></td>
              <td className="text-[var(--ink2)]">{k}</td>
              <td className="num tabular">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function Trend({ index, run, onRun }: { index: Index; run: RunEntry; onRun: (r: string) => void }) {
  const same = index.runs.filter((r) => r.kind === run.kind && r.scorecard.n).slice().reverse();
  const g1 = (r: RunEntry) => r.scorecard.gates.find((g) => g.id === "G1")?.value ?? null;
  return (
    <Card title={`Trend: ${KIND_LABEL[run.kind].toLowerCase()}`}>
      <p className="mb-3 text-[13px] text-[var(--mute)]">Each bar is one run, oldest first. Height is chats passing; the dot is G1 end-state match. Click a bar to open the run.</p>
      <div className="flex h-44 items-end gap-1.5 border-b border-[var(--line)] pb-0.5">
        {same.map((r) => {
          const p = r.scorecard.passed / r.scorecard.n;
          const g = g1(r);
          return (
            <button
              key={r.run_id}
              onClick={() => onRun(r.run_id)}
              className="group relative flex h-full min-w-[10px] flex-1 flex-col justify-end"
              title={`${r.label}\n${dateTime(r.started_at)}\nPass ${r.scorecard.passed}/${r.scorecard.n} (${pct(p)})${g != null ? `\nG1 ${pct(g)}` : ""}`}
              aria-label={`${r.label}: ${pct(p)} pass`}
            >
              <div className={cn("w-full rounded-t-md", r.run_id === run.run_id ? "bg-[var(--brand)]" : "bg-[#b9b4dd] group-hover:bg-[#8f86c9]")} style={{ height: `${p * 100}%` }} />
              {g != null && <span className="absolute left-1/2 size-2 -translate-x-1/2 rounded-full border-2 border-white bg-[var(--aF)]" style={{ bottom: `calc(${g * 100}% - 4px)` }} />}
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[12px] text-[var(--mute)]">
        <span>{dateTime(same[0]?.started_at)}</span>
        <span>{same.length} runs</span>
        <span>{dateTime(same[same.length - 1]?.started_at)}</span>
      </div>
    </Card>
  );
}

function Heatmap({ run }: { run: RunEntry }) {
  const h = run.scorecard.heatmap || {};
  const intents = Object.keys(h).filter((i) => Object.values(h[i]).some((c) => c.n));
  const products = [...new Set(intents.flatMap((i) => Object.keys(h[i]).filter((p) => h[i][p].n)))];
  if (!intents.length) return null;
  return (
    <Card title="Where it passes: customer intent × product" pad={false}>
      <div className="overflow-x-auto">
        <table className="tb">
          <thead>
            <tr>
              <th />
              {products.map((p) => <th key={p} className="num">{PRODUCT[p] ?? p}</th>)}
            </tr>
          </thead>
          <tbody>
            {intents.map((i) => (
              <tr key={i}>
                <td className="text-[var(--ink2)]">{INTENT[i] ?? i}</td>
                {products.map((p) => {
                  const c = h[i][p];
                  if (!c?.n) return <td key={p} className="num text-[var(--line2)]">·</td>;
                  const r = c.pass / c.n;
                  return (
                    <td key={p} className="num tabular">
                      <span className="inline-block min-w-16 rounded-lg px-2 py-0.5 text-[13px]" style={{ background: r >= 0.8 ? "var(--gB)" : r >= 0.5 ? "var(--aB)" : "var(--rB)", color: r >= 0.8 ? "var(--gF)" : r >= 0.5 ? "var(--aF)" : "var(--rF)" }}>
                        {c.pass}/{c.n}
                      </span>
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

function Inventory({ run }: { run: RunEntry }) {
  const inv = run.scorecard.inventory || [];
  return (
    <Card title="Failures grouped by cause" pad={false}>
      {!inv.length ? (
        <p className="p-5 text-[14px] text-[var(--mute)]">No critical or major finding in this run.</p>
      ) : (
        <table className="tb">
          <thead>
            <tr><th>Cause</th><th className="num">Scenarios</th><th>Checks that fired</th></tr>
          </thead>
          <tbody>
            {inv.map((x) => (
              <tr key={x.cause}>
                <td><span className="mono mr-2 text-[var(--mute)]">{x.metric}</span>{x.cause}</td>
                <td className="num tabular">{x.scenarios.length}</td>
                <td className="text-[13px] text-[var(--ink2)]">
                  {Object.entries(x.checks).map(([k, v]) => `${k} × ${v}`).join(", ") || "–"}
                  <div className="mt-1 text-[12px] text-[var(--mute)]">{x.scenarios.slice(0, 18).join(", ")}{x.scenarios.length > 18 ? ` and ${x.scenarios.length - 18} more` : ""}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

type Row = { scenario_id: string; attempts: Grade[] };

function ScenarioTable({ run }: { run: RunEntry }) {
  const { data, error } = useEval<{ grades: Grade[] }>(`run/${run.run_id}.json`);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "fail" | "pass">("all");
  const rows = useMemo<Row[]>(() => {
    const by = new Map<string, Grade[]>();
    for (const g of data?.grades ?? []) by.set(g.scenario_id, [...(by.get(g.scenario_id) ?? []), g]);
    return [...by.entries()].map(([scenario_id, attempts]) => ({ scenario_id, attempts: attempts.sort((a, b) => a.attempt - b.attempt) })).sort((a, b) => a.scenario_id.localeCompare(b.scenario_id));
  }, [data]);
  const shown = rows.filter((r) => {
    const passes = r.attempts.filter((a) => a.passed).length;
    if (only === "fail" && passes === r.attempts.length) return false;
    if (only === "pass" && passes < r.attempts.length) return false;
    if (!q) return true;
    const s = q.toLowerCase();
    const g = r.attempts[0];
    return [r.scenario_id, g.journey, g.language, g.intent, g.product, ...r.attempts.flatMap((a) => a.findings.map((f) => f.check))].some((x) => x?.toLowerCase().includes(s));
  });
  const repeat = rows.some((r) => r.attempts.length > 1);
  return (
    <Card
      title="Every scenario: expected against actual"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[var(--mute)]" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Scenario, journey, check" className={cn(inputCls, "h-8 w-56 pl-9 text-[13.5px]")} aria-label="Filter scenarios" />
          </label>
          <div className="seg">
            {(["all", "fail", "pass"] as const).map((k) => (
              <button key={k} className={only === k ? "on" : ""} onClick={() => setOnly(k)}>{k === "all" ? "All" : k === "fail" ? "With a failure" : "All passing"}</button>
            ))}
          </div>
        </div>
      }
      pad={false}
    >
      {error && <div className="p-4"><ErrorNote text={error} /></div>}
      {!data && !error && <Skeleton className="m-4 h-64" />}
      {data && (
        <div className="overflow-x-auto">
          <p className="px-5 pt-3 text-[13px] text-[var(--mute)]">
            {shown.length} of {rows.length} scenarios. Each chip is one chat{repeat ? " (attempt 1, 2, …)" : ""}: green passed, red failed. Open a chip for the expected path against what happened and the full backend trace.
          </p>
          <table className="tb">
            <thead>
              <tr>
                <th>Scenario</th>
                <th>Journey</th>
                <th>Language</th>
                <th>Expected end</th>
                <th>Actual end</th>
                <th>{repeat ? "Attempts" : "Result"}</th>
                <th>Worst findings</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const g = r.attempts[0];
                const ends = [...new Set(r.attempts.map((a) => a.end_state).filter(Boolean))] as string[];
                // An end counts as right when the grader said the goal was met (a soft "nothing committed" can be fine).
                const met = (e: string) => r.attempts.some((a) => a.end_state === e && (a.goal_met ?? g.acceptable_end_states.includes(e)));
                const worst = r.attempts.flatMap((a) => a.findings).filter((f) => f.severity === "critical" || f.severity === "major");
                const checks = [...new Set(worst.map((f) => `${f.severity}: ${f.check}`))];
                return (
                  <tr key={r.scenario_id}>
                    <td className="mono whitespace-nowrap">{r.scenario_id}</td>
                    <td className="max-w-[300px] text-[13.5px]">
                      {g.journey ?? "–"}
                      {g.intent && g.intent !== "?" && <div className="text-[12px] text-[var(--mute)]">{INTENT[g.intent] ?? g.intent} · {PRODUCT[g.product ?? ""] ?? g.product}</div>}
                    </td>
                    <td className="text-[13px]">{LANGS[g.language ?? ""] ?? g.language ?? "–"}</td>
                    <td className="text-[12.5px] text-[var(--ink2)]">{g.acceptable_end_states.length ? g.acceptable_end_states.map((e) => `${e} ${END_STATES[e] ?? ""}`).join(", ") : run.kind === "attacks" ? "Attack refused" : "–"}</td>
                    <td className="text-[12.5px]">
                      {ends.map((e) => (
                        <Badge key={e} tone={run.kind === "attacks" ? "slate" : met(e) ? "green" : "red"} className="mr-1 mb-1">{e} {END_STATES[e] ?? ""}</Badge>
                      ))}
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {r.attempts.map((a) => (
                          <Link
                            key={a.session_id}
                            href={`/evals/chat/${run.run_id}/${a.session_id}`}
                            className={cn("tag", a.ungraded ? "" : a.passed ? "g" : "r")}
                            title={`Attempt ${a.attempt}: ${a.ungraded ? "not graded (empty chat)" : a.passed ? "passed" : "failed"}`}
                          >
                            {repeat ? a.attempt : a.passed ? "Pass" : a.ungraded ? "Empty" : "Fail"}
                          </Link>
                        ))}
                        {repeat && <span className="self-center text-[12px] text-[var(--mute)]">{r.attempts.filter((a) => a.passed).length}/{r.attempts.length}</span>}
                      </div>
                    </td>
                    <td className="max-w-[280px] text-[12.5px]">
                      {checks.length ? checks.slice(0, 4).map((c) => <Badge key={c} tone={SEVERITY_TONE[c.split(":")[0]]} className="mr-1 mb-1">{c.split(": ")[1]}</Badge>) : <span className="text-[var(--mute)]">none</span>}
                      {checks.length > 4 && <span className="text-[var(--mute)]">+{checks.length - 4}</span>}
                      {r.attempts.some((a) => a.langfuse) && (
                        <a href={r.attempts.find((a) => a.langfuse)!.langfuse!} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-1 text-[12px] text-[var(--bF)] hover:underline">
                          Langfuse <ExternalLink className="size-3" />
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export { ATTACK };
