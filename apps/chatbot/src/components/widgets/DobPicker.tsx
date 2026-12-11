"use client";

import { motion } from "motion/react";
import { useState } from "react";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";
import { ageFrom, cn } from "@/lib/format";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function Wheel({ items, value, onChange, label }: { items: (string | number)[]; value: number; onChange: (i: number) => void; label: string }) {
  return (
    <div className="flex-1">
      <p className="mb-1 text-center text-[11px] font-medium text-ink-muted">{label}</p>
      <div className="relative h-36 overflow-hidden rounded-xl bg-canvas">
        <div className="pointer-events-none absolute inset-x-1 top-1/2 h-9 -translate-y-1/2 rounded-lg bg-white shadow-sm" />
        <div
          className="no-scrollbar relative h-full snap-y snap-mandatory overflow-y-auto py-[54px]"
          onScroll={(e) => {
            const i = Math.round(e.currentTarget.scrollTop / 36);
            if (i !== value && i >= 0 && i < items.length) onChange(i);
          }}
          ref={(el) => {
            if (el && Math.abs(el.scrollTop - value * 36) > 18 && !el.dataset.init) {
              el.scrollTop = value * 36;
              el.dataset.init = "1";
            }
          }}
        >
          {items.map((it, i) => (
            <button key={i} type="button" onClick={(e) => { e.currentTarget.parentElement!.scrollTo({ top: i * 36, behavior: "smooth" }); onChange(i); }}
              className={cn("flex h-9 w-full snap-center items-center justify-center text-sm transition-all", i === value ? "font-bold text-indigo" : "text-ink-muted/60")}>
              {it}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DobPicker({ widget, lang, active, onAnswer }: WidgetProps<"dob">) {
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 63 }, (_, i) => thisYear - 18 - i);
  const [d, setD] = useState(14);
  const [m, setM] = useState(5);
  const [y, setY] = useState(years.indexOf(1990));
  const iso = `${years[y]}-${String(m + 1).padStart(2, "0")}-${String(d + 1).padStart(2, "0")}`;
  const age = ageFrom(iso);
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-[var(--shadow-soft)]">
      <p className="text-sm font-semibold text-ink">{t(lang, "dobTitle")}</p>
      <div className="mt-3 flex gap-2">
        <Wheel label={t(lang, "day")} items={Array.from({ length: 31 }, (_, i) => i + 1)} value={d} onChange={setD} />
        <Wheel label={t(lang, "month")} items={MONTHS} value={m} onChange={setM} />
        <Wheel label={t(lang, "year")} items={years} value={y} onChange={setY} />
      </div>
      <motion.button type="button" whileTap={{ scale: 0.97 }} disabled={!active}
        onClick={() => onAnswer({ text: `${d + 1} ${MONTHS[m]} ${years[y]}`, data: { dob: iso }, widgetId: widget.id }, `${d + 1} ${MONTHS[m]} ${years[y]} · ${age}`)}
        className="mt-4 w-full rounded-xl bg-indigo py-2.5 text-sm font-semibold text-white disabled:opacity-50">
        {t(lang, "continue")} · {age} {t(lang, "years")}
      </motion.button>
    </motion.div>
  );
}
