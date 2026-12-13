"use client";

import { motion } from "motion/react";
import { useState } from "react";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";
import { ageFrom, fmtDate } from "@/lib/format";
import { DateField } from "./DateField";

export function DobPicker({ widget, lang, active, onAnswer }: WidgetProps<"dob">) {
  const [iso, setIso] = useState("");
  const submit = () => iso && onAnswer({ text: fmtDate(iso, lang), data: { dob: iso }, widgetId: widget.id }, "");
  return (
    <motion.form
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
      onSubmit={(e) => { e.preventDefault(); submit(); }}
      className="w-full max-w-sm rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-[var(--shadow-soft)]"
    >
      <p id={`${widget.id}-l`} className="text-sm font-semibold text-ink">{t(lang, "dobTitle")}</p>
      <div className="mt-3">
        <DateField lang={lang} id={`${widget.id}-d`} self autoFocus={active} disabled={!active} minAge={18} maxAge={80} onChange={setIso} labelledBy={`${widget.id}-l`} />
      </div>
      <motion.button type="submit" whileTap={{ scale: 0.97 }} disabled={!active || !iso}
        className="mt-2 w-full rounded-xl bg-indigo py-2.5 text-sm font-semibold text-white transition disabled:opacity-50">
        {iso ? `${t(lang, "continue")} · ${ageFrom(iso)} ${t(lang, "years")}` : t(lang, "continue")}
      </motion.button>
    </motion.form>
  );
}
