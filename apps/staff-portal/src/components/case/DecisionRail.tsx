"use client";

import { AlertTriangle, Hourglass, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ACTION_FOR, firstName, isOverride, type Action } from "@/lib/caseModel";
import { dateTime, inr, inrExact, LANGS } from "@/lib/format";
import { avatarColor, initials } from "@/lib/people";
import type { Detail } from "@/lib/types";
import { Button, StatusBadge, useToast } from "@/components/ui";

export type Draft = { act: Action; reason: string; items: string[]; note: string; over: string; applyOffer: boolean };

const SEND_DELAY = 6000;

export function defaultDraft(d: Detail, reason: string, item?: string): Draft {
  const answeredOffer = d.info_request?.kind === "counter_offer" && d.info_request.offer_response === "accepted";
  const act = answeredOffer ? "approve" : ACTION_FOR[d.engine_verdict ?? "refer"];
  return { act, reason, items: item ? [item] : [], note: "", over: "", applyOffer: answeredOffer };
}

function Who({ name, id }: { name: string; id?: number }) {
  return (
    <span className="owner">
      <span className="av sm" style={{ background: avatarColor(id ?? 0) }} aria-hidden>
        {initials(name)}
      </span>
      {name}
    </span>
  );
}

export function DecisionRail({ d, draft, setDraft, onDone, next }: { d: Detail; draft: Draft; setDraft: (f: (x: Draft) => Draft) => void; onDone: () => void; next?: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const push = useToast();
  const name = firstName(d);
  const langName = LANGS[d.lang] ?? d.lang;
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState<{ text: string; english: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commit = useRef<(() => Promise<void>) | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const overRef = useRef<HTMLTextAreaElement>(null);

  const open = d.status === "underwriting_done" || d.status === "in_review";
  const mine = !!user && d.assignee?.id === user.id;
  // Only an offer the customer accepted in chat can be applied; after a decline it isn't offered again.
  const answeredOffer = d.info_request?.kind === "counter_offer" && d.info_request.offer_response === "accepted" ? d.info_request.offer : undefined;
  const declinedOffer = d.info_request?.kind === "counter_offer" && d.info_request.offer_response === "declined";

  // Customer message preview, in their language plus English, for the chosen outcome.
  const previewKey = `${draft.act}|${draft.reason}|${draft.items.join(",")}`;
  useEffect(() => {
    if (!open || !mine) return;
    let live = true;
    const t = setTimeout(() => {
      api<{ text: string; english: string }>(`/v1/staff/applications/${d.id}/message-preview`, {
        method: "POST",
        json: { action: draft.act, reason_code: draft.act === "reject" ? draft.reason : null, items: draft.act === "request_info" ? draft.items : [] },
      })
        .then((r) => live && setPreview(r))
        .catch(() => live && setPreview(null));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, d.id, open, mine]);

  // A queued decision is sent if the underwriter leaves the page before the undo window ends.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (timer.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
        void commit.current?.();
      }
    };
  }, []);

  // Keyboard: A / L / I / D pick an outcome, Cmd+Enter submits.
  useEffect(() => {
    if (!open || !mine) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        submit();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(el.tagName) || document.querySelector(".drawer")) return;
      const k = e.key.toLowerCase();
      const map: Record<string, Action> = { a: "approve", l: "counter_offer", i: "request_info", d: "reject" };
      if (map[k] && options.some((o) => o.act === map[k])) {
        e.preventDefault();
        setDraft((x) => ({ ...x, act: map[k] }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const wrap = (body: React.ReactNode, foot?: React.ReactNode) => (
    <aside className="rail" id="decision" aria-label="Decision">
      <div className="rb">{body}</div>
      {foot && <div className="rf">{foot}</div>}
    </aside>
  );

  // Decided: the record.
  if (d.status === "approved" || d.status === "rejected") {
    const last = d.decisions[0];
    return wrap(
      <>
        <div className="rh">
          <h2>Decision</h2>
          <StatusBadge status={d.status} />
        </div>
        {last ? (
          <>
            <div className="row sm">
              <Who name={last.staff} />
              <span className="mute">{dateTime(last.created_at)}</span>
            </div>
            {last.override && (
              <div className="warn">
                <AlertTriangle aria-hidden />
                <span>Went against the engine: {last.override_reason}</span>
              </div>
            )}
            <div className="blk2">
              <span className="lbl">Internal note</span>
              <p>{last.note}</p>
            </div>
            <div className="blk2">
              <span className="lbl">Sent to {name}, in {langName}</span>
              <p className="msg">{last.customer_message}</p>
            </div>
          </>
        ) : (
          <p className="ink2">Decided {dateTime(d.decided_at)}. No decision note was recorded.</p>
        )}
      </>,
    );
  }

  // Waiting on the customer.
  if (d.status === "awaiting_customer") {
    const ir = d.info_request;
    const offer = ir?.kind === "counter_offer" ? ir.offer : undefined;
    return wrap(
      <>
        <div className="rh">
          <h2>Waiting for {name}</h2>
          <StatusBadge status={d.status} />
        </div>
        <p className="ink2">
          {offer ? (
            <>
              Offered <b>{inr(offer.sum_assured)}</b> at about {inrExact(offer.premium)} a year.
            </>
          ) : (
            <>
              Asked for <b>{(ir?.items ?? []).map((i) => d.info_items[i] ?? i).join(", ") || "more information"}</b>.
            </>
          )}{" "}
          The case returns to the queue when {name} replies in chat{offer ? "" : ", with any new document already read"}.
        </p>
        {ir && (
          <div className="blk2">
            <span className="lbl">
              Asked by {ir.by} · {dateTime(ir.requested_at)}
            </span>
            <p className="msg">{ir.message}</p>
          </div>
        )}
      </>,
    );
  }

  // Not the owner.
  if (!mine) {
    const pick = async () => {
      setBusy(true);
      try {
        await api(`/v1/staff/applications/${d.id}/pick-up`, { method: "POST", json: d.assignee && user ? { staff_id: user.id } : {} });
        push(d.assignee ? "Reassigned to you." : "Picked up. It's yours.");
        onDone();
      } catch (e) {
        push(errorText(e), "err");
      } finally {
        setBusy(false);
      }
    };
    return wrap(
      <>
        <div className="rh">
          <h2>Decision</h2>
        </div>
        <p className="ink2">{d.assignee ? `${d.assignee.name} owns this case. Only the owner decides.` : "Nobody owns this case yet. Pick it up to decide."}</p>
        <div className="blk2">
          <span className="lbl">Engine suggests</span>
          <p>{LABEL[ACTION_FOR[d.engine_verdict ?? "refer"]]}</p>
        </div>
      </>,
      !d.assignee ? (
        <Button variant="primary" className="send" onClick={pick} loading={busy}>
          Pick up case
        </Button>
      ) : user?.role === "admin" ? (
        <Button className="send" onClick={pick} loading={busy}>
          Reassign to me
        </Button>
      ) : (
        <span className="mute sm">An admin can reassign it.</span>
      ),
    );
  }

  // Owner, open case: the decision form.
  const options: { act: Action; title: string; sub: string; key: string }[] = [
    answeredOffer
      ? { act: "approve", title: "Approve at the offered cover", sub: `${inr(answeredOffer.sum_assured)} at ${inrExact(answeredOffer.premium)} a year. ${name} accepted in chat.`, key: "A" }
      : { act: "approve", title: "Approve as applied", sub: `${inr(d.sum_assured)} at ${inrExact(d.premium)} a year`, key: "A" },
    ...(d.offer && !answeredOffer && !declinedOffer ? [{ act: "counter_offer" as Action, title: "Offer a lower cover", sub: `${inr(d.offer.sum_assured)} at about ${inrExact(d.offer.premium)} a year. ${name} accepts in chat.`, key: "L" }] : []),
    { act: "request_info", title: "Ask for information", sub: `Case waits for ${name} and comes back when they reply.`, key: "I" },
    { act: "reject", title: "Decline", sub: `${name} is told why, in ${langName}.`, key: "D" },
  ];
  const sugg = answeredOffer ? "approve" : ACTION_FOR[d.engine_verdict ?? "refer"];
  const over = isOverride(draft.act, d.engine_verdict ?? undefined);
  const verb = { approve: "Approve", counter_offer: `Send offer to ${name}`, request_info: `Ask ${name}`, reject: "Decline" }[draft.act];

  function validate(): [string, HTMLElement | null] | null {
    if (draft.act === "request_info" && !draft.items.length) return ["Choose at least one thing to ask for.", null];
    if (over && draft.over.trim().length < 3) return ["Add an override reason.", overRef.current];
    if (draft.note.trim().length < 3) return ["Add an internal note: what you checked and why.", noteRef.current];
    return null;
  }

  function submit() {
    if (pending || busy) return;
    const bad = validate();
    if (bad) {
      setHint(bad[0]);
      bad[1]?.focus();
      return;
    }
    setHint("");
    const body = {
      action: draft.act,
      apply_offer: draft.act === "approve" && !!answeredOffer,
      note: draft.note.trim(),
      reason_code: draft.act === "reject" ? draft.reason : null,
      items: draft.act === "request_info" ? draft.items : [],
      override_reason: over ? draft.over.trim() : null,
    };
    const done = { approve: "Approved", counter_offer: "Offer sent", request_info: "Request sent", reject: "Declined" }[draft.act];
    commit.current = async () => {
      timer.current = null;
      setPending(false);
      setBusy(true);
      try {
        await api(`/v1/staff/applications/${d.id}/decision`, { method: "POST", json: body });
        push(`${done}: ${d.customer}. ${name} is told in ${langName}.`, "ok", next ? { action: { label: "Next case", run: () => router.push(`/applications/${next}`) }, ms: 8000 } : {});
        onDone();
      } catch (e) {
        push(`Not sent: ${errorText(e)}`, "err");
      } finally {
        setBusy(false);
      }
    };
    setPending(true);
    timer.current = setTimeout(() => void commit.current?.(), SEND_DELAY);
    push(`${verb}${draft.act === "approve" || draft.act === "reject" ? ` ${d.customer}` : ""} in 6 seconds`, "ok", { action: { label: "Undo", run: undo }, ms: SEND_DELAY });
  }
  function undo() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setPending(false);
  }

  const set = (p: Partial<Draft>) => setDraft((x) => ({ ...x, ...p }));

  return wrap(
    <>
      <div className="rh">
        <h2>Your decision</h2>
        <span className="mute sm">Engine suggests {LABEL[sugg].toLowerCase()}</span>
      </div>
      <div className="opts" role="radiogroup" aria-label="Decision">
        {options.map((o) => (
          <button key={o.act} role="radio" aria-checked={draft.act === o.act} className={draft.act === o.act ? "opt2 on" : "opt2"} onClick={() => set({ act: o.act })} disabled={pending}>
            <span className="rd" />
            <span className="ot">
              <b>
                {o.title}
                {o.act === sugg && <span className="sug"> engine</span>}
              </b>
              <small>{o.sub}</small>
            </span>
            <kbd>{o.key}</kbd>
          </button>
        ))}
      </div>
      {draft.act === "reject" && (
        <label className="fld">
          Reason {name} sees
          <select value={draft.reason} onChange={(e) => set({ reason: e.target.value })}>
            {Object.entries(d.reject_reasons).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      )}
      {draft.act === "request_info" && (
        <fieldset className="fld">
          <legend>What you need</legend>
          {Object.entries(d.info_items).map(([k, v]) => (
            <label key={k} className="chk">
              <input type="checkbox" checked={draft.items.includes(k)} onChange={(e) => set({ items: e.target.checked ? [...draft.items, k] : draft.items.filter((x) => x !== k) })} />
              {v}
            </label>
          ))}
        </fieldset>
      )}
      {over && (
        <>
          <div className="warn">
            <AlertTriangle aria-hidden />
            <span>This goes against the engine&apos;s {d.engine_verdict}. It is flagged in the audit log.</span>
          </div>
          <label className="fld">
            Why you are overriding
            <textarea ref={overRef} value={draft.over} onChange={(e) => set({ over: e.target.value })} placeholder="For example: spouse income verified by phone" />
          </label>
        </>
      )}
      <label className="fld">
        Internal note
        <textarea ref={noteRef} rows={3} value={draft.note} onChange={(e) => set({ note: e.target.value })} placeholder="What you checked and why" aria-describedby="hint" />
      </label>
      <details className="fold msgf">
        <summary>
          <span>
            Message to {name}, in {langName}
          </span>
          <span className="mute sm">Preview</span>
        </summary>
        {preview ? (
          <>
            <p className="msg" lang={d.lang === "hinglish" ? "en" : d.lang}>
              {preview.text}
            </p>
            {d.lang !== "en" && preview.english && <p className="gl">{preview.english}</p>}
          </>
        ) : (
          <p className="msg mute">Preparing the preview…</p>
        )}
        <span className="mute sm">Sent in the open Disha chat. SMS and WhatsApp are previews only.</span>
      </details>
    </>,
    <>
      <p className="hint" id="hint" role="alert">
        {hint}
      </p>
      {pending ? (
        <Button className="send" onClick={undo}>
          <Hourglass aria-hidden /> Sending… Undo
        </Button>
      ) : (
        <Button variant="primary" className="send" onClick={submit} loading={busy}>
          {verb}
          <kbd>⌘↵</kbd>
        </Button>
      )}
    </>,
  );
}

const LABEL: Record<Action, string> = { approve: "Approve", counter_offer: "Offer a lower cover", request_info: "Ask for information", reject: "Decline" };

export function AiBadge() {
  return (
    <span className="ailab">
      <Sparkles aria-hidden />
      Written by AI · does not decide
    </span>
  );
}
