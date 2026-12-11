"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { ChevronDown, Lock } from "lucide-react";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/format";

export function ReviewCard({ widget, lang, sid, active, onAnswer }: WidgetProps<"review">) {
  const [open, setOpen] = useState<string | null>("plan");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const confirm = async () => {
    setBusy(true);
    setErr("");
    // The token is minted by the server only on this explicit tap, for this exact draft version.
    const r = await fetch("/api/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId: sid, draftVersion: widget.draftVersion }) });
    setBusy(false);
    if (!r.ok) {
      setErr("Details changed. Please review again.");
      return;
    }
    const { token } = (await r.json()) as { token: string };
    onAnswer({ text: t(lang, "confirmSubmit"), data: { confirmToken: token }, widgetId: widget.id }, `✓ ${t(lang, "confirmSubmit")}`);
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-soft)]">
      {widget.sections.map((s, i) => (
        <div key={s.id} className={cn(i > 0 && "border-t border-line")}>
          <button type="button" onClick={() => setOpen(open === s.id ? null : s.id)} className="flex w-full items-center justify-between px-4 py-3 text-left">
            <span className="text-sm font-semibold text-ink">{s.title}</span>
            <span className="flex items-center gap-2">
              {s.id !== "plan" && active && (
                <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); onAnswer({ text: `${t(lang, "edit")}: ${s.title}`, data: { editSection: Number(s.id) }, widgetId: widget.id }, `${t(lang, "edit")}: ${s.title}`); }}
                  className="rounded-full px-2 py-0.5 text-xs font-medium text-sky-600 hover:bg-sky-50">{t(lang, "edit")}</span>
              )}
              <motion.span animate={{ rotate: open === s.id ? 180 : 0 }}><ChevronDown size={16} className="text-ink-muted" /></motion.span>
            </span>
          </button>
          <AnimatePresence initial={false}>
            {open === s.id && (
              <motion.dl initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden px-4">
                {s.rows.map((r) => (
                  <div key={r.label} className="flex justify-between gap-4 pb-2 text-sm">
                    <dt className="text-ink-muted">{r.label}</dt>
                    <dd className="text-right font-medium text-ink">{r.value}</dd>
                  </div>
                ))}
                <div className="h-1" />
              </motion.dl>
            )}
          </AnimatePresence>
        </div>
      ))}
      <div className="border-t border-line p-4">
        <label className="flex cursor-pointer gap-3 text-xs leading-relaxed text-ink-muted">
          <input type="checkbox" checked={agree} disabled={!active} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#2a2076]" />
          {widget.declaration}
        </label>
        <motion.button
          type="button"
          disabled={!active || !agree || busy}
          onClick={confirm}
          animate={agree ? { boxShadow: ["0 0 0 0 rgba(0,180,238,0)", "0 0 0 6px rgba(0,180,238,0.25)", "0 0 0 0 rgba(0,180,238,0)"] } : {}}
          transition={{ duration: 1.6, repeat: agree ? Infinity : 0 }}
          whileTap={{ scale: 0.97 }}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo py-3 text-sm font-semibold text-white transition disabled:opacity-40"
        >
          <Lock size={14} /> {t(lang, "confirmSubmit")}
        </motion.button>
        {err && <p className="mt-2 text-xs text-bad">{err}</p>}
      </div>
    </motion.div>
  );
}
