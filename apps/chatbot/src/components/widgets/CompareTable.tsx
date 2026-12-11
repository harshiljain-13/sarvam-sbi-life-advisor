"use client";

import { motion } from "motion/react";
import type { WidgetProps } from "./types";
import { cn } from "@/lib/format";
import { t } from "@/lib/i18n";

export function CompareTable({ widget, lang, active, onAnswer }: WidgetProps<"compare">) {
  const ids = widget.productIds;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-soft)]">
      <div className="grid" style={{ gridTemplateColumns: `minmax(96px,0.8fr) repeat(${widget.columns.length}, minmax(0,1fr))` }}>
        <div className="bg-canvas p-3 text-xs font-semibold text-ink-muted">{widget.title}</div>
        {widget.columns.map((c, i) => (
          <motion.div key={c} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.1 }} className="brand-gradient p-3 text-sm font-bold text-white">
            {c}
          </motion.div>
        ))}
        {widget.rows.map((r, ri) => (
          <div key={r.label} className="contents">
            <div className={cn("border-t border-line p-3 text-xs font-medium", r.differs ? "border-l-[3px] border-l-sky bg-sky-50 text-ink" : "text-ink-muted")}>{r.label}</div>
            {r.values.map((v, i) => (
              <motion.div
                key={i}
                initial={r.differs ? { backgroundColor: "rgba(0,180,238,0.3)" } : false}
                animate={r.differs ? { backgroundColor: "rgba(0,180,238,0.12)" } : {}}
                transition={{ delay: 0.3 + ri * 0.08, duration: 0.8 }}
                className={cn("border-t border-line p-3 text-sm", r.differs ? "font-semibold text-ink" : "text-ink-muted")}
              >
                {v}
              </motion.div>
            ))}
          </div>
        ))}
        {ids?.length === widget.columns.length && (
          <div className="contents">
            <div className="border-t border-line p-3" />
            {ids.map((id, i) => (
              <div key={id} className="border-t border-line p-2">
                <button
                  type="button"
                  disabled={!active}
                  onClick={() => onAnswer({ text: `${t(lang, "choose")}: ${widget.columns[i]}`, data: { action: "choose", productId: id }, widgetId: widget.id }, widget.columns[i])}
                  className="w-full rounded-xl bg-indigo px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-600 disabled:opacity-50"
                >
                  {t(lang, "choose")}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}
