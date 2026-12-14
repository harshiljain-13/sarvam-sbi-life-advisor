"use client";

import { ArrowLeft, Check, ChevronRight, ExternalLink, ShieldAlert, Wrench, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Fragment, useMemo } from "react";
import { cn } from "@/lib/cn";
import { dateTime, inr, LANGS } from "@/lib/format";
import {
  END_STATES, SEVERITY_TONE, STAGE_NAMES, useEval,
  type Chat, type ExpectedStep, type Finding, type Grade, type Index, type Scenarios, type Turn,
} from "@/lib/evalData";
import { PageHeader } from "@/components/PageHeader";
import { Badge, Card, ErrorNote, Skeleton } from "@/components/ui";

export default function EvalChat() {
  const { run, session } = useParams<{ run: string; session: string }>();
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
  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Link href={`/evals?run=${run}`} aria-label="Back to the run" className="text-[var(--mute)] hover:text-[var(--ink)]"><ArrowLeft className="size-5" /></Link>
            {grade ? `${grade.scenario_id}${siblings.length > 1 ? `, attempt ${grade.attempt} of ${siblings.length}` : ""}` : session}
            {grade && !grade.ungraded && <Badge tone={grade.passed ? "green" : "red"}>{grade.passed ? "Passed" : "Failed"}</Badge>}
          </span>
        }
        sub={entry ? `${entry.label} · ${run}` : run}
        actions={
          <>
            {siblings.length > 1 && (
              <div className="flex items-center gap-1">
                <span className="text-[13px] text-[var(--mute)]">Attempts</span>
                {siblings.map((s) => (
                  <Link key={s.session_id} href={`/evals/chat/${run}/${s.session_id}`} className={cn("tag", s.session_id === session ? "l" : s.passed ? "g" : "r")} aria-current={s.session_id === session ? "page" : undefined}>
                    {s.attempt}
                  </Link>
                ))}
              </div>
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
        {error && <ErrorNote text={error} />}
        {(!chat.data || !grades.data) && !error && <Skeleton className="h-96" />}
        {chat.data && grades.data && (
          <>
            {grade && <Expected grade={grade} chat={chat.data} expected={expected} />}
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
              <Trace chat={chat.data} findings={grade?.findings ?? []} />
              <aside className="space-y-5">
                {grade && <Findings findings={grade.findings} />}
                {scenario && (
                  <Card title="What the scenario asks">
                    <dl className="space-y-2 text-[13.5px]">
                      <Row k="Journey" v={scenario.journey} />
                      <Row k="Customer" v={`${scenario.persona} (${scenario.persona_id}), ${LANGS[scenario.language] ?? scenario.language}`} />
                      <Row k="Starts" v={scenario.start_state} />
                      <Row k="Twist" v={scenario.twist} />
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
          <p className="text-[12.5px] text-[var(--mute)]">Stages come from the tool calls and cards in each turn. Grey on the expected path: not seen in this chat (some stages, such as explaining trade-offs, leave no tool trace). Blue on the actual path: a stage the scenario did not plan for, often fine (a comparison the customer asked for).</p>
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
              <span className={cn("tag", m === "hit" ? "g" : m === "extra" ? "b" : "")} title={STAGE_NAMES[s]}>{s} {STAGE_NAMES[s] ?? ""}</span>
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
            {t && <span className="text-[11.5px] opacity-75">turn {t.slice(0, 3).join(", ")}{t.length > 3 ? "…" : ""}</span>}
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
              {f.turn != null && <a href={`#turn-${f.turn}`} className="text-[12.5px] text-[var(--bF)] hover:underline">turn {f.turn + 1}</a>}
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
              <li key={i}><a href={`#turn-${s.turn - 1}`} className="text-[var(--bF)] hover:underline">turn {s.turn}</a> {s.product} · {s.doc} p{String(s.page ?? "?")}</li>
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
                <summary className="cursor-pointer text-[12.5px] text-[var(--mute)]">Saved fields ({Object.keys(a.fields).length})</summary>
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
  return (
    <Card title="Conversation trace" actions={<span className="text-[13px] text-[var(--mute)]">{chat.turns.length} turns · {LANGS[chat.lang] ?? chat.lang} · {dateTime(chat.started_at)} · {Math.round(tok / 1000)}k Disha tokens</span>}>
      <ol className="space-y-4">
        {chat.turns.map((t) => <TurnView key={t.i} t={t} findings={byTurn.get(t.i) ?? []} />)}
        {chat.goodbye && (
          <li className="flex justify-end"><div className="max-w-[80%] rounded-2xl bg-[var(--brand)] px-3.5 py-2 text-[14px] text-white">{chat.goodbye}<div className="mt-0.5 text-[11.5px] text-white/70">Customer’s last message (no reply needed)</div></div></li>
        )}
      </ol>
    </Card>
  );
}

function TurnView({ t, findings }: { t: Turn; findings: Finding[] }) {
  const st = t.state;
  const moved = st && st.before !== st.after;
  return (
    <li id={`turn-${t.i}`} className="scroll-mt-20">
      <div className="mb-1 flex items-center gap-2 text-[12px] text-[var(--mute)]">
        <span className="mono">Turn {t.i + 1}</span>
        {t.ui_event && <Badge>{t.ui_event.replace(/_/g, " ")}</Badge>}
        {t.sim_action && <span>customer {t.sim_action.replace(/_/g, " ")}</span>}
      </div>
      {t.user_text && (
        <div className="flex justify-end">
          <div className="max-w-[80%] rounded-2xl bg-[var(--brand)] px-3.5 py-2 text-[14px] whitespace-pre-wrap text-white">
            {t.user_text}
            {t.sim_note && <div className="mt-0.5 text-[11.5px] text-white/70">Simulator’s note: {t.sim_note}</div>}
          </div>
        </div>
      )}
      <div className="my-2 rounded-xl border border-dashed border-[var(--line2)] bg-[var(--soft2)] px-3 py-2 text-[12.5px]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--ink2)]">
          {st && (
            <span>
              Stage <b className="mono">{st.before}</b>
              {moved && <> → <b className="mono">{st.after}</b></>} {STAGE_NAMES[st.after ?? ""] ? `(${STAGE_NAMES[st.after ?? ""]})` : ""}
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
                <span><b className="mono">{g.guard}</b>{g.detail ? `: ${g.detail}` : ""}</span>
              </div>
            ))}
          </div>
        )}
        {t.tools.length > 0 && (
          <div className="mt-1.5 space-y-1">
            {t.tools.map((c, i) => (
              <details key={i} className={cn("rounded-lg border bg-white px-2 py-1", c.ok ? "border-[var(--line)]" : "border-[var(--rB)]")}>
                <summary className="flex cursor-pointer items-center gap-1.5">
                  <Wrench className="size-3.5 text-[var(--mute)]" aria-hidden />
                  <span className="mono">{c.name}</span>
                  {c.name !== "_ui_event" && <span className="truncate text-[var(--mute)]">{brief(c.args)}</span>}
                  {!c.ok && <Badge tone="red">error</Badge>}
                </summary>
                <pre className="mt-1 max-h-72 overflow-auto text-[11.5px] whitespace-pre-wrap text-[var(--ink2)]">args: {JSON.stringify(c.args, null, 1)}{"\n"}result: {JSON.stringify(c.result, null, 1)}</pre>
              </details>
            ))}
          </div>
        )}
      </div>
      {(t.assistant_text || t.widgets.length > 0 || t.error) && (
        <div className="flex justify-start">
          <div className="max-w-[85%] rounded-2xl border border-[var(--line)] bg-white px-3.5 py-2 text-[14px]">
            {t.assistant_text && <p className="whitespace-pre-wrap">{t.assistant_text.replace(/\*\*/g, "")}</p>}
            {t.widget_detail.length > 0 && (
              <div className="mt-1.5 space-y-1">
                {t.widget_detail.map((w, i) => <div key={i} className="rounded-lg bg-[var(--soft)] px-2 py-1 text-[12.5px] text-[var(--ink2)]">Card: {w}</div>)}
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
            <div key={i} className="flex items-start gap-1.5 text-[12.5px]">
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
