"use client";

import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Check, X, FileDown, MessageSquare } from "lucide-react";
import confetti from "canvas-confetti";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";
import { cn, fmtDate, inr, inrExact } from "@/lib/format";
import type { Lang } from "@/lib/types";

const OFFER_COPY: Record<string, { title: (n: string, o: string, p: string) => string; accept: (n: string) => string; keep: string; note: string }> = {
  en: { title: (n, o, p) => `Approve with ${n} cover at about ${p} a year (instead of ${o})?`, accept: (n) => `Accept ${n}`, keep: "Keep my cover", note: "The underwriter confirms the final decision." },
  hi: { title: (n, o, p) => `${o} की जगह ${n} कवर, लगभग ${p} सालाना प्रीमियम पर?`, accept: (n) => `${n} स्वीकार करें`, keep: "मेरा कवर ही रखें", note: "अंतिम निर्णय अंडरराइटर करेंगे।" },
  hinglish: { title: (n, o, p) => `${o} ki jagah ${n} cover, lagbhag ${p} saalana premium par?`, accept: (n) => `${n} accept karein`, keep: "Mera cover hi rakhein", note: "Final decision underwriter karenge." },
  mr: { title: (n, o, p) => `${o} ऐवजी ${n} कव्हर, सुमारे ${p} वार्षिक हप्त्यावर?`, accept: (n) => `${n} स्वीकारा`, keep: "माझे कव्हर ठेवा", note: "अंतिम निर्णय अंडररायटर घेतील." },
  ta: { title: (n, o, p) => `${o} க்கு பதிலாக ${n} காப்பீடு, ஆண்டுக்கு சுமார் ${p} பிரீமியத்தில்?`, accept: (n) => `${n} ஏற்கவும்`, keep: "என் காப்பீட்டையே வைக்கவும்", note: "இறுதி முடிவை அண்டர்ரைட்டர் எடுப்பார்." },
};
const offerCopy = (lang: Lang) => OFFER_COPY[lang] ?? OFFER_COPY.en;

export function StatusTracker({ widget, lang, active, onAnswer }: WidgetProps<"tracker">) {
  const [answered, setAnswered] = useState(false);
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
                {s.date && <p className="text-[11px] text-ink-muted">{fmtDate(s.date)}</p>}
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
      {widget.offer && (() => {
        const c = offerCopy(lang);
        const n = inr(widget.offer.cover);
        const answer = (decision: "accept" | "decline", label: string) => {
          setAnswered(true);
          onAnswer({ text: label, data: { offerDecision: decision, applicationId: widget.applicationId }, widgetId: widget.id }, label);
        };
        return (
          <div className="mt-3 rounded-xl border border-indigo-100 p-3" data-testid="offer">
            <p className="text-sm font-semibold text-ink">{c.title(n, inr(widget.offer.oldCover), inrExact(widget.offer.premium))}</p>
            <p className="mt-1 text-[11px] text-ink-muted">{c.note}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={!active || answered} onClick={() => answer("accept", c.accept(n))}
                className="rounded-full bg-indigo px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {c.accept(n)}
              </button>
              <button type="button" disabled={!active || answered} onClick={() => answer("decline", c.keep)}
                className="rounded-full border border-indigo-100 bg-white px-4 py-2 text-sm font-medium text-indigo disabled:opacity-50">
                {c.keep}
              </button>
            </div>
          </div>
        );
      })()}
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
