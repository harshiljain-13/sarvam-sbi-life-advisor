"use client";

import { useRef, useState } from "react";
import type { Lang } from "@/lib/types";
import { t } from "@/lib/i18n";
import { ageFrom, cn } from "@/lib/format";

type Props = {
  lang: Lang;
  id: string;
  value?: string;
  onChange: (iso: string) => void; // "" while incomplete or invalid
  minAge?: number;
  maxAge?: number;
  self?: boolean; // the customer's own DOB: lets the browser autofill it
  disabled?: boolean;
  autoFocus?: boolean;
  labelledBy?: string;
};

export function isoFromParts(d: string, m: string, y: string): string {
  if (d.length < 1 || m.length < 1 || y.length !== 4) return "";
  const dd = Number(d), mm = Number(m), yy = Number(y);
  const dt = new Date(Date.UTC(yy, mm - 1, dd));
  if (dt.getUTCFullYear() !== yy || dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd) return "";
  return `${yy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

// Typed DD / MM / YYYY with a numeric keypad and auto-advance. Faster than wheels on desktop and
// mobile, starts empty so nobody submits a default date by accident, and rejects impossible dates.
export function DateField({ lang, id, value, onChange, minAge, maxAge, self, disabled, autoFocus, labelledBy }: Props) {
  const [y0, m0, d0] = (value ?? "").split("-");
  const [d, setD] = useState(d0 ?? "");
  const [m, setM] = useState(m0 ?? "");
  const [y, setY] = useState(y0 ?? "");
  const mRef = useRef<HTMLInputElement>(null);
  const yRef = useRef<HTMLInputElement>(null);

  const iso = isoFromParts(d, m, y);
  const age = iso ? ageFrom(iso) : null;
  const complete = d.length > 0 && m.length > 0 && y.length === 4;
  let err = "";
  if (complete && !iso) err = t(lang, "errDate");
  else if (age != null && minAge != null && age < minAge) err = t(lang, "errAgeMin").replace("{n}", String(minAge));
  else if (age != null && maxAge != null && age > maxAge) err = t(lang, "errAgeMax").replace("{n}", String(maxAge));

  const emit = (dd: string, mm: string, yy: string) => {
    const v = isoFromParts(dd, mm, yy);
    const a = v ? ageFrom(v) : null;
    const ok = v && !(a != null && minAge != null && a < minAge) && !(a != null && maxAge != null && a > maxAge);
    onChange(ok ? v : "");
  };
  const digits = (s: string, n: number) => s.replace(/\D/g, "").slice(0, n);
  const box = "rounded-xl border bg-canvas px-2 py-2.5 text-center text-sm tabular outline-none transition focus:bg-white focus:border-sky focus:ring-2 focus:ring-sky/20";

  return (
    <div role="group" aria-labelledby={labelledBy}>
      <div className="flex items-end gap-2">
        <label className="w-14">
          <span className="mb-1 block text-center text-[11px] text-ink-muted">{t(lang, "day")}</span>
          <input id={id} autoFocus={autoFocus} disabled={disabled} inputMode="numeric" autoComplete={self ? "bday-day" : "off"} placeholder="DD" value={d}
            className={cn(box, "w-full", err ? "border-bad" : "border-line")}
            onChange={(e) => { const v = digits(e.target.value, 2); setD(v); emit(v, m, y); if (v.length === 2 || Number(v) > 3) mRef.current?.focus(); }} />
        </label>
        <label className="w-14">
          <span className="mb-1 block text-center text-[11px] text-ink-muted">{t(lang, "month")}</span>
          <input ref={mRef} disabled={disabled} inputMode="numeric" autoComplete={self ? "bday-month" : "off"} placeholder="MM" value={m}
            className={cn(box, "w-full", err ? "border-bad" : "border-line")}
            onKeyDown={(e) => { if (e.key === "Backspace" && !m) (e.currentTarget.closest("[role=group]")?.querySelector("input") as HTMLInputElement | null)?.focus(); }}
            onChange={(e) => { const v = digits(e.target.value, 2); setM(v); emit(d, v, y); if (v.length === 2 || Number(v) > 1) yRef.current?.focus(); }} />
        </label>
        <label className="w-20">
          <span className="mb-1 block text-center text-[11px] text-ink-muted">{t(lang, "year")}</span>
          <input ref={yRef} disabled={disabled} inputMode="numeric" autoComplete={self ? "bday-year" : "off"} placeholder="YYYY" value={y}
            className={cn(box, "w-full", err ? "border-bad" : "border-line")}
            onKeyDown={(e) => { if (e.key === "Backspace" && !y) mRef.current?.focus(); }}
            onChange={(e) => { const v = digits(e.target.value, 4); setY(v); emit(d, m, v); }} />
        </label>
        {age != null && !err && <span className="pb-2.5 text-xs font-medium text-good">{age} {t(lang, "years")}</span>}
      </div>
      <span className={cn("mt-1 block min-h-4 text-[11px]", err ? "text-bad" : "text-transparent")} aria-live="polite">{err || "·"}</span>
    </div>
  );
}
