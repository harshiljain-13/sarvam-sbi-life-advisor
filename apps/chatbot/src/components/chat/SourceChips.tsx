"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { BookOpen, X } from "lucide-react";
import type { Lang, Source } from "@/lib/types";
import { t } from "@/lib/i18n";

export function SourceChips({ sources, lang }: { sources: Source[]; lang: Lang }) {
  const [open, setOpen] = useState<Source | null>(null);
  const uniq = sources.filter((s, i) => sources.findIndex((x) => x.id === s.id) === i);
  if (!uniq.length) return null;
  return (
    <>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {uniq.map((s, i) => (
          <motion.button key={s.id} type="button" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.05 }} onClick={() => setOpen(s)}
            className="inline-flex items-center gap-1 rounded-full border border-indigo-100 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo hover:border-sky hover:bg-sky-50">
            <BookOpen size={11} /> {s.product} · {s.doc}{s.page ? ` · p. ${s.page}` : ""}
          </motion.button>
        ))}
      </div>
      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(null)}>
            <motion.div onClick={(e) => e.stopPropagation()} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="w-full max-w-md rounded-t-[var(--radius-panel)] bg-white p-5 shadow-[var(--shadow-lift)] sm:rounded-[var(--radius-panel)]">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-sky-600">{open.doc}</p>
                  <p className="text-base font-bold text-ink">{open.product}</p>
                  {open.page && <p className="text-xs text-ink-muted">{t(lang, "sourcePage")} {open.page}</p>}
                </div>
                <button type="button" onClick={() => setOpen(null)} className="rounded-full p-1.5 hover:bg-canvas" aria-label="Close"><X size={18} /></button>
              </div>
              {open.quote
                ? <blockquote className="mt-4 max-h-[50vh] overflow-y-auto whitespace-pre-line border-l-4 border-sky bg-sky-50/60 p-3 text-sm leading-relaxed text-ink-muted">{open.quote}</blockquote>
                : <p className="mt-4 text-sm text-ink-muted">{t(lang, "sourceNoPassage")}</p>}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
