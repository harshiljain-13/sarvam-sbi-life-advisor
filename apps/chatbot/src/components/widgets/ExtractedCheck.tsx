"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { ScanLine, AlertTriangle, Pencil } from "lucide-react";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";
import { cn, fmtField } from "@/lib/format";

export function ExtractedCheck({ widget, lang, active, onAnswer }: WidgetProps<"extracted">) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(widget.fields.map((f) => [f.key, f.value])));
  const [editing, setEditing] = useState<string | null>(null);
  // A field the customer typed differently from the document has no default: they pick the document's value or their
  // own, so "Looks good" can never silently replace what they typed with a misread.
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const open = widget.fields.filter((f) => f.entered && !picked[f.key]);
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="relative w-full max-w-md overflow-hidden rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-[var(--shadow-soft)]">
      <motion.div className="pointer-events-none absolute inset-x-0 h-16 bg-gradient-to-b from-transparent via-sky/20 to-transparent" initial={{ top: "-20%" }} animate={{ top: "110%" }} transition={{ duration: 1.1, ease: "easeInOut" }} />
      <p className="flex items-center gap-2 text-sm font-semibold"><ScanLine size={16} className="text-sky" /> {widget.docLabel}</p>
      <p className="mt-0.5 text-xs text-ink-muted">{t(lang, "isRight")}</p>
      <div className="mt-3 divide-y divide-line">
        {widget.fields.map((f, i) => (
          <motion.div key={f.key} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 + i * 0.25 }} className="py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-ink-muted">{f.label}</p>
                {editing === f.key ? (
                  <input autoFocus value={vals[f.key]} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} onBlur={() => { setEditing(null); setPicked((p) => ({ ...p, [f.key]: true })); }}
                    className="mt-0.5 w-full rounded-lg border border-sky px-2 py-1 text-sm outline-none" />
                ) : (
                  <p className="truncate text-sm font-semibold text-ink">{fmtField(f.key, vals[f.key], lang)}</p>
                )}
              </div>
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", f.confidence > 0.9 ? "bg-good/10 text-good" : "bg-warn/15 text-[#9a6f00]")}>{Math.round(f.confidence * 100)}%</span>
              <button type="button" disabled={!active} onClick={() => setEditing(f.key)} className="rounded-lg p-1.5 text-ink-muted hover:bg-canvas" aria-label={t(lang, "edit")}><Pencil size={14} /></button>
            </div>
            {f.mismatch && (
              <p className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-warn/10 p-2 text-xs text-[#7a5800]"><AlertTriangle size={14} className="mt-px shrink-0" /> {f.mismatch}</p>
            )}
            {f.entered && (
              <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={f.label}>
                {[f.value, f.entered].map((v) => {
                  const on = !!picked[f.key] && vals[f.key] === v;
                  return (
                    <button key={v} type="button" role="radio" aria-checked={on} disabled={!active}
                      onClick={() => { setVals((x) => ({ ...x, [f.key]: v })); setPicked((p) => ({ ...p, [f.key]: true })); }}
                      className={cn("rounded-full border px-3 py-1 text-xs font-semibold", on ? "border-indigo bg-indigo text-white" : "border-line bg-white text-ink")}>
                      {fmtField(f.key, v, lang)}
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>
        ))}
      </div>
      {open.length > 0 && active && <p className="mt-3 text-xs text-ink-muted">{t(lang, "pickOne")}</p>}
      <motion.button type="button" whileTap={{ scale: 0.97 }} disabled={!active || open.length > 0} onClick={() => onAnswer({ text: t(lang, "looksGood"), data: { extracted: vals }, widgetId: widget.id }, `✓ ${widget.docLabel}`)}
        className="mt-3 w-full rounded-xl bg-indigo py-2.5 text-sm font-semibold text-white disabled:opacity-50">{t(lang, "looksGood")}</motion.button>
    </motion.div>
  );
}
