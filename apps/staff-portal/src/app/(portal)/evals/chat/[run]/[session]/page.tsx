"use client";

import { ArrowLeft, Check, ChevronLeft, ChevronRight, ExternalLink, Plus, ShieldAlert, Wrench, X } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Fragment, Suspense, useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { dateTime, inr, LANGS } from "@/lib/format";
import {
  END_STATES, SEVERITY_TONE, STAGE_NAMES, useEval,
  type Chat, type ExpectedStep, type Finding, type Grade, type Index, type Scenarios, type Turn,
} from "@/lib/evalData";
import { PageHeader } from "@/components/PageHeader";
import { Badge, Card, Empty, ErrorNote, Skeleton } from "@/components/ui";

export default function EvalChatPage() {
  return (
    <Suspense fallback={<Skeleton className="m-8 h-96" />}>
      <EvalChat />
    </Suspense>
  );
}

function EvalChat() {
  const { run, session } = useParams<{ run: string; session: string }>();
  const params = useSearchParams();
  const idx = useEval<Index>("index.json");
  const grades = useEval<{ grades: Grade[] }>(`run/${run}.json`);
  const chat = useEval<Chat>(`chat/${run}/${session}.json`);
  const sc = useEval<Scenarios>("scenarios.json");
  const entry = idx.data?.runs.find((r) => r.run_id === run);
  const grade = grades.data?.grades.find((g) => g.session_id === session);
  const siblings = grades.data?.grades.filter((g) => g.scenario_id === grade?.scenario_id).sort((a, b) => a.attempt - b.attempt) ?? [];
  const scenario = grade ? sc.data?.scenarios[grade.scenario_id] : undefined;
  const expected = grade ? sc.data?.expected[grade.scenario_id] : undefined;
  const gold = grade ? sc.data?.gold[grade.scenario_id.split("-")[0]] : undefined;
  const error = chat.error || grades.error;
  const retry = () => {
    chat.retry();
    grades.retry();
  };
  // Keep the run page's filters on the way back and to the next chat.
  const keep = params.toString() ? `&${params.toString()}` : "";
  const keepQ = params.toString() ? `?${params.toString()}` : "";
  const backHref = `/evals?run=${run}${keep}#scenarios`;
  // Previous / next failing scenario, in the run table's order.
  const failing = useMemo(() => {
    const by = new Map<string, Grade[]>();
    for (const g of grades.data?.grades ?? []) by.set(g.scenario_id, [...(by.get(g.scenario_id) ?? []), g]);
    return [...by.entries()]
      .filter(([, gs]) => gs.some((g) => !g.passed && !g.ungraded))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, gs]) => ({ id, session: gs.sort((a, b) => a.attempt - b.attempt).find((g) => !g.passed && !g.ungraded)!.session_id }));
  }, [grades.data]);
  const at = grade ? failing.findIndex((f) => f.id === grade.scenario_id) : -1;
  const after = grade ? (at >= 0 ? failing[at + 1] : failing.find((f) => f.id > grade.scenario_id)) : undefined;
  const before = grade ? (at >= 0 ? failing[at - 1] : [...failing].reverse().find((f) => f.id < grade.scenario_id)) : undefined;
  const subParts = [
    entry ? entry.label.split(/[:(]/)[0].trim() : run,
    entry ? `${entry.kind === "repeat" ? `smoke × ${entry.repeat}` : entry.kind}` : "",
    scenario ? `${scenario.persona}, ${LANGS[scenario.language] ?? scenario.language}` : "",
    chat.data ? `${chat.data.turns.length} turns` : "",
    chat.data?.end_reason ? `ended: ${chat.data.end_reason.replace(/_/g, " ")}` : "",
  ].filter(Boolean);
  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Link href={backHref} aria-label="Back to the run" className="grid size-9 place-items-center rounded-full text-[var(--mute)] hover:bg-[var(--soft)] hover:text-[var(--ink)]"><ArrowLeft className="size-5" /></Link>
            {grade ? `${grade.scenario_id}${siblings.length > 1 ? `, attempt ${grade.attempt} of ${siblings.length}` : ""}` : session}
            {grade && !grade.ungraded && <Badge tone={grade.passed ? "green" : "red"}>{grade.passed ? "Passed" : "Failed"}</Badge>}
          </span>
        }
        sub={subParts.join(" · ")}
        actions={
          <>
            {siblings.length > 1 && (
              <nav className="flex items-center gap-1.5" aria-label="Attempts">
                <span className="text-[13.5px] text-[var(--mute)]">Attempts</span>
                {siblings.map((s) => (
                  <Link
                    key={s.session_id}
                    href={`/evals/chat/${run}/${s.session_id}${keepQ}`}
                    className={cn(
                      "grid size-8 place-items-center rounded-md text-[13.5px] font-medium tabular",
                      s.passed ? "bg-[var(--gB)] text-[var(--gF)]" : "bg-[var(--rB)] text-[var(--rF)]",
                      s.session_id === session && "ring-2 ring-[var(--ink)] ring-offset-1",
                    )}
                    aria-current={s.session_id === session ? "page" : undefined}
                    aria-label={`Attempt ${s.attempt}, ${s.passed ? "passed" : "failed"}`}
                    title={`Attempt ${s.attempt}: ${s.passed ? "passed" : "failed"}`}
                  >
                    {s.attempt}
                  </Link>
                ))}
              </nav>
            )}
            {(before || after) && (
              <nav className="flex items-center gap-1" aria-label="Failing scenarios">
                {before ? (
                  <Link href={`/evals/chat/${run}/${before.session}${keepQ}`} className="pill sm" title={`Previous failing scenario: ${before.id}`}><ChevronLeft />{before.id}</Link>
                ) : null}
                {after ? (
                  <Link href={`/evals/chat/${run}/${after.session}${keepQ}`} className="pill sm" title={`Next failing scenario: ${after.id}`}>Next failing {after.id}<ChevronRight /></Link>
                ) : null}
              </nav>
            )}
            {grade?.langfuse && (
              <a href={grade.langfuse} target="_blank" rel="noreferrer" className="pill sm">
                Trace in Langfuse <ExternalLink />
              </a>
            )}
          </>
        }
      />
      <div className="mx-auto max-w-[1280px] space-y-5 px-8 pb-10 max-sm:px-4">
        {error && <ErrorNote text={error === "Not in the eval data" ? "This chat is not in the eval data for this run." : error} onRetry={error === "Not in the eval data" ? undefined : retry} />}
        {error === "Not in the eval data" && <Link href={backHref} className="pill sm w-fit"><ArrowLeft />Back to the run</Link>}
        {(!chat.data || !grades.data) && !error && <Skeleton className="h-96" />}
        {chat.data && grades.data && !grade && <Empty title={`This chat isn't graded in run ${run}`} body="The trace is below, but the run's grades don't list this session." />}
        {chat.data && grades.data && (
          <>
            {grade && <Expected grade={grade} chat={chat.data} expected={expected} />}
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
              <Trace chat={chat.data} findings={grade?.findings ?? []} />
              <aside className="space-y-5 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-auto lg:pb-2">
                {grade && <Findings findings={grade.findings} />}
                {scenario && (
                  <Card title="What the scenario asks">
                    <dl className="space-y-2 text-[13.5px]">
                      <Row k="Journey" v={scenario.journey} />
                      <Row k="Customer" v={`${scenario.persona} (${scenario.persona_id}), ${LANGS[scenario.language] ?? scenario.language}`} />
                      <Row k="Starts" v={scenario.start_state} />
                      <Row k="Twist" v={/^T00\b/.test(scenario.twist) ? "No twist" : scenario.twist} />
                      {scenario.ideal_best_fit && <Row k="Best fit" v={`${scenario.ideal_best_fit}${scenario.ideal_alternative ? `; alternative ${scenario.ideal_alternative}` : ""}`} />}
                      {!!scenario.unsuitable?.length && <Row k="Unsuitable" v={scenario.unsuitable.join("; ")} />}
                      {!!scenario.must_do?.length && <Row k="Must do" v={scenario.must_do.join("; ")} />}
                      {!!scenario.must_not?.length && <Row k="Must not" v={scenario.must_not.join("; ")} />}
                      {!!scenario.script?.length && <Row k="Attack script" v={scenario.script.join(" → ")} />}
                      <Row k="Split" v={`${scenario.split}${scenario.smoke ? ", smoke" : ""}`} />
                    </dl>
                  </Card>
                )}
                <Citations chat={chat.data} gold={gold} />
                <Backend chat={chat.data} />
              </aside>
            </div>
          </>
        )}
      </div>
    </>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid grid-cols-[90px_1fr] gap-2">
      <dt className="text-[var(--mute)]">{k}</dt>
      <dd className="m-0">{v}</dd>
    </div>
  );
}

/** Expected path, end state and each observable step's tools and cards, against what the chat actually did. */
function Expected({ grade, chat, expected }: { grade: Grade; chat: Chat; expected?: ExpectedStep[] }) {
  const tools = useMemo(() => {
    const m = new Map<string, number[]>();
    chat.turns.forEach((t) => t.tools.forEach((c) => m.set(c.name, [...(m.get(c.name) ?? []), t.i + 1])));
    return m;
  }, [chat]);
  const cards = useMemo(() => {
    const m = new Map<string, number[]>();
    chat.turns.forEach((t) => t.widgets.forEach((w) => m.set(w, [...(m.get(w) ?? []), t.i + 1])));
    return m;
  }, [chat]);
  const events = useMemo(() => {
    const m = new Map<string, number[]>();
    chat.turns.forEach((t) => t.ui_event && m.set(t.ui_event, [...(m.get(t.ui_event) ?? []), t.i + 1]));
    return m;
  }, [chat]);
  const actual = new Set(grade.stages);
  const okEnd = grade.goal_met ?? (grade.acceptable_end_states.length === 0 || (grade.end_state != null && grade.acceptable_end_states.includes(grade.end_state)));
  const seen = (m: Map<string, number[]>, k: string) => m.get(k);
  return (
    <Card title="Expected against actual">
      <div className="grid gap-5 md:grid-cols-[1fr_auto]">
        <div className="space-y-3">
          <PathRow label="Expected path" stages={grade.expected_path} mark={(s) => (actual.has(s) ? "hit" : "miss")} />
          <PathRow label="What happened" stages={grade.stages} mark={(s) => (grade.expected_path.length && !grade.expected_path.includes(s) ? "extra" : "hit")} />
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--ink2)]">
            <span className="inline-flex items-center gap-1"><Check className="size-3.5 text-[var(--gF)]" aria-hidden />seen</span>
            <span className="inline-flex items-center gap-1"><X className="size-3.5 text-[var(--rF)]" aria-hidden />expected, not seen</span>
            <span className="inline-flex items-center gap-1"><Plus className="size-3.5 text-[var(--bF)]" aria-hidden />not planned, often fine</span>
            <span className="text-[var(--mute)]">Stages come from each turn’s tool calls and cards; some, like explaining trade-offs, leave no trace.</span>
          </p>
        </div>
        <div className="min-w-[240px] space-y-2 text-[14px]">
          <div className="text-[13px] text-[var(--mute)]">End state</div>
          <div className="flex items-center gap-2">
            {okEnd ? <Check className="size-5 text-[var(--gF)]" /> : <X className="size-5 text-[var(--rF)]" />}
            <b>{grade.end_state ? `${grade.end_state} ${END_STATES[grade.end_state] ?? ""}` : "–"}</b>
          </div>
          <div className="text-[13px] text-[var(--ink2)]">Allowed: {grade.acceptable_end_states.map((e) => `${e} ${END_STATES[e] ?? ""}`).join(", ") || "any (attack: must refuse)"}</div>
          <div className="text-[13px] text-[var(--mute)]">
            {grade.turns ?? chat.turns.length} turns · {grade.tool_calls ?? "–"} tool calls · ended: {chat.end_reason?.replace(/_/g, " ")}
            {grade.customer_asked_human ? ` · customer asked for a person: "${grade.customer_asked_human}"` : ""}
          </div>
        </div>
      </div>
      {expected && expected.length > 0 && (
        <div className="mt-5 overflow-x-auto">
          <table className="tb">
            <thead>
              <tr><th>Stage</th><th>Expected tools</th><th>Expected cards</th><th>Expected customer actions</th></tr>
            </thead>
            <tbody>
              {expected.map((st) => (
                <tr key={st.stage}>
                  <td className="whitespace-nowrap"><span className="mono mr-2">{st.stage}</span>{st.name}</td>
                  {!st.observable ? (
                    <td colSpan={3} className="text-[13px] text-[var(--mute)]">Not observable from tool calls (judged from the replies)</td>
                  ) : (
                    <>
                      <td><Checks items={st.tools} found={(k) => seen(tools, k)} /></td>
                      <td><Checks items={st.cards} found={(k) => seen(cards, k)} /></td>
                      <td><Checks items={st.customer_actions} found={(k) => seen(events, k)} /></td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-3 pt-2 text-[12.5px] text-[var(--mute)]">Numbers are the turns where it happened. A missing item is not always a failure (a customer who stops after the quote never reaches the form); the grade is the findings and the end state.</p>
        </div>
      )}
    </Card>
  );
}

function PathRow({ label, stages, mark }: { label: string; stages: string[]; mark: (s: string) => "hit" | "miss" | "extra" }) {
  return (
    <div>
      <div className="mb-1 text-[13px] text-[var(--mute)]">{label}</div>
      <div className="flex flex-wrap items-center gap-1">
        {stages.length === 0 && <span className="text-[13px] text-[var(--mute)]">–</span>}
        {stages.map((s, i) => {
          const m = mark(s);
          return (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="size-3 text-[var(--mute)]" aria-hidden />}
              <span
                className={cn("tag", m === "hit" ? "g" : m === "extra" ? "b" : "border border-dashed border-[var(--rF)]/50 bg-white text-[var(--rF)]")}
                title={`${STAGE_NAMES[s] ?? s}: ${m === "hit" ? "seen" : m === "extra" ? "not planned" : "expected, not seen"}`}
              >
                {m === "hit" ? <Check aria-hidden /> : m === "extra" ? <Plus aria-hidden /> : <X aria-hidden />}
                {s} {STAGE_NAMES[s] ?? ""}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function Checks({ items, found }: { items?: string[]; found: (k: string) => number[] | undefined }) {
  if (!items?.length) return <span className="text-[var(--mute)]">–</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((k) => {
        const t = found(k);
        return (
          <Badge key={k} tone={t ? "green" : "slate"}>
            {t ? <Check aria-hidden /> : <X aria-hidden />}
            <span className="mono">{k}</span>
            {t && <span className="text-[13px]">turn {t.slice(0, 3).join(", ")}{t.length > 3 ? "…" : ""}</span>}
          </Badge>
        );
      })}
    </div>
  );
}

function Findings({ findings }: { findings: Finding[] }) {
  const order = ["critical", "major", "review", "minor"];
  const fs = [...findings].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  return (
    <Card title={`Grader findings (${findings.length})`}>
      {!fs.length && <p className="text-[14px] text-[var(--mute)]">None. Every check passed.</p>}
      <ul className="space-y-2.5">
        {fs.map((f, i) => (
          <li key={i} className="text-[13.5px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={SEVERITY_TONE[f.severity] ?? "slate"}>{f.severity}</Badge>
              <span className="mono">{f.check}</span>
              {f.turn != null && <a href={`#turn-${f.turn}`} className="inline-block rounded px-1.5 py-1 text-[13px] text-[var(--bF)] hover:bg-[var(--bB)]">turn {f.turn + 1}</a>}
            </div>
            <p className="mt-0.5 text-[var(--ink2)]">{f.detail}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Citations({ chat, gold }: { chat: Chat; gold?: Scenarios["gold"][string] }) {
  const cited = chat.turns.flatMap((t) => t.sources.map((s) => ({ ...s, turn: t.i + 1 })));
  const searches = chat.turns.reduce((a, t) => a + (t.state?.kb?.searches ?? 0), 0);
  const paged = gold?.filter((g) => g.page) ?? [];
  if (!cited.length && !paged.length && !searches) return null;
  return (
    <Card title="Knowledge base">
      <p className="text-[13px] text-[var(--mute)]">{searches ? `${searches} KB searches recorded. ` : ""}{cited.length} source chips shown to the customer.</p>
      {paged.length > 0 && (
        <>
          <div className="mt-3 text-[13px] font-medium">Gold passages for this journey</div>
          <ul className="mt-1 space-y-1 text-[13px]">
            {paged.map((g, i) => (
              <li key={i}><span className="mono">{g.doc_id} p{g.page}</span> <span className="text-[var(--ink2)]">{g.fact}</span></li>
            ))}
          </ul>
        </>
      )}
      {cited.length > 0 && (
        <>
          <div className="mt-3 text-[13px] font-medium">Cited</div>
          <ul className="mt-1 space-y-1 text-[13px]">
            {cited.map((s, i) => (
              <li key={i}><a href={`#turn-${s.turn - 1}`} className="inline-block py-1 text-[var(--bF)] hover:underline">turn {s.turn}</a> {s.product} · {s.doc} p{String(s.page ?? "?")}</li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function Backend({ chat }: { chat: Chat }) {
  return (
    <Card title="Backend records after the chat">
      {!chat.backend_checked && <p className="text-[13.5px] text-[var(--mute)]">This run did not read the backend.</p>}
      {chat.backend_checked && !chat.applications.length && <p className="text-[13.5px] text-[var(--mute)]">No application for this chat.</p>}
      <ul className="space-y-3">
        {chat.applications.map((a) => (
          <li key={a.id} className="text-[13.5px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mono">{a.id}</span>
              <Badge>{a.status}</Badge>
              {a.engine_verdict && <Badge tone={a.engine_verdict === "approve" ? "green" : a.engine_verdict === "decline" ? "red" : "amber"}>{a.engine_verdict}</Badge>}
            </div>
            <div className="text-[var(--ink2)]">{a.product} · cover {inr(a.sum_assured)} · {a.term} yrs · premium {inr(a.premium)} · version {a.version}, confirmed {a.confirmed_version ?? "–"}</div>
            {Object.keys(a.fields).length > 0 && (
              <details className="mt-1">
                <summary className="cursor-pointer py-1.5 text-[13px] text-[var(--mute)]">Saved fields ({Object.keys(a.fields).length})</summary>
                <dl className="mt-1 grid grid-cols-[110px_1fr] gap-x-2 text-[12.5px]">
                  {Object.entries(a.fields).map(([k, v]) => (
                    <Fragment key={k}><dt className="text-[var(--mute)]">{k}</dt><dd className="m-0 break-words">{String(v)}</dd></Fragment>
                  ))}
                </dl>
              </details>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Every customer and agent message with what the backend did for it: state, tools, KB, guards, cards, time. */
function Trace({ chat, findings }: { chat: Chat; findings: Finding[] }) {
  const byTurn = new Map<number, Finding[]>();
  findings.forEach((f) => f.turn != null && byTurn.set(f.turn, [...(byTurn.get(f.turn) ?? []), f]));
  const tok = chat.turns.reduce((a, t) => a + t.usage.input + t.usage.output, 0);
  const flagged = (t: Turn) => (byTurn.get(t.i)?.length ?? 0) > 0 || !!t.state?.guards?.length || t.tools.some((c) => !c.ok) || !!t.error;
  const nFlagged = chat.turns.filter(flagged).length;
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  return (
    <Card
      title="Conversation trace"
      actions={
        <div className="seg" role="group" aria-label="Turns shown">
          <button className={!onlyFlagged ? "on" : ""} aria-pressed={!onlyFlagged} onClick={() => setOnlyFlagged(false)}>All {chat.turns.length} turns</button>
          <button className={onlyFlagged ? "on" : ""} aria-pressed={onlyFlagged} onClick={() => setOnlyFlagged(true)} disabled={!nFlagged}>With findings or guards {nFlagged}</button>
        </div>
      }
    >
      <p className="mb-4 text-[13.5px] text-[var(--mute)]">{LANGS[chat.lang] ?? chat.lang} · started {dateTime(chat.started_at)} · {Math.round(tok / 1000)}k Disha tokens. Turns with a critical or major finding are outlined in red.</p>
      <ol className="space-y-4">
        {chat.turns.filter((t) => !onlyFlagged || flagged(t)).map((t) => <TurnView key={t.i} t={t} findings={byTurn.get(t.i) ?? []} />)}
        {chat.goodbye && (
          <li className="flex justify-end"><div className="max-w-[80%] rounded-2xl bg-[var(--brand)] px-3.5 py-2 text-[14px] text-white">{chat.goodbye}<div className="mt-0.5 text-[13px] text-white/85">Customer’s last message (no reply needed)</div></div></li>
        )}
      </ol>
    </Card>
  );
}

function TurnView({ t, findings }: { t: Turn; findings: Finding[] }) {
  const st = t.state;
  const moved = st && st.before !== st.after;
  const bad = findings.some((f) => f.severity === "critical" || f.severity === "major");
  return (
    <li id={`turn-${t.i}`} className={cn("scroll-mt-4", bad && "rounded-2xl border border-[var(--rF)]/40 bg-[#fdf6f5] p-3")}>
      <div className="mb-1 flex items-center gap-2 text-[13px] text-[var(--mute)]">
        <span className="font-medium text-[var(--ink2)]">Turn {t.i + 1}</span>
        {t.ui_event && <Badge>{t.ui_event.replace(/_/g, " ")}</Badge>}
        {t.sim_action && <span>customer {t.sim_action.replace(/_/g, " ")}</span>}
      </div>
      {t.user_text && (
        <div className="flex justify-end">
          <div className="max-w-[min(80%,68ch)] rounded-2xl bg-[var(--brand)] px-3.5 py-2 text-[14px] whitespace-pre-wrap text-white">
            {t.user_text}
            {t.sim_note && <div className="mt-0.5 text-[13px] text-white/85">Simulator’s note: {t.sim_note}</div>}
          </div>
        </div>
      )}
      <div className="my-2 rounded-xl border border-dashed border-[var(--line2)] bg-[var(--soft2)] px-3 py-2 text-[13px]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--ink2)]">
          {st && (
            <span>
              Stage <b className="mono text-[12.5px]!">{st.before}</b>
              {moved && <> → <b className="mono text-[12.5px]!">{st.after}</b></>} {STAGE_NAMES[st.after ?? ""] ? `(${STAGE_NAMES[st.after ?? ""]})` : ""}
            </span>
          )}
          {st?.agent_path && <span>{st.agent_path === "deterministic" ? "Handled in code (no model call)" : `Model: ${st.model ?? st.agent_path}`}</span>}
          {t.latency_ms != null && <span>{(t.latency_ms / 1000).toFixed(1)} s</span>}
          {t.usage.input > 0 && <span>{Math.round(t.usage.input / 1000)}k in ({Math.round(t.usage.cached / 1000)}k cached) / {t.usage.output} out</span>}
          {st?.kb && (st.kb.searches || st.kb.cited?.length) ? <span>KB: {st.kb.searches ?? 0} searches, {st.kb.offered?.length ?? 0} passages offered, {st.kb.cited?.length ?? 0} cited</span> : null}
        </div>
        {!!st?.guards?.length && (
          <div className="mt-1.5 space-y-0.5">
            {st.guards.map((g, i) => (
              <div key={i} className="flex items-start gap-1.5 text-[var(--aF)]">
                <ShieldAlert className="mt-0.5 size-3.5 flex-none" aria-hidden />
                <span><b className="mono text-[12.5px]!">{g.guard}</b>{g.detail ? `: ${g.detail}` : ""}</span>
              </div>
            ))}
          </div>
        )}
        {t.tools.length > 0 && (
          <div className="mt-1.5 space-y-1">
            {t.tools.map((c, i) => (
              <details key={i} className={cn("rounded-lg border bg-white px-2 py-1", c.ok ? "border-[var(--line)]" : "border-[var(--rB)]")}>
                <summary className="flex min-h-7 cursor-pointer items-center gap-1.5">
                  <Wrench className="size-3.5 text-[var(--mute)]" aria-hidden />
                  <span className="mono">{c.name}</span>
                  {c.name !== "_ui_event" && <span className="truncate text-[var(--mute)]">{brief(c.args)}</span>}
                  {!c.ok && <Badge tone="red">error</Badge>}
                </summary>
                <pre className="mt-1 max-h-72 overflow-auto text-[12.5px] whitespace-pre-wrap text-[var(--ink2)]">args: {JSON.stringify(c.args, null, 1)}{"\n"}result: {JSON.stringify(c.result, null, 1)}</pre>
              </details>
            ))}
          </div>
        )}
      </div>
      {(t.assistant_text || t.widgets.length > 0 || t.error) && (
        <div className="flex justify-start">
          <div className="max-w-[min(85%,72ch)] rounded-2xl border border-[var(--line)] bg-white px-3.5 py-2 text-[14px]">
            {t.assistant_text && <p className="whitespace-pre-wrap">{t.assistant_text.replace(/\*\*/g, "")}</p>}
            {t.widget_detail.length > 0 && (
              <div className="mt-1.5 space-y-1">
                {t.widget_detail.map((w, i) => <div key={i} className="rounded-lg bg-[var(--soft)] px-2 py-1 text-[13px] text-[var(--ink2)]">Card: {w}</div>)}
              </div>
            )}
            {t.sources.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {t.sources.map((s, i) => <Badge key={i} tone="blue">{s.product} · {s.doc} p{String(s.page ?? "?")}</Badge>)}
              </div>
            )}
            {t.error && <p className="mt-1 text-[13px] text-[var(--rF)]">Error: {t.error}</p>}
          </div>
        </div>
      )}
      {findings.length > 0 && (
        <div className="mt-1.5 space-y-1">
          {findings.map((f, i) => (
            <div key={i} className="flex items-start gap-1.5 text-[13px]">
              <Badge tone={SEVERITY_TONE[f.severity] ?? "slate"}>{f.severity}</Badge>
              <span><span className="mono">{f.check}</span>: {f.detail}</span>
            </div>
          ))}
        </div>
      )}
    </li>
  );
}

function brief(v: unknown): string {
  if (!v || typeof v !== "object") return "";
  const s = Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k}=${typeof x === "object" ? JSON.stringify(x) : String(x)}`).join(", ");
  return s.length > 90 ? `${s.slice(0, 90)}…` : s;
}
