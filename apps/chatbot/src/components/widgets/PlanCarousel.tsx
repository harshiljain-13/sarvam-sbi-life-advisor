"use client";

import { motion } from "motion/react";
import { ShieldCheck, Check, BookOpen } from "lucide-react";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";

export function PlanCarousel({ widget, lang, active, onAnswer }: WidgetProps<"plans">) {
  return (
    <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2">
      {widget.plans.map((p, i) => (
        <motion.article
          key={p.id}
          initial={{ opacity: 0, y: 24, rotate: i % 2 ? 2 : -2 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{ delay: 0.08 + i * 0.1, type: "spring", stiffness: 240, damping: 22 }}
          whileHover={{ y: -4 }}
          className="w-[270px] shrink-0 snap-start overflow-hidden rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-soft)] sm:w-[290px]"
        >
          <div className="brand-gradient relative px-4 pb-4 pt-3 text-white">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold backdrop-blur">
              <ShieldCheck size={12} /> {p.category}
            </span>
            <h3 className="mt-2 text-base font-bold leading-snug">{p.name.replace("SBI Life ", "")}</h3>
            <p className="mt-0.5 text-xs text-white/85">{p.tagline}</p>
          </div>
          <div className="space-y-3 p-4">
            <div className="rounded-xl bg-sky-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-600">{t(lang, "whyFits")}</p>
              <p className="mt-1 text-sm text-ink">{p.why}</p>
            </div>
            <ul className="space-y-1.5">
              {p.highlights.map((h) => (
                <li key={h} className="flex gap-2 text-sm text-ink-muted">
                  <Check size={16} className="mt-0.5 shrink-0 text-good" /> {h}
                </li>
              ))}
            </ul>
            <p className="flex items-center gap-1 text-[11px] text-ink-muted">
              <BookOpen size={12} /> {p.source.product} · {p.source.doc}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!active}
                onClick={() => onAnswer({ text: `${t(lang, "knowMore")}: ${p.name}`, data: { action: "know", productId: p.id } }, "")}
                className="rounded-xl border border-indigo-100 px-3 py-2 text-sm font-semibold text-indigo transition hover:bg-indigo-50 disabled:opacity-50"
              >
                {t(lang, "knowMore")}
              </button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                disabled={!active}
                onClick={() => onAnswer({ text: `${t(lang, "choose")}: ${p.name}`, data: { action: "choose", productId: p.id }, widgetId: widget.id }, p.name.replace("SBI Life ", ""))}
                className="rounded-xl bg-indigo px-3 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-600 disabled:opacity-50"
              >
                {t(lang, "choose")}
              </motion.button>
            </div>
          </div>
        </motion.article>
      ))}
      <motion.button
        type="button"
        disabled={!active}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.4 }}
        onClick={() => onAnswer({ text: t(lang, "compare"), data: { action: "compare" } }, "")}
        className="flex w-[120px] shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border-2 border-dashed border-indigo-100 text-sm font-semibold text-indigo hover:border-sky hover:bg-sky-50 disabled:opacity-50"
      >
        <span className="text-2xl">⇄</span>
        {t(lang, "compare")}
      </motion.button>
    </div>
  );
}
