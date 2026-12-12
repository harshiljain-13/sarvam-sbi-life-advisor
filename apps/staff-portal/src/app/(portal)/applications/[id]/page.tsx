"use client";

import { AlertTriangle, Check, ChevronLeft, ChevronRight, Clock, FileText, MessageSquare, MessageSquareReply, Sparkles } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, errorText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { docRows, evidence, firstName, isMismatch, fixes, gapText, gauge, reasonFor, ruleField, type Fix, type Src } from "@/lib/caseModel";
import { ago, ageFrom, dateOnly, dateTime, inr, inrExact, LANGS, slaLeft } from "@/lib/format";
import { avatarColor, initials } from "@/lib/people";
import type { AiSummary, Detail, TraceItem } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { AiBadge, DecisionRail, defaultDraft, type Draft } from "@/components/case/DecisionRail";
import { EvidenceDrawer } from "@/components/case/Evidence";
import { Button, ErrorNote, inputCls, Skeleton, StatusBadge, useToast, VerdictBadge } from "@/components/ui";

// The case file is laid out in the order an underwriter works:
// 1 orient (header: who, what they asked for, how urgent, sources)
// 2 why it is here (each flag: by how much, the evidence, ways to resolve)
// 3 can the inputs be trusted (documents against the form, exceptions first)
// 4 everything else on the application (folded, a summary line per group)
// 5 decide (right rail, always visible, submit pinned)

const clean = (s: string) => s.replace(/ \(synthetic\)/, "");

export default function CasePage() {
  const { id } = useParams<{ id: string }>();
  const { data: d, error, loading, reload } = useApi<Detail>(`/v1/staff/applications/${id}`, { poll: 30000 });
  if (error && !d)
    return (
      <div className="wrap">
        <ErrorNote text={error} onRetry={reload} />
      </div>
    );
  if (loading && !d)
    return (
      <div className="wrap space-y-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-[480px]" />
      </div>
    );
  if (!d) return null;
  return <CaseView key={d.id} d={d} reload={reload} />;
}

function CaseView({ d, reload }: { d: Detail; reload: () => void }) {
  const router = useRouter();
  const { user } = useAuth();
  const push = useToast();
  const [src, setSrc] = useState<Src | null>(null);
  const [nav, setNav] = useState<{ ids: string[]; i: number }>({ ids: [], i: -1 });
  const fired = useMemo(() => d.assessment?.trace.filter((t) => t.fired) ?? [], [d.assessment]);
  const first = fired[0];
  const [draft, setDraftState] = useState<Draft>(() => defaultDraft(d, reasonFor(first), first ? fixes(d, first).find((f) => f.item)?.item : undefined));
  const setDraft = (f: (x: Draft) => Draft) => setDraftState(f);

  useEffect(() => {
    try {
      const ids: string[] = JSON.parse(sessionStorage.getItem("uw_queue_ids") ?? "[]");
      // Prev/next follow the queue as last filtered.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNav({ ids, i: ids.indexOf(d.id) });
    } catch {}
  }, [d.id]);
  const prev = nav.i > 0 ? nav.ids[nav.i - 1] : undefined;
  const next = nav.i >= 0 && nav.i < nav.ids.length - 1 ? nav.ids[nav.i + 1] : undefined;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(el.tagName) || document.querySelector(".drawer")) return;
      if (e.key === "j" && next) router.push(`/applications/${next}`);
      if (e.key === "k" && prev) router.push(`/applications/${prev}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, router]);

  const f = d.fields;
  const age = ageFrom(f.dob ?? d.customer_full.dob);
  const open = d.status === "underwriting_done" || d.status === "in_review";
  const decided = d.status === "approved" || d.status === "rejected";
  const mine = !!user && d.assignee?.id === user.id && open;
  const sla = slaLeft(d.sla_due);
  const income = Number(d.assessment?.features.annual_income ?? f.annualIncome);

  const pickFix = (x: Fix) =>
    setDraft((s) => ({
      ...s,
      act: x.act,
      reason: x.reason ?? s.reason,
      items: x.item ? (s.act === "request_info" && s.items.includes(x.item) ? s.items : [...(s.act === "request_info" ? s.items : []), x.item]) : s.items,
    }));

  const onCite = (source: string) => {
    if (source.startsWith("rule:")) document.getElementById(`t-${source.slice(5)}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    else if (source.startsWith("document:")) {
      const key = source.slice(9);
      const doc = d.documents.find((x) => x.extracted.some((e) => e.key === key)) ?? d.documents[0];
      setSrc(doc ? `doc:${doc.id}` : "form");
    } else if (source === "chat") setSrc("chat");
    else setSrc("form");
  };

  return (
    <div className="cv">
      <header className="ch2">
        <div className="ctop">
          <div className="cwho">
            <h1 className="t">{d.customer}</h1>
            <p className="meta">
              {[age != null && `${age}`, f.gender, f.occupation, f.city].filter(Boolean).join(" · ")} · <span title="Customer's language">{LANGS[d.lang] ?? d.lang}</span>
            </p>
          </div>
          <div className="nav">
            {nav.i >= 0 && (
              <span className="mute sm">
                {nav.i + 1} of {nav.ids.length}
              </span>
            )}
            <Link className={`pill sm ico${prev ? "" : " pointer-events-none opacity-40"}`} href={prev ? `/applications/${prev}` : "#"} aria-label="Previous case (K)" aria-disabled={!prev}>
              <ChevronLeft />
            </Link>
            <Link className={`pill sm ico${next ? "" : " pointer-events-none opacity-40"}`} href={next ? `/applications/${next}` : "#"} aria-label="Next case (J)" aria-disabled={!next}>
              <ChevronRight />
            </Link>
          </div>
        </div>
        <div className="cstat">
          <StatusBadge status={d.status} />
          {open && d.sla_due && (
            <span className={`tag ${sla.breached ? "r" : sla.soon ? "a" : ""}`}>
              <Clock aria-hidden />
              SLA {sla.text}
            </span>
          )}
          <span className="mono mute sm">{d.id}</span>
          <span className="mute sm">Applied in chat {ago(d.submitted_at)}</span>
          <span className="grow" />
          {d.assignee ? (
            <span className="owner">
              <span className="av sm" style={{ background: avatarColor(d.assignee.id) }} aria-hidden>
                {initials(d.assignee.name)}
              </span>
              {d.assignee.id === user?.id ? "You" : d.assignee.name}
            </span>
          ) : (
            <span className="mute sm">Unassigned</span>
          )}
        </div>
        <div className="frow2">
          <dl className="facts">
            <div>
              <dt>Plan</dt>
              <dd>{d.product}</dd>
            </div>
            <div>
              <dt>Cover</dt>
              <dd>{inr(d.sum_assured)}</dd>
            </div>
            <div>
              <dt>Term</dt>
              <dd>{d.term} years</dd>
            </div>
            <div>
              <dt>Premium</dt>
              <dd>
                {inrExact(d.premium)}
                <small> /yr</small>
              </dd>
            </div>
            <div>
              <dt>Income</dt>
              <dd>
                {inr(income)}
                <small> /yr</small>
              </dd>
            </div>
          </dl>
          <div className="srcs">
            <span className="mute sm">Sources</span>
            <button className="src" onClick={() => setSrc("form")}>
              <FileText aria-hidden />
              Proposal form
            </button>
            {d.documents.map((x) => (
              <button key={x.id} className="src" onClick={() => setSrc(`doc:${x.id}`)}>
                <FileText aria-hidden />
                {clean(x.label)}
              </button>
            ))}
            <button className="src" onClick={() => setSrc("chat")}>
              <MessageSquare aria-hidden />
              Chat <span className="mute">{d.transcript.length}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="cbody">
        <div className="cvm">
          {d.info_request?.answered_at && open && (
            <section className="sec">
              <div className="callout">
                <MessageSquareReply aria-hidden />
                <div>
                  <b>
                    {firstName(d)} replied {ago(d.info_request.answered_at)}
                  </b>
                  {d.info_request.kind === "counter_offer" && d.info_request.offer ? (
                    d.info_request.offer_response === "declined" ? (
                      <> and declined the offer of {inr(d.info_request.offer.sum_assured)}. They want the original cover decided.</>
                    ) : (
                      <> and accepted the offer of {inr(d.info_request.offer.sum_assured)}.</>
                    )
                  ) : (
                    <>
                      {" "}
                      to your request for {d.info_request.items.map((i) => (d.info_items[i] ?? i).toLowerCase()).join(", ")}.
                    </>
                  )}
                  {d.info_request.reply && <p className="ink2" style={{ margin: "6px 0 0" }}>&ldquo;{d.info_request.reply}&rdquo;</p>}
                </div>
              </div>
            </section>
          )}
          <ChangeRequestsSection d={d} canResolve={!!user && (d.assignee?.id === user.id || user.role === "admin")} reload={reload} />
          <SummarySection d={d} onCite={onCite} />
          <FlagsSection d={d} fired={fired} mine={mine} decided={decided} draft={draft} onFix={pickFix} onSrc={setSrc} reload={reload} push={push} />
          <TrustSection d={d} onSrc={setSrc} />
          <DetailsSection d={d} fired={fired} onSrc={setSrc} />
          <ActivitySection d={d} />
        </div>
        <DecisionRail d={d} draft={draft} setDraft={setDraft} onDone={reload} next={next} />
      </div>
      {mine && (
        <a className="decbar pill blk" href="#decision">
          Decide on this case
        </a>
      )}
      <EvidenceDrawer d={d} src={src} onSrc={setSrc} onClose={() => setSrc(null)} />
    </div>
  );
}

// --- 1b AI summary ----------------------------------------------------------------------------------

function SummarySection({ d, onCite }: { d: Detail; onCite: (s: string) => void }) {
  const [out, setOut] = useState<AiSummary | null>(d.ai_summary?.output ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ output: AiSummary }>(`/v1/staff/applications/${d.id}/ai/summary`, { method: "POST" });
      setOut(r.output);
    } catch (e) {
      setErr(`The assistant didn't respond: ${errorText(e)}. The rest of the case still works.`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="sec ai2" aria-labelledby="sum-h">
      <div className="sh">
        <h2 id="sum-h">Summary</h2>
        {out && <AiBadge />}
      </div>
      {out ? (
        <>
          <p>
            {out.bullets.map((b, n) => (
              <span key={n}>
                {b.text}
                <button className="cite" onClick={() => onCite(b.source)} aria-label={`Source ${n + 1}: ${b.source}`} title={b.source}>
                  {n + 1}
                </button>{" "}
              </span>
            ))}
          </p>
          {out.questions.length > 0 && (
            <details className="fold">
              <summary>
                <ChevronRight className="chev" aria-hidden />
                Questions worth asking
                <span className="mute sm">{out.questions.length}</span>
              </summary>
              <ul style={{ padding: "10px 14px 12px 32px", margin: 0 }}>
                {out.questions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        <>
          <p>
            {factSummary(d).map(([text, source], n) => (
              <span key={n}>
                {text}
                <button className="cite" onClick={() => onCite(source)} aria-label={`Source ${n + 1}`}>
                  {n + 1}
                </button>{" "}
              </span>
            ))}
          </p>
          <div className="row">
            <span className="mute sm">Written from the case data. The AI brief adds questions worth asking.</span>
            <Button size="sm" onClick={run} loading={busy}>
              <Sparkles aria-hidden />
              Write an AI brief
            </Button>
          </div>
        </>
      )}
      {err && <ErrorNote text={err} onRetry={run} />}
    </section>
  );
}

/** A plain, code-written orientation used until an AI brief exists: what they want, what fired, whether income is backed. */
function factSummary(d: Detail): [string, string][] {
  const name = firstName(d);
  const fired = d.assessment?.trace.filter((t) => t.fired) ?? [];
  const out: [string, string][] = [[`${name} wants ${inr(d.sum_assured)} of cover for ${d.term} years on ${d.product}.`, "field:sum_assured"]];
  if (fired.length) {
    const lc = (t: string) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);
    out.push([`${fired.length === 1 ? "One check is" : `${fired.length} checks are`} flagged: ${fired.map((t) => lc((t.reason ?? t.name).replace(/\.$/, ""))).join("; ")}.`, `rule:${fired[0].id}`]);
  } else out.push([`Every check passed on rules v${d.assessment?.ruleset_version ?? "-"}.`, "rule:"]);
  const inc = d.documents.flatMap((x) => x.extracted).find((x) => x.key === "annualIncome");
  if (!inc) out.push(["No income document was uploaded; income is as typed.", "field:annualIncome"]);
  else if (isMismatch(inc)) out.push(["The income document disagrees with the income typed in chat.", "document:annualIncome"]);
  else out.push([`Income is backed by the uploaded document, read at ${Math.round(inc.confidence * 100)}% confidence.`, "document:annualIncome"]);
  return out;
}

// --- 2 Why it is here ---------------------------------------------------------------------------

const LEDE = { approve: "The engine would approve; a person still signs off.", refer: "The engine cannot settle it, so it is referred to you.", decline: "The engine would decline; a person confirms before anyone is told." };

function FlagsSection({
  d,
  fired,
  mine,
  decided,
  draft,
  onFix,
  onSrc,
  reload,
  push,
}: {
  d: Detail;
  fired: TraceItem[];
  mine: boolean;
  decided: boolean;
  draft: Draft;
  onFix: (f: Fix) => void;
  onSrc: (s: Src) => void;
  reload: () => void;
  push: ReturnType<typeof useToast>;
}) {
  const [busy, setBusy] = useState(false);
  const a = d.assessment;
  if (!a) return null;
  const passed = a.trace.filter((t) => !t.fired);
  const lp = d.live_preview;
  const head = fired.length ? `${fired.length === 1 ? "1 check" : `${fired.length} checks`} flagged on rules v${a.ruleset_version}` : `Nothing flagged on rules v${a.ruleset_version}`;
  const reassess = async () => {
    setBusy(true);
    try {
      const r = await api<{ verdict: string; ruleset_version: number }>(`/v1/staff/applications/${d.id}/reassess`, { method: "POST" });
      push(`Re-assessed on rules v${r.ruleset_version}: ${r.verdict}.`);
      reload();
    } catch (e) {
      push(errorText(e), "err");
    } finally {
      setBusy(false);
    }
  };
  const sel = (x: Fix) => draft.act === x.act && (!x.item || draft.items.includes(x.item)) && (!x.reason || draft.reason === x.reason);
  return (
    <section className="sec" id="flags" aria-labelledby="fl-h">
      <div className="sh">
        <h2 id="fl-h">{decided ? "What the engine found" : "Why it is on your desk"}</h2>
        <span className="eng">
          Engine: <VerdictBadge verdict={a.verdict} />
        </span>
      </div>
      <p className="lede">
        {head}. {LEDE[a.verdict]}
      </p>
      {lp && !decided && (
        <div className="drift">
          <AlertTriangle aria-hidden />
          <div>
            <b>
              Live rules v{lp.ruleset_version} would give {lp.verdict}.
            </b>{" "}
            {[...lp.stopped.map((x) => `${x} no longer fires`), ...lp.started.map((x) => `${x} now fires`)].join("; ")}.
            <div style={{ marginTop: 8 }}>
              <Button size="sm" onClick={reassess} loading={busy}>
                Re-assess on v{lp.ruleset_version}
              </Button>
            </div>
          </div>
        </div>
      )}
      {fired.map((t) => {
        const g = gauge(t);
        const gap = gapText(d, t);
        const fx = mine ? fixes(d, t) : [];
        return (
          <article key={t.id} className={`flag ${t.outcome}`} id={`t-${t.id}`}>
            <div className="fh">
              <h3>{t.reason ?? t.name}</h3>
              <VerdictBadge verdict={t.outcome} />
            </div>
            {g && <Gauge g={g} />}
            {gap && <p className="gap">{gap}</p>}
            <div className="evs">
              {evidence(d, t).map((e, i) =>
                "quote" in e ? (
                  <blockquote key={i} className="evq">
                    <p lang={d.lang === "hinglish" ? "en" : d.lang}>{e.quote}</p>
                    {e.en && d.lang !== "en" && <p className="gl">{e.en}</p>}
                    <button className="src sm" onClick={() => onSrc("chat")}>
                      <MessageSquare aria-hidden />
                      {e.lab}
                    </button>
                  </blockquote>
                ) : (
                  <div key={i} className="evr">
                    <span className="k">{e.k}</span>
                    <span className="v">{e.v}</span>
                    <button className="src sm" onClick={() => onSrc(e.src)}>
                      <FileText aria-hidden />
                      {e.lab}
                    </button>
                  </div>
                ),
              )}
            </div>
            {fx.length > 0 && (
              <div className="fx">
                <span className="mute sm">Ways to resolve</span>
                {fx.map((x) => (
                  <button key={x.label} className={`pill sm${sel(x) ? " sel" : ""}`} aria-pressed={sel(x)} onClick={() => onFix(x)}>
                    {x.label}
                  </button>
                ))}
              </div>
            )}
            <details className="rid">
              <summary>
                <ChevronRight className="chev" aria-hidden />
                Rule {t.id}
              </summary>
              <p className="mute sm">
                {t.name}. Outcome: {t.outcome}. Matched {t.match === "all" ? "all of" : "any of"}:{" "}
                {t.conditions.map((c, i) => (
                  <span key={i}>
                    {i > 0 && ", "}
                    <span className="mono">
                      {c.field} {c.op} {String(c.value)}
                    </span>{" "}
                    (actual {typeof c.actual === "number" ? Math.round(c.actual * 100) / 100 : String(c.actual)}
                    {c.matched ? ", matched" : ""})
                  </span>
                ))}
                .
              </p>
            </details>
          </article>
        );
      })}
      <details className="passed">
        <summary>
          <ChevronRight className="chev" aria-hidden />
          {passed.length} other checks passed
        </summary>
        <ul>
          {passed.map((t) => (
            <li key={t.id}>
              <span className="ok">
                <Check aria-hidden />
              </span>
              {t.name}
              <span className="mono mute">{t.id}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function Gauge({ g }: { g: NonNullable<ReturnType<typeof gauge>> }) {
  const hi = Math.max(g.value, g.limit) * 1.3 || 1;
  const pv = Math.min(100, (g.value / hi) * 100);
  const pl = (g.limit / hi) * 100;
  return (
    <div className={`gauge${g.low ? " low" : ""}`} role="img" aria-label={`${g.value}${g.unit} against a ${g.low ? "minimum" : "limit"} of ${g.limit}${g.unit}`}>
      <div className="bar">
        <i style={{ width: `${pv}%` }} />
        <b style={{ left: `${pl}%` }} />
      </div>
      <div className="mlab">
        <span className="lim" style={{ left: `${pl}%` }}>
          {g.low ? "Needs" : "Limit"} {g.limit}
          {g.unit}
        </span>
        <span className="mv" style={{ left: `${pv}%` }}>
          {g.value}
          {g.unit}
        </span>
      </div>
    </div>
  );
}

// --- 3 Can you trust the inputs? -------------------------------------------------------------------

function TrustSection({ d, onSrc }: { d: Detail; onSrc: (s: Src) => void }) {
  const rows = docRows(d);
  if (!rows.length)
    return (
      <section className="sec" aria-labelledby="tr-h">
        <div className="sh">
          <h2 id="tr-h">Can you trust the inputs?</h2>
        </div>
        <p className="warn">
          <AlertTriangle aria-hidden />
          <span>No documents were uploaded. Everything on this case is what the customer typed.</span>
        </p>
      </section>
    );
  const bad = rows.filter((r) => r.mismatch || r.low);
  const low = rows.reduce((m, r) => (r.x.confidence < m.x.confidence ? r : m));
  const sorted = [...bad, ...rows.filter((r) => !bad.includes(r))];
  return (
    <section className="sec" aria-labelledby="tr-h">
      <div className="sh">
        <h2 id="tr-h">Can you trust the inputs?</h2>
      </div>
      <details className={`fold${bad.length ? " warnf" : ""}`} open={bad.length > 0}>
        <summary>
          <ChevronRight className="chev" aria-hidden />
          <span className={bad.length ? "bad" : "okt"}>
            {bad.length ? <AlertTriangle aria-hidden /> : <Check aria-hidden />}
            {bad.length ? `${bad.length} of ${rows.length} fields need a look` : `All ${rows.length} fields on ${d.documents.length} documents match the form`}
          </span>
          <span className="mute sm">
            Lowest confidence {Math.round(low.x.confidence * 100)}%, {low.x.label.toLowerCase()} on the {clean(low.doc.label).toLowerCase()}
          </span>
        </summary>
        <div className="scroll">
          <table className="tb stack">
            <thead>
              <tr>
                <th>Field</th>
                <th>Document</th>
                <th>On the document</th>
                <th>Customer typed</th>
                <th className="num">Read at</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={`${r.doc.id}-${r.x.key}`} className={r.mismatch || r.low ? "hl" : ""}>
                  <td data-l="Field">{r.x.label}</td>
                  <td data-l="Document">
                    <button className="lnk" onClick={() => onSrc(`doc:${r.doc.id}`)}>
                      {clean(r.doc.label)}
                    </button>
                  </td>
                  <td data-l="On the document">{r.x.key === "annualIncome" ? inrExact(r.x.value) : r.x.value}</td>
                  <td data-l="Customer typed">{(() => { const v = r.x.customer_value ?? d.fields[r.x.key]; return v ? (r.x.key === "annualIncome" ? inrExact(v) : v) : "-"; })()}</td>
                  <td data-l="Read at" className="num">
                    {r.mismatch ? <span className="tag r">Mismatch</span> : r.low ? <span className="tag a">Low</span> : null} {Math.round(r.x.confidence * 100)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

// --- 4 The rest of the application -----------------------------------------------------------------

function Group({ title, line, rows, open }: { title: string; line: string; rows: [string, React.ReactNode][]; open: boolean }) {
  return (
    <details className="fold grp" open={open}>
      <summary>
        <ChevronRight className="chev" aria-hidden />
        <b>{title}</b>
        <span className="mute sm">{line}</span>
      </summary>
      <dl className="kv">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v || "-"}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function DetailsSection({ d, fired, onSrc }: { d: Detail; fired: TraceItem[]; onSrc: (s: Src) => void }) {
  const f = d.fields;
  const feats = d.assessment?.features ?? {};
  const fs = fired.map(ruleField);
  const age = ageFrom(f.dob ?? d.customer_full.dob);
  const cond = [f.conditions, f.conditionsOther].filter(Boolean).join(": ");
  const noCond = !cond || /^(none|कोई नहीं|no)$/i.test(cond.trim());
  const has = (...k: string[]) => fs.some((x) => k.some((y) => x.includes(y)));
  return (
    <section className="sec" aria-labelledby="ap-h">
      <div className="sh">
        <h2 id="ap-h">Application</h2>
        <button className="lnk" onClick={() => onSrc("form")}>
          Open the proposal form
        </button>
      </div>
      <Group
        title="Life assured"
        line={[age != null && `${age}`, f.gender?.toLowerCase(), f.city].filter(Boolean).join(", ")}
        open={has("age_", "dob")}
        rows={[
          ["Name", f.fullName ?? d.customer],
          ["Date of birth", f.dob ? `${dateOnly(f.dob)} (${age})` : ""],
          ["Gender", f.gender],
          ["Marital status", f.maritalStatus],
          ["PAN", f.pan && <span className="mono">{f.pan}</span>],
          ["Mobile", d.customer_full.mobile],
          ["Email", f.email],
          ["Address", [f.addressLine, f.locality, f.city, f.state, f.pincode].filter(Boolean).join(", ")],
        ]}
      />
      <Group
        title="Income and work"
        line={`${f.occupation ?? "-"}, ${inr(Number(feats.annual_income ?? f.annualIncome))} a year, cover ${feats.cover_to_income ?? "-"}× income`}
        open={has("cover_to_income", "premium", "occupation", "doc_", "income")}
        rows={[
          ["Occupation", [f.occupation, f.occupationOther].filter(Boolean).join(": ")],
          ["Employer", f.employer],
          ["Annual income", inrExact(f.annualIncome)],
          ["Existing cover", f.existingCover && f.existingCover !== "0" ? inrExact(f.existingCover) : "None"],
          ["Cover to income", feats.cover_to_income != null ? `${feats.cover_to_income}×` : ""],
          ["Premium to income", feats.premium_to_income_pct != null ? `${feats.premium_to_income_pct}%` : ""],
        ]}
      />
      <Group
        title="Health and lifestyle"
        line={`BMI ${feats.bmi ?? "-"}, ${noCond ? "no conditions disclosed" : cond}, ${feats.smoker ? "smoker" : "non-smoker"}`}
        open={has("has_", "bmi", "condition", "height")}
        rows={[
          ["Height, weight", `${f.height ?? "-"} cm, ${f.weight ?? "-"} kg`],
          ["BMI", String(feats.bmi ?? "")],
          ["Conditions", noCond ? "None disclosed" : cond],
          ["Tobacco", feats.smoker ? "Yes" : "No"],
          ["Alcohol", f.alcohol],
        ]}
      />
      <Group
        title="Cover, nominee and consent"
        line={`${f.nomineeName ?? "No nominee"}${f.nomineeRelation ? ` (${f.nomineeRelation.toLowerCase()})` : ""}, ${d.confirmed_version ? `consent v${d.confirmed_version} confirmed` : "consent not confirmed"}`}
        open={false}
        rows={[
          ["Plan", d.product],
          ["Sum assured", inrExact(d.sum_assured)],
          ["Term", `${d.term} years`],
          ["Premium", `${inrExact(d.premium)} a year`],
          ["Riders", d.riders.length ? d.riders.join(", ") : "None"],
          ["Nominee", [f.nomineeName, f.nomineeRelation && `(${f.nomineeRelation})`].filter(Boolean).join(" ")],
          ["Nominee DOB", f.nomineeDob ? dateOnly(f.nomineeDob) : ""],
          ...(f.appointeeName ? [["Appointee", `${f.appointeeName} (${f.appointeeRelation ?? "-"})`] as [string, string]] : []),
          ["Consent", d.confirmed_version ? `Version ${d.confirmed_version}, confirmed in chat` : "Not confirmed"],
        ]}
      />
    </section>
  );
}

// --- Activity ----------------------------------------------------------------------------------------

const EVENT: Record<string, string> = {
  "application.created": "Application created in chat",
  "application.draft_created": "Application created in chat",
  "application.confirmed": "Confirmed by the customer",
  "document.uploaded": "Document uploaded",
  "decision.approved": "Approved",
  "decision.rejected": "Declined",
  "decision.info_requested": "Asked the customer for information",
  "customer.info_provided": "Customer replied",
  "customer.offer_accepted": "Customer accepted the lower cover",
  "customer.offer_declined": "Customer declined the lower cover",
  "customer.notified": "Customer notified in chat, SMS and WhatsApp",
  "application.submitted": "Submitted by the customer",
  "underwriting.assessed": "Assessed by the rules engine",
  "assessment.rerun": "Re-assessed on new rules",
  "application.picked_up": "Picked up",
  "application.reassigned": "Reassigned",
  "decision.approve": "Approved",
  "decision.reject": "Declined",
  "decision.request_info": "Asked the customer for information",
  "decision.offer_made": "Offered a lower cover",
  "decision.override": "Went against the engine",
  "application.terms_changed": "Cover changed to the accepted offer",
  "application.info_answered": "Customer replied",
  "customer.info_provided": "Customer replied",
  "customer.offer_accepted": "Customer accepted the lower cover",
  "customer.offer_declined": "Customer declined the lower cover",
  "customer.change_requested": "Customer asked for a change",
  "change_request.resolved": "Change request resolved",
};

const CHANGE_LABEL: Record<string, string> = {
  cover_or_term: "Cover or term", nominee: "Nominee", address_or_email: "Address or email", health: "Health answers",
  occupation: "Occupation", income: "Income", other: "Other",
};

// A verified customer asked in chat to change the submitted application. Nothing on the form changed: the
// underwriter decides what to do (ask for information, decide on the new facts, or ask for a fresh application)
// and records how it was handled. Material changes alter what the rules assessed.
function ChangeRequestsSection({ d, canResolve, reload }: { d: Detail; canResolve: boolean; reload: () => void }) {
  const push = useToast();
  const [text, setText] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  if (!d.change_requests?.length) return null;
  const resolve = async (id: number) => {
    setBusy(id);
    try {
      await api(`/v1/staff/applications/${d.id}/change-requests/${id}/resolve`, { method: "POST", json: { resolution: text[id] ?? "" } });
      push("Change request resolved");
      reload();
    } catch (e) {
      push(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="sec" aria-labelledby="cr-h">
      <div className="sh">
        <h2 id="cr-h">Change requests</h2>
      </div>
      <div className="space-y-2">
        {d.change_requests.map((c) => (
          <div key={c.id} className="callout">
            <AlertTriangle aria-hidden />
            <div style={{ flex: 1 }}>
              <b>
                {firstName(d)} asked to change: {CHANGE_LABEL[c.kind] ?? c.kind}
              </b>{" "}
              <span className="mute sm">· {ago(c.created_at)}</span>
              {c.material && <span className="tag a" style={{ marginLeft: 8 }}>Changes what the rules assessed</span>}
              {c.details && <p className="ink2" style={{ margin: "6px 0 0" }}>&ldquo;{c.details}&rdquo;</p>}
              {c.status === "resolved" ? (
                <p className="mute sm" style={{ margin: "6px 0 0" }}>
                  <Check aria-hidden style={{ display: "inline", width: 14, height: 14 }} /> Resolved by {c.resolved_by}: {c.resolution}
                </p>
              ) : canResolve ? (
                <div className="row" style={{ gap: 8, marginTop: 8 }}>
                  <input
                    className={inputCls}
                    style={{ flex: 1 }}
                    aria-label="How it was handled"
                    placeholder="How it was handled, e.g. asked for a revised proposal"
                    value={text[c.id] ?? ""}
                    onChange={(e) => setText((t) => ({ ...t, [c.id]: e.target.value }))}
                  />
                  <Button size="sm" loading={busy === c.id} disabled={!(text[c.id] ?? "").trim()} onClick={() => resolve(c.id)}>
                    Mark resolved
                  </Button>
                </div>
              ) : (
                <p className="mute sm" style={{ margin: "6px 0 0" }}>Open: the assigned underwriter resolves it.</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function ActivitySection({ d }: { d: Detail }) {
  if (!d.audit.length) return null;
  const last = d.audit[0];
  const label = (e: string) => EVENT[e] ?? e.replace(/[._]/g, " ");
  return (
    <section className="sec" aria-labelledby="ac-h">
      <div className="sh">
        <h2 id="ac-h">Activity</h2>
      </div>
      <details className="fold">
        <summary>
          <ChevronRight className="chev" aria-hidden />
          <span>
            {label(last.event_type)} · {last.actor_name}
          </span>
          <span className="mute sm">
            {ago(last.at)} · {d.audit.length} events
          </span>
        </summary>
        <ol className="tl">
          {d.audit.map((e) => (
            <li key={e.id} className="ev">
              <i />
              <div>
                <b>{label(e.event_type)}</b> <span className="mute">· {e.actor_name} · {dateTime(e.at)}</span>
                <div className="mono mute sm">{e.event_type}</div>
              </div>
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}

