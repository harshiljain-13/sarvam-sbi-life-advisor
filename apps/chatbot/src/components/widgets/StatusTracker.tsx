"use client";

import { motion } from "motion/react";
import { useEffect } from "react";
import { Check, X, FileDown, MessageSquare } from "lucide-react";
import confetti from "canvas-confetti";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";
import { cn, fmtDate } from "@/lib/format";

export function StatusTracker({ widget, lang: uiLang }: WidgetProps<"tracker">) {
  const lang = widget.lang ?? uiLang;
  useEffect(() => {
    if (!widget.celebrate) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    confetti({ particleCount: 90, spread: 70, origin: { y: 0.7 }, colors: ["#2a2076", "#00b4ee", "#5fd6ff", "#ffffff"], scalar: 0.9 });
  }, [widget.celebrate]);

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-[var(--shadow-soft)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">{t(lang, "appId")}</p>
          <p className="tabular text-base font-bold text-indigo">{widget.applicationId}</p>
          <p className="text-xs text-ink-muted">{widget.product.replace("SBI Life ", "")}</p>
        </div>
        {widget.pdfUrl && (
          <a href={widget.pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-600 hover:bg-sky/15">
            <FileDown size={14} /> PDF
          </a>
        )}
      </div>
      <ol className="relative mt-4">
        {widget.stages.map((s, i) => {
          const last = i === widget.stages.length - 1;
          const filled = s.state === "done";
          return (
            <li key={s.label} className="relative flex gap-3 pb-4 last:pb-0">
              {!last && (
                <span className="absolute left-[11px] top-6 h-[calc(100%-12px)] w-0.5 bg-indigo-50">
                  <motion.span className="block w-full bg-sky" initial={{ height: 0 }} animate={{ height: filled ? "100%" : "0%" }} transition={{ delay: 0.2 + i * 0.25, duration: 0.4 }} />
                </span>
              )}
              <motion.span
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.1 + i * 0.25, type: "spring", stiffness: 400, damping: 20 }}
                className={cn(
                  "relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full text-white",
                  s.state === "done" && "bg-good",
                  s.state === "current" && "bg-sky",
                  s.state === "todo" && "border-2 border-indigo-100 bg-white",
                  s.state === "rejected" && "bg-bad",
                )}
              >
                {s.state === "done" && <Check size={14} />}
                {s.state === "rejected" && <X size={14} />}
                {s.state === "current" && <motion.span className="absolute inset-0 rounded-full bg-sky" animate={{ scale: [1, 1.6], opacity: [0.5, 0] }} transition={{ duration: 1.4, repeat: Infinity }} />}
              </motion.span>
              <div className="pt-0.5">
                <p className={cn("text-sm", s.state === "todo" ? "text-ink-muted" : "font-semibold text-ink")}>{s.label}</p>
                {s.date && <p className="text-[11px] text-ink-muted">{fmtDate(s.date, lang)}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      {widget.next && (
        <div className="mt-4 rounded-xl bg-sky-50 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-600">{t(lang, "whatNext")}</p>
          <p className="mt-1 text-sm text-ink">{widget.next}</p>
        </div>
      )}
      {widget.notices && widget.notices.length > 0 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {widget.notices.map((n) => (
            <div key={n.channel} className={cn("rounded-xl p-2.5", n.channel === "whatsapp" ? "bg-[#e7fbe6]" : "bg-canvas")}>
              <p className="flex items-center gap-1 text-[11px] font-semibold text-ink-muted">
                <MessageSquare size={12} /> {n.channel === "whatsapp" ? "WhatsApp" : "SMS"} · {t(lang, "previewOnly")}
              </p>
              <p className="mt-1 line-clamp-5 text-xs text-ink">{n.text}</p>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}
