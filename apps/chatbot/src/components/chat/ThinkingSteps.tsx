"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Check, ChevronDown, Loader2 } from "lucide-react";
import type { Step } from "./useChat";
import type { Lang } from "@/lib/types";
import { t } from "@/lib/i18n";

export function ThinkingSteps({ steps, collapsed, sourceCount, lang }: { steps: Step[]; collapsed: boolean; sourceCount: number; lang: Lang }) {
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;
  if (collapsed && !open) {
    // A single routine step is noise once the answer is in; only show the pill when it says something.
    if (steps.length < 2 && !sourceCount) return null;
    const src = sourceCount === 1 && (lang === "en" || lang === "hinglish") ? "source" : t(lang, "sources");
    const label = steps.length < 2 ? `${sourceCount} ${src}` : `${steps.length} ${t(lang, "steps")}${sourceCount ? ` · ${sourceCount} ${src}` : ""}`;
    return (
      <motion.button type="button" layout onClick={() => setOpen(true)} className="mb-1.5 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-white">
        <Check size={12} className="text-good" />
        {label}
        <ChevronDown size={12} />
      </motion.button>
    );
  }
  return (
    <motion.ul layout className="mb-2 space-y-1" onClick={() => collapsed && setOpen(false)}>
      <AnimatePresence initial={false}>
        {steps.map((s) => (
          <motion.li key={s.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-2 text-xs text-ink-muted">
            <span className="grid h-4 w-4 place-items-center">
              <AnimatePresence mode="wait" initial={false}>
                {s.status === "active" ? (
                  <motion.span key="a" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }}><Loader2 size={13} className="animate-spin text-sky" /></motion.span>
                ) : (
                  <motion.span key="d" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 500, damping: 18 }}><Check size={13} className="text-good" /></motion.span>
                )}
              </AnimatePresence>
            </span>
            <span className={s.status === "active" ? "text-ink" : ""}>{s.text}</span>
          </motion.li>
        ))}
      </AnimatePresence>
    </motion.ul>
  );
}
