"use client";

import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";
import { inr, inrExact, cn } from "@/lib/format";

const COVER_STEPS = [500000, 1000000, 1500000, 2500000, 5000000, 7500000, 10000000, 15000000, 20000000, 30000000, 50000000];

export function CoverSliders({ widget, lang, sid, active, onAnswer }: WidgetProps<"cover">) {
  const steps = useMemo(() => COVER_STEPS.filter((c) => c >= widget.minCover && c <= widget.maxCover), [widget]);
  const [ci, setCi] = useState(Math.max(0, steps.findIndex((c) => c >= widget.cover)));
  const [term, setTerm] = useState(widget.term);
  const [riders, setRiders] = useState<string[]>([]);
  const [monthly, setMonthly] = useState(false);
  const [premium, setPremium] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const mv = useMotionValue(0);
  const shown = useTransform(mv, (v) => inrExact(v));
  const cover = steps[ci] ?? widget.cover;

  useEffect(() => {
    const h = setTimeout(async () => {
      try {
        const r = await fetch("/api/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sid, productId: widget.productId, cover, term, riders }) });
        if (!r.ok) throw new Error();
        const { premium } = (await r.json()) as { premium: number };
        setPremium(premium);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    }, 300);
    return () => clearTimeout(h);
  }, [cover, term, riders, sid, widget.productId]);

  useEffect(() => {
    if (premium == null) return;
    const target = monthly ? premium / 12 * 1.04 : premium;
    const c = animate(mv, target, { duration: 0.35, ease: "easeOut" });
    return c.stop;
  }, [premium, monthly, mv]);

  const fillC = steps.length > 1 ? (ci / (steps.length - 1)) * 100 : 100;
  const fillT = ((term - widget.minTerm) / Math.max(1, widget.maxTerm - widget.minTerm)) * 100;

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-[var(--shadow-soft)]">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{widget.productName.replace("SBI Life ", "")}</p>
      <div className="mt-3 rounded-2xl bg-indigo-50 p-4 text-center">
        <div className="flex justify-center gap-1 text-xs">
          {[false, true].map((m) => (
            <button key={String(m)} type="button" onClick={() => setMonthly(m)} className={cn("rounded-full px-3 py-1 font-semibold transition", monthly === m ? "bg-white text-indigo shadow-sm" : "text-ink-muted")}>
              {m ? t(lang, "perMonth").replace("/ ", "") : t(lang, "perYear").replace("/ ", "")}
            </button>
          ))}
        </div>
        <div className="mt-2 flex items-baseline justify-center gap-1">
          {failed ? (
            <span className="text-sm text-ink-muted">Not available right now</span>
          ) : (
            <>
              <motion.span className="tabular text-3xl font-bold text-indigo">{shown}</motion.span>
              <span className="text-sm text-ink-muted">{monthly ? t(lang, "perMonth") : t(lang, "perYear")}</span>
            </>
          )}
        </div>
        <p className="mt-1 text-[11px] text-ink-muted">{t(lang, "indicative")}</p>
      </div>

      <label className="mt-5 block">
        <div className="flex justify-between text-sm"><span className="text-ink-muted">{t(lang, "cover")}</span><span className="tabular font-bold text-ink">{inr(cover)}</span></div>
        <input type="range" className="slider mt-3 w-full" min={0} max={steps.length - 1} value={ci} disabled={!active} style={{ ["--fill" as string]: `${fillC}%` }} onChange={(e) => setCi(Number(e.target.value))} />
      </label>
      <label className="mt-5 block">
        <div className="flex justify-between text-sm"><span className="text-ink-muted">{t(lang, "term")}</span><span className="tabular font-bold text-ink">{term} {t(lang, "years")}</span></div>
        <input type="range" className="slider mt-3 w-full" min={widget.minTerm} max={widget.maxTerm} value={term} disabled={!active} style={{ ["--fill" as string]: `${fillT}%` }} onChange={(e) => setTerm(Number(e.target.value))} />
      </label>

      <p className="mt-5 text-sm text-ink-muted">{t(lang, "riders")}</p>
      <div className="mt-2 space-y-2">
        {widget.riders.map((r) => {
          const on = riders.includes(r.id);
          return (
            <button key={r.id} type="button" disabled={!active} onClick={() => setRiders((x) => (on ? x.filter((y) => y !== r.id) : [...x, r.id]))}
              className={cn("flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-sm transition", on ? "border-sky bg-sky-50" : "border-line")}>
              <span>{r.label}</span>
              <span className={cn("relative h-5 w-9 rounded-full transition-colors", on ? "bg-sky" : "bg-indigo-100")}>
                <motion.span layout transition={{ type: "spring", stiffness: 500, damping: 30 }} className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow", on ? "right-0.5" : "left-0.5")} />
              </span>
            </button>
          );
        })}
      </div>

      <motion.button
        type="button"
        whileTap={{ scale: 0.97 }}
        disabled={!active}
        onClick={() => onAnswer({ text: `${inr(cover)} · ${term} ${t(lang, "years")}`, data: { cover, term, riders }, widgetId: widget.id }, `${inr(cover)} · ${term} ${t(lang, "years")}${premium ? ` · ${inrExact(premium)}${t(lang, "perYear")}` : ""}`)}
        className="mt-5 w-full rounded-xl bg-indigo py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-600 disabled:opacity-50"
      >
        {t(lang, "continue")}
      </motion.button>
    </motion.div>
  );
}
