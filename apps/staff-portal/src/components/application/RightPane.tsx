"use client";

import { Check, ChevronDown, ChevronRight, CircleSlash, HelpCircle, Info, MessageCircle, RefreshCw, Smartphone, Sparkles, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { api, errorText, type StaffUser } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { dateTime, LANGS } from "@/lib/format";
import type { AiSummary, Detail, TraceItem } from "@/lib/types";
import { AiLabel, Badge, Button, Card, Dialog, Field, inputCls, textareaCls, useToast, VerdictBadge } from "@/components/ui";

// --- Engine verdict + rule trace -------------------------------------------------------------------

const fmtVal = (v: unknown) => (typeof v === "boolean" ? (v ? "yes" : "no") : v == null ? "missing" : typeof v === "number" ? v.toLocaleString("en-IN") : String(v));

export function TraceRow({ t }: { t: TraceItem }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="py-1.5">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-start gap-2 text-left" aria-expanded={open}>
        {open ? <ChevronDown className="mt-0.5 size-3.5 shrink-0 text-slate-400" /> : <ChevronRight className="mt-0.5 size-3.5 shrink-0 text-slate-400" />}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="font-mono text-[11px] text-slate-500">{t.id}</span>
            {t.fired ? <VerdictBadge verdict={t.outcome} /> : <span className="text-[11px] text-emerald-700">passed</span>}
          </span>
          <span className="block text-[13px] text-slate-800">{t.fired ? t.reason : t.name}</span>
        </span>
      </button>
      {open && (
        <div className="ml-5 mt-1 rounded bg-slate-50 px-2 py-1.5 font-mono text-[11px] text-slate-600">
          <p className="mb-1 font-sans text-[11px] text-slate-500">
            {t.name} · fires when {t.match === "any" ? "any" : "all"} of:
          </p>
          {t.conditions.map((c, i) => (
            <p key={i} className={c.matched ? "text-slate-900" : ""}>
              {c.matched ? "✓" : "·"} {c.field} {c.op} {fmtVal(c.value)} <span className="text-slate-400">(actual {fmtVal(c.actual)})</span>
            </p>
          ))}
        </div>
      )}
    </li>
  );
}

export function VerdictCard({ d }: { d: Detail }) {
  const [showPassed, setShowPassed] = useState(false);
  const a = d.assessment;
  if (!a) return null;
  const fired = a.trace.filter((t) => t.fired);
  const passed = a.trace.filter((t) => !t.fired);
  return (
    <Card
      title="Engine verdict"
      actions={
        <span className="text-[11px] text-slate-500">
          Rules v{a.ruleset_version} · {dateTime(a.created_at)}
        </span>
      }
    >
      <div className="flex items-center gap-2">
        <VerdictBadge verdict={a.verdict} size="lg" />
        <span className="text-[13px] text-slate-600">{a.verdict === "approve" ? "No rule fired." : `${fired.length} rule${fired.length > 1 ? "s" : ""} fired. A human decides every case.`}</span>
      </div>
      {a.ruleset_version !== d.live_ruleset_version && (
        <p className="mt-2 flex items-start gap-1.5 rounded bg-blue-50 px-2 py-1.5 text-xs text-blue-800">
          <Info className="mt-0.5 size-3.5 shrink-0" /> A newer rule set (v{d.live_ruleset_version}) is live. This verdict used v{a.ruleset_version}.
        </p>
      )}
      {fired.length > 0 && <ul className="mt-2 divide-y divide-slate-100">{fired.map((t) => <TraceRow key={t.id} t={t} />)}</ul>}
      <button onClick={() => setShowPassed((s) => !s)} className="mt-2 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
        {showPassed ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />} {passed.length} rules passed
      </button>
      {showPassed && <ul className="divide-y divide-slate-100">{passed.map((t) => <TraceRow key={t.id} t={t} />)}</ul>}
    </Card>
  );
}

// --- AI case summary ----------------------------------------------------------------------------

export function AiSummaryCard({ d }: { d: Detail }) {
  const [out, setOut] = useState<{ output: AiSummary; agent_version: string } | null>(d.ai_summary);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const gen = async () => {
    setBusy(true);
    setErr(null);
    try {
      setOut(await api(`/v1/staff/applications/${d.id}/ai/summary`, { method: "POST" }));
    } catch (e) {
      setErr(`The assistant didn't respond: ${errorText(e)}. The rest of the page still works.`);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    // Generate once on first open, then serve the cached one.
    if (d.ai_summary) return;
    const t = setTimeout(gen, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.id]);
  return (
    <Card
      title={
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="size-4 text-accent" /> Case summary
        </span>
      }
      actions={
        <Button size="sm" variant="ghost" onClick={gen} loading={busy} aria-label="Regenerate summary">
          {!busy && <RefreshCw className="size-3.5" />} Regenerate
        </Button>
      }
    >
      <AiLabel />
      {err && <p className="mt-2 text-xs text-red-700">{err}</p>}
      {!out && busy && <p className="mt-2 text-[13px] text-slate-500">Reading the case…</p>}
      {out && (
        <div className="mt-2 space-y-3">
          <ul className="list-disc space-y-1 pl-4 text-[13px] text-slate-800">
            {out.output.bullets.map((b, i) => (
              <li key={i}>
                {b.text} <span className="font-mono text-[10px] text-slate-400">[{b.source}]</span>
              </li>
            ))}
          </ul>
          {out.output.questions.length > 0 && (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Questions to consider</p>
              <ul className="space-y-1 text-[13px] text-slate-700">
                {out.output.questions.map((q, i) => (
                  <li key={i} className="flex gap-1.5">
                    <HelpCircle className="mt-0.5 size-3.5 shrink-0 text-slate-400" /> {q}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-[10px] text-slate-400">{out.agent_version}</p>
        </div>
      )}
    </Card>
  );
}

// --- Decision panel -----------------------------------------------------------------------------

type Action = "approve" | "reject" | "request_info";
const ACTION_LABEL: Record<Action, string> = { approve: "Approve", reject: "Reject", request_info: "Request more info" };

export function DecisionPanel({ d, onChange }: { d: Detail; onChange: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [staff, setStaff] = useState<StaffUser[] | null>(null);

  const pickUp = async (staffId?: number) => {
    setBusy(true);
    try {
      await api(`/v1/staff/applications/${d.id}/pick-up`, { method: "POST", json: { staff_id: staffId ?? null } });
      toast(staffId && staffId !== user?.id ? "Reassigned" : "Picked up. The case is yours.");
      onChange();
    } catch (e) {
      toast(errorText(e), "err");
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (user?.role === "admin") api<StaffUser[]>("/v1/staff/users").then(setStaff).catch(() => {});
  }, [user?.role]);

  const decided = d.status === "approved" || d.status === "rejected";
  const last = d.decisions[d.decisions.length - 1];
  const open = d.status === "underwriting_done" || d.status === "in_review" || d.status === "awaiting_customer";

  return (
    <Card title="Decision">
      {decided && last && <DecisionRecord d={d} />}
      {d.status === "awaiting_customer" && (
        <div className="space-y-2 text-[13px]">
          <p className="flex items-center gap-1.5 font-medium text-blue-800">
            <MessageCircle className="size-4" /> Waiting for the customer
          </p>
          <p className="text-slate-600">Asked for {d.info_request?.items.map((i) => d.info_items[i] ?? i).join(", ")} on {dateTime(d.info_request?.requested_at)}. The case comes back to the queue with a fresh verdict when they reply in chat.</p>
          <MessagePreviews d={d} kind="info_requested" />
        </div>
      )}
      {open && d.status !== "awaiting_customer" && !d.assignee && (
        <div className="space-y-2">
          <p className="text-[13px] text-slate-600">Nobody has picked this up yet. Picking it up assigns it to you and only you can decide it.</p>
          <Button variant="primary" onClick={() => pickUp()} loading={busy} className="w-full">
            <UserPlus className="size-4" /> Pick up
          </Button>
        </div>
      )}
      {open && d.assignee && d.assignee.id !== user?.id && d.status !== "awaiting_customer" && <p className="text-[13px] text-slate-600">Assigned to {d.assignee.name}. Only the assignee can decide.</p>}
      {open && user?.role === "admin" && staff && (d.assignee || d.status !== "awaiting_customer") && (
        <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3">
          <span className="text-xs text-slate-500">Reassign</span>
          <select
            aria-label="Reassign to"
            className={cn(inputCls, "h-8 flex-1")}
            value={d.assignee?.id ?? ""}
            onChange={(e) => e.target.value && pickUp(Number(e.target.value))}
            disabled={busy}
          >
            <option value="">Choose…</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {d.can_decide && <DecisionForm d={d} onDone={onChange} />}
    </Card>
  );
}

function DecisionRecord({ d }: { d: Detail }) {
  const last = d.decisions[d.decisions.length - 1];
  return (
    <div className="space-y-2 text-[13px]">
      <p className={cn("flex items-center gap-1.5 font-medium", last.action === "approve" ? "text-emerald-700" : "text-red-700")}>
        {last.action === "approve" ? <Check className="size-4" /> : <CircleSlash className="size-4" />}
        {last.action === "approve" ? "Approved" : "Rejected"} by {last.staff}, {dateTime(last.created_at)}
      </p>
      {last.reason_code && <p className="text-slate-600">Reason: {d.reject_reasons[last.reason_code] ?? last.reason_code}</p>}
      <p className="rounded bg-slate-50 px-2 py-1.5 text-slate-700">
        <span className="text-[11px] text-slate-500">Internal note: </span>
        {last.note}
      </p>
      {last.override && (
        <p className="rounded bg-amber-50 px-2 py-1.5 text-amber-900">
          <b>Override</b> of engine {last.action === "approve" ? "decline" : "approve"}: {last.override_reason}
        </p>
      )}
      <MessagePreviews d={d} kind={last.action === "approve" ? "approved" : "rejected"} />
    </div>
  );
}

function MessagePreviews({ d, kind }: { d: Detail; kind: string }) {
  const msgs = d.messages.filter((m) => m.kind === kind);
  const chat = msgs.filter((m) => m.channel === "chat").at(-1);
  const sms = msgs.filter((m) => m.channel === "sms_preview").at(-1);
  const wa = msgs.filter((m) => m.channel === "whatsapp_preview").at(-1);
  if (!chat) return null;
  return (
    <div className="space-y-2 pt-1">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Sent to the customer ({LANGS[chat.lang] ?? chat.lang})</p>
      <div className="rounded-md border border-slate-200 p-2">
        <p className="mb-1 flex items-center gap-1 text-[11px] text-slate-500">
          <MessageCircle className="size-3" /> Disha chat · {chat.delivered_at ? `shown ${dateTime(chat.delivered_at)}` : "waiting for the customer to open the chat"}
        </p>
        <p className="text-[13px] text-slate-800">{chat.text}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {sms && (
          <div className="rounded-md bg-slate-100 p-2">
            <p className="mb-1 flex items-center gap-1 text-[11px] text-slate-500">
              <Smartphone className="size-3" /> SMS preview
            </p>
            <p className="text-[11px] text-slate-700">{sms.text}</p>
          </div>
        )}
        {wa && (
          <div className="rounded-md bg-[#e7fbe6] p-2">
            <p className="mb-1 text-[11px] text-emerald-800">WhatsApp preview</p>
            <p className="line-clamp-6 text-[11px] text-slate-800">{wa.text}</p>
          </div>
        )}
      </div>
      <p className="text-[10px] text-slate-400">SMS and WhatsApp are previews only in this demo. Nothing is sent outside the chat.</p>
    </div>
  );
}

function DecisionForm({ d, onDone }: { d: Detail; onDone: () => void }) {
  const toast = useToast();
  const verdict = d.engine_verdict;
  const [action, setAction] = useState<Action>(verdict === "approve" ? "approve" : verdict === "decline" ? "reject" : "request_info");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [items, setItems] = useState<string[]>([]);
  const [override, setOverride] = useState("");
  const [msg, setMsg] = useState("");
  const [english, setEnglish] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const isOverride = (action === "approve" && verdict === "decline") || (action === "reject" && verdict === "approve");

  // Draft the customer message in their language whenever the action or its inputs change.
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      setDrafting(true);
      try {
        const r = await api<{ output: { text: string; english: string } }>(`/v1/staff/applications/${d.id}/ai/draft-note`, {
          method: "POST",
          json: { action, reason_code: reason || null, items },
        });
        if (live) {
          setMsg(r.output.text);
          setEnglish(r.output.english);
        }
      } catch {
        if (live) setEnglish("");
      } finally {
        if (live) setDrafting(false);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [d.id, action, reason, items]);

  function check() {
    const e: Record<string, string> = {};
    if (!note.trim()) e.note = "Add an internal note.";
    if (action === "reject" && !reason) e.reason = "Pick a reason.";
    if (action === "request_info" && !items.length) e.items = "Pick at least one item.";
    if (isOverride && !override.trim()) e.override = "Say why you're going against the engine.";
    if (!msg.trim()) e.msg = "The customer message can't be empty.";
    setErrors(e);
    return !Object.keys(e).length;
  }

  async function send() {
    setBusy(true);
    try {
      await api(`/v1/staff/applications/${d.id}/decision`, {
        method: "POST",
        json: { action, note, reason_code: reason || null, items, customer_message: msg, override_reason: isOverride ? override : null },
      });
      toast(action === "request_info" ? "Request sent to the customer" : `Application ${action === "approve" ? "approved" : "rejected"}. The customer has been told.`);
      setConfirm(false);
      onDone();
    } catch (e) {
      toast(errorText(e), "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Decision" className="grid grid-cols-3 gap-1 rounded-md bg-slate-100 p-1">
        {(["approve", "reject", "request_info"] as Action[]).map((a) => (
          <button
            key={a}
            role="radio"
            aria-checked={action === a}
            onClick={() => setAction(a)}
            className={cn(
              "rounded px-2 py-1.5 text-xs font-medium transition-colors",
              action === a ? (a === "approve" ? "bg-emerald-600 text-white" : a === "reject" ? "bg-red-600 text-white" : "bg-blue-600 text-white") : "text-slate-600 hover:bg-white",
            )}
          >
            {ACTION_LABEL[a]}
          </button>
        ))}
      </div>
      {isOverride && <p className="rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-900">This goes against the engine&apos;s {verdict}. It will be flagged as an override in the audit log.</p>}

      {action === "reject" && (
        <Field label="Reason" error={errors.reason}>
          <select className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose a reason…</option>
            {Object.entries(d.reject_reasons).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
      )}
      {action === "request_info" && (
        <fieldset>
          <legend className="mb-1 text-xs font-medium text-slate-700">What do you need?</legend>
          <div className="grid grid-cols-2 gap-1.5">
            {Object.entries(d.info_items).map(([k, v]) => (
              <label key={k} className="flex items-center gap-2 rounded border border-slate-200 px-2 py-1.5 text-[13px]">
                <input type="checkbox" className="accent-brand" checked={items.includes(k)} onChange={(e) => setItems((s) => (e.target.checked ? [...s, k] : s.filter((x) => x !== k)))} />
                {v}
              </label>
            ))}
          </div>
          {errors.items && <p className="mt-1 text-xs text-red-600">{errors.items}</p>}
        </fieldset>
      )}
      {isOverride && (
        <Field label="Override reason" error={errors.override}>
          <textarea className={textareaCls} rows={2} value={override} onChange={(e) => setOverride(e.target.value)} placeholder="What makes this case different?" />
        </Field>
      )}
      <Field label="Internal note" hint="Staff only. Never shown to the customer." error={errors.note}>
        <textarea className={textareaCls} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you checked and why" />
      </Field>
      <Field label={`Message to the customer (${LANGS[d.lang] ?? d.lang})`} error={errors.msg}>
        <textarea className={cn(textareaCls, drafting && "opacity-60")} rows={4} value={msg} onChange={(e) => setMsg(e.target.value)} />
      </Field>
      <div className="-mt-1 flex items-start gap-1.5 text-[11px] text-slate-500">
        <Sparkles className="mt-0.5 size-3 shrink-0 text-accent" />
        <span>
          Drafted by the assistant{drafting ? "…" : ""}. Edit before sending. <AiLabel />
          {english && d.lang !== "en" && <span className="mt-1 block text-slate-600">English: {english}</span>}
        </span>
      </div>
      <Button variant={action === "approve" ? "success" : action === "reject" ? "danger" : "primary"} className="w-full" onClick={() => check() && setConfirm(true)}>
        {ACTION_LABEL[action]}…
      </Button>

      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`${ACTION_LABEL[action]} ${d.id}?`}
        footer={
          <>
            <Button onClick={() => setConfirm(false)}>Cancel</Button>
            <Button variant={action === "approve" ? "success" : action === "reject" ? "danger" : "primary"} loading={busy} onClick={send}>
              Confirm and send
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-[13px]">
          <p>
            <b>{d.customer}</b> will see this in their Disha chat in <b>{LANGS[d.lang] ?? d.lang}</b>, with SMS and WhatsApp previews.
            {action === "request_info" ? " The case moves to Awaiting customer until they reply." : " This closes the case."}
          </p>
          <blockquote className="rounded-md border-l-2 border-brand bg-slate-50 px-3 py-2 text-slate-800">{msg}</blockquote>
          {isOverride && (
            <p className="text-amber-800">
              <Badge tone="amber">Override</Badge> {override}
            </p>
          )}
        </div>
      </Dialog>
    </div>
  );
}
