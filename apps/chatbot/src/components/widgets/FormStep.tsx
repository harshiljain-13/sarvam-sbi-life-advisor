"use client";

import { motion } from "motion/react";
import { useState } from "react";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/format";

export function FormStep({ widget, lang, active, onAnswer }: WidgetProps<"form">) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(widget.fields.map((f) => [f.key, f.value ?? ""])));
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const invalid = (k: string) => {
    const f = widget.fields.find((x) => x.key === k)!;
    const v = (vals[k] ?? "").trim();
    if (!v) return true;
    if (f.pattern && !new RegExp(f.pattern).test(v)) return true;
    return false;
  };
  const ok = widget.fields.every((f) => !invalid(f.key));
  const pct = ((widget.step - 1) / widget.total) * 100;
  return (
    <motion.form
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) { setTouched(Object.fromEntries(widget.fields.map((f) => [f.key, true]))); return; }
        onAnswer({ text: widget.title, data: { form: vals }, widgetId: widget.id }, `✓ ${widget.title}`);
      }}
      className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-[var(--shadow-soft)]"
    >
      <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
        <span>{t(lang, "step")} {widget.step} {t(lang, "of")} {widget.total}</span>
        <span className="font-semibold text-ink">{widget.title}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-indigo-50">
        <motion.div className="h-full rounded-full brand-gradient" initial={{ width: `${pct}%` }} animate={{ width: `${(widget.step / widget.total) * 100}%` }} transition={{ duration: 0.6, ease: "easeOut" }} />
      </div>
      <div className="mt-4 space-y-3">
        {widget.fields.map((f, i) => {
          const bad = touched[f.key] && invalid(f.key);
          return (
            <motion.div key={f.key} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} className="block">
              <label htmlFor={`${widget.id}-${f.key}`} id={`${widget.id}-${f.key}-l`} className="text-xs font-medium text-ink-muted">{f.label}</label>
              {f.type === "select" ? (
                <div role="radiogroup" aria-labelledby={`${widget.id}-${f.key}-l`} className="mt-1 flex flex-wrap gap-1.5">
                  {f.options!.map((o) => (
                    <button key={o} type="button" role="radio" aria-checked={vals[f.key] === o} disabled={!active} onClick={() => setVals((v) => ({ ...v, [f.key]: o }))}
                      className={cn("rounded-full border px-3 py-1.5 text-sm transition", vals[f.key] === o ? "border-indigo bg-indigo text-white" : "border-line hover:border-sky")}>{o}</button>
                  ))}
                </div>
              ) : (
                <input
                  id={`${widget.id}-${f.key}`}
                  type={f.type === "number" ? "text" : f.type}
                  inputMode={f.type === "number" || f.type === "tel" ? "numeric" : undefined}
                  value={vals[f.key] ?? ""}
                  placeholder={f.placeholder}
                  disabled={!active}
                  onBlur={() => setTouched((x) => ({ ...x, [f.key]: true }))}
                  onChange={(e) => setVals((v) => ({ ...v, [f.key]: f.key === "pan" ? e.target.value.toUpperCase() : e.target.value }))}
                  className={cn("mt-1 w-full rounded-xl border bg-canvas px-3 py-2.5 text-sm outline-none transition focus:bg-white", bad ? "border-bad" : "border-line focus:border-sky focus:ring-2 focus:ring-sky/20")}
                />
              )}
              {f.hint && <span className="mt-1 block text-[11px] text-ink-muted">{f.hint}</span>}
              {bad && <motion.span initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-1 block text-[11px] text-bad">{lang === "hi" ? "कृपया सही जानकारी भरें" : lang === "hinglish" ? "Sahi jaankari bhariye" : "Please check this field"}</motion.span>}
            </motion.div>
          );
        })}
      </div>
      <motion.button type="submit" whileTap={{ scale: 0.97 }} disabled={!active} className={cn("mt-4 w-full rounded-xl py-2.5 text-sm font-semibold text-white transition", ok ? "bg-indigo hover:bg-indigo-600" : "bg-indigo/50")}>
        {t(lang, "continue")}
      </motion.button>
    </motion.form>
  );
}
