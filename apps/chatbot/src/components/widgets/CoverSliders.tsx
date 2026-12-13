"use client";

import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";
import { inr, inrExact, cn } from "@/lib/format";
import { COVER_STEPS } from "@/lib/products";

export function CoverSliders({ widget, lang, sid, active, onAnswer }: WidgetProps<"cover">) {
  const steps = useMemo(() => COVER_STEPS.filter((c) => c >= widget.minCover && c <= widget.maxCover), [widget]);
  const [ci, setCi] = useState(Math.max(0, steps.findIndex((c) => c >= widget.cover)));
  const [term, setTerm] = useState(widget.term);
  const [riders, setRiders] = useState<string[]>(widget.selectedRiders ?? []);
  const [monthly, setMonthly] = useState(false);
  const [premium, setPremium] = useState<number | null>(null);
  const [payout, setPayout] = useState<number | null>(null);
  const annuity = !!widget.annuity;
  const [riderCost, setRiderCost] = useState<Record<string, number>>({});
  const [failed, setFailed] = useState(false);
  const mv = useMotionValue(0);
  const shown = useTransform(mv, (v) => inrExact(v));
  const cover = steps[ci] ?? widget.cover;

  useEffect(() => {
    const h = setTimeout(async () => {
      try {
        const r = await fetch("/api/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sid, productId: widget.productId, cover, term, riders }) });
        if (!r.ok) throw new Error();
        const q = (await r.json()) as { premium: number; riders?: Record<string, number>; payout?: number };
        setPremium(q.premium);
        setPayout(q.payout ?? null);
        if (q.riders) setRiderCost(q.riders);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    }, 300);
    return () => clearTimeout(h);
  }, [cover, term, riders, sid, widget.productId]);

  useEffect(() => {
    // An annuity's big number is the pension it pays (no loading for monthly); otherwise the premium.
    const base = annuity ? payout : premium;
    if (base == null) return;
    const target = monthly ? (annuity ? base / 12 : base / 12 * 1.04) : base;
    const c = animate(mv, target, { duration: 0.35, ease: "easeOut" });
    return c.stop;
  }, [premium, payout, annuity, monthly, mv]);

  const fillC = steps.length > 1 ? (ci / (steps.length - 1)) * 100 : 100;
  const fillT = ((term - widget.minTerm) / Math.max(1, widget.maxTerm - widget.minTerm)) * 100;
  // Recommended band (10-15x income) drawn on the cover track, as slider positions.
  const pos = (c: number) => (steps.length > 1 ? (Math.max(0, steps.findIndex((x) => x >= c)) / (steps.length - 1)) * 100 : 0);
  const band = widget.suggested ? [pos(widget.suggested[0]), Math.max(pos(widget.suggested[0]) + 4, pos(widget.suggested[1]))] : null;
  const inBand = widget.suggested ? cover >= widget.suggested[0] && cover <= widget.suggested[1] * 1.34 : false;
  const tillAge = widget.age != null ? widget.age + term : null;

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-[var(--shadow-soft)]">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{widget.productName.replace("SBI Life ", "")}</p>
      <div className="mt-3 rounded-2xl bg-indigo-50 p-4 text-center">
        <div className="flex justify-center gap-1 text-xs">
          {[false, true].map((m) => (
            <button key={String(m)} type="button" onClick={() => setMonthly(m)} className={cn("rounded-full px-3 py-1 font-semibold transition", monthly === m ? "bg-white text-indigo shadow-sm" : "text-ink-muted")}>
              {m ? t(lang, "monthly") : t(lang, "yearly")}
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
        {annuity && <p className="mt-1 text-xs font-semibold text-indigo">{t(lang, "pensionYouGet")}</p>}
        <p className="mt-1 text-[11px] text-ink-muted">{annuity ? t(lang, "annuityNote") : t(lang, "indicative")}</p>
      </div>

      <label className="mt-5 block">
        <div className="flex justify-between text-sm"><span className="text-ink-muted">{annuity ? t(lang, "purchasePrice") : t(lang, "cover")}</span><span className="tabular font-bold text-ink">{inr(cover, lang)}</span></div>
        <input type="range" className="slider mt-3 w-full" min={0} max={steps.length - 1} value={ci} aria-valuetext={inr(cover, lang)} disabled={!active} style={{ ["--fill" as string]: `${fillC}%` }} onChange={(e) => setCi(Number(e.target.value))} />
        {band && (
          <div aria-hidden className="relative mx-[11px] mt-1.5 h-1">
            <span className="absolute h-1 rounded-full bg-good/60" style={{ left: `${band[0]}%`, width: `${band[1] - band[0]}%` }} />
          </div>
        )}
        {widget.suggested && (
          <span className={cn("mt-1 block text-[11px]", inBand ? "text-good" : "text-ink-muted")}>
            {inBand ? "✓ " : ""}{t(lang, "suggestedRange")}: {inr(widget.suggested[0], lang)} – {inr(widget.suggested[1], lang)}
          </span>
        )}
      </label>
      {!annuity && (<>
      <label className="mt-5 block">
        <div className="flex justify-between text-sm">
          <span className="text-ink-muted">{tillAge != null && widget.isTerm ? t(lang, "coverTill") : t(lang, "term")}</span>
          <span className="tabular font-bold text-ink">
            {tillAge != null && widget.isTerm ? <>{t(lang, "age")} {tillAge} <span className="font-normal text-ink-muted">· {term} {t(lang, "years")}</span></> : <>{term} {t(lang, "years")}</>}
          </span>
        </div>
        <input type="range" className="slider mt-3 w-full" min={widget.minTerm} max={widget.maxTerm} value={term} disabled={!active} style={{ ["--fill" as string]: `${fillT}%` }} onChange={(e) => setTerm(Number(e.target.value))} />
      </label>

      {widget.riders.length > 0 && <p className="mt-5 text-sm text-ink-muted">{t(lang, "riders")}</p>}
      <div className="mt-2 space-y-2">
        {widget.riders.map((r) => {
          const on = riders.includes(r.id);
          return (
            <button key={r.id} type="button" disabled={!active} onClick={() => setRiders((x) => (on ? x.filter((y) => y !== r.id) : [...x, r.id]))}
              aria-pressed={on}
              className={cn("flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition", on ? "border-sky bg-sky-50" : "border-line")}>
              <span className="min-w-0">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span>{r.label}</span>
                  {riderCost[r.id] != null && <span className="tabular text-xs font-semibold text-indigo">+{inrExact(monthly ? riderCost[r.id] / 12 * 1.04 : riderCost[r.id])}{monthly ? t(lang, "perMonth") : t(lang, "perYear")}</span>}
                </span>
                {r.desc && <span className="mt-0.5 block text-[11px] leading-snug text-ink-muted">{r.desc}</span>}
              </span>
              <span className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", on ? "bg-sky" : "bg-indigo-100")}>
                <motion.span layout transition={{ type: "spring", stiffness: 500, damping: 30 }} className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow", on ? "right-0.5" : "left-0.5")} />
              </span>
            </button>
          );
        })}
      </div>
      </>)}

      <motion.button
        type="button"
        whileTap={{ scale: 0.97 }}
        disabled={!active}
        onClick={() => {
          const span = tillAge != null && widget.isTerm ? `${t(lang, "coverTill")} ${tillAge}` : `${term} ${t(lang, "years")}`;
          if (annuity) {
            onAnswer({ text: `${t(lang, "purchasePrice")} ${inr(cover, lang)}${payout ? ` · ${inrExact(payout)}${t(lang, "perYear")}` : ""}`, data: { cover, term, riders: [] }, widgetId: widget.id }, "");
            return;
          }
          onAnswer({ text: `${inr(cover, lang)} · ${span}${premium ? ` · ${inrExact(premium)}${t(lang, "perYear")}` : ""}`, data: { cover, term, riders }, widgetId: widget.id }, "");
        }}
        className="mt-5 w-full rounded-xl bg-indigo py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-600 disabled:opacity-50"
      >
        {t(lang, "continue")}
      </motion.button>
    </motion.div>
  );
}
