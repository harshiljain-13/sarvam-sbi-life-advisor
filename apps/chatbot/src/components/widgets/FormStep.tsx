"use client";

import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { MapPin, Loader2 } from "lucide-react";
import type { FormField, Lang } from "@/lib/types";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";
import { ageFrom, cn, groupIN, inr } from "@/lib/format";
import { DateField } from "./DateField";

type Vals = Record<string, string>;
type Pin = { city: string; state: string; localities: string[] } | "loading" | "missing" | null;

const LIST_SEP = ", ";

function visible(f: FormField, v: Vals): boolean {
  if (!f.showIf) return true;
  const dep = v[f.showIf.key] ?? "";
  if (f.showIf.minor) return !!dep && ageFrom(dep) < 18;
  if (f.showIf.includes) return dep.split(LIST_SEP).includes(f.showIf.includes);
  return true;
}

// Returns an error message, or "" when the value is fine.
function check(f: FormField, raw: string, lang: Lang): string {
  const v = raw.trim();
  if (!v) return f.optional ? "" : f.type === "select" || f.type === "multi" ? t(lang, "errPick") : t(lang, "errRequired");
  const bad = f.error || t(lang, "errFormat");
  if (f.pattern && !new RegExp(f.pattern).test(v)) return bad;
  if (f.type === "email" && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v)) return f.error || t(lang, "errEmail");
  if (f.type === "pincode" && !/^[1-9]\d{5}$/.test(v)) return t(lang, "errPincode");
  if (["number", "money", "height"].includes(f.type)) {
    const n = Number(v);
    if (Number.isNaN(n)) return bad;
    if (f.min != null && n < f.min) return f.error || t(lang, "errMin").replace("{n}", f.type === "money" ? inr(f.min, lang) : String(f.min));
    if (f.max != null && n > f.max) return f.error || t(lang, "errMax").replace("{n}", f.type === "money" ? inr(f.max, lang) : String(f.max));
  }
  return "";
}

// Common email domain typos → suggestion.
const DOMAINS: Record<string, string> = { "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gamil.com": "gmail.com", "gmail.co": "gmail.com", "yaho.com": "yahoo.com", "yahoo.co": "yahoo.com", "hotmial.com": "hotmail.com", "outlok.com": "outlook.com", "rediffmail.co": "rediffmail.com" };
function emailFix(v: string): string | null {
  const [u, d] = v.split("@");
  return u && d && DOMAINS[d.toLowerCase()] ? `${u}@${DOMAINS[d.toLowerCase()]}` : null;
}

function HeightInput({ id, value, onChange, disabled, lang, bad }: { id: string; value: string; onChange: (cm: string) => void; disabled: boolean; lang: Lang; bad: boolean }) {
  const [unit, setUnit] = useState<"ft" | "cm">("ft");
  const cm = Number(value) || 0;
  const totalIn = cm ? Math.round(cm / 2.54) : 0;
  const ft = cm ? Math.floor(totalIn / 12) : "";
  const inch = cm ? totalIn % 12 : "";
  const sel = cn("rounded-xl border bg-canvas px-3 py-2.5 text-sm outline-none focus:border-sky focus:bg-white focus:ring-2 focus:ring-sky/20", bad ? "border-bad" : "border-line");
  return (
    <div className="mt-1 flex items-center gap-2">
      {unit === "ft" ? (
        <>
          <select id={id} aria-label={t(lang, "feet")} disabled={disabled} className={sel} value={ft}
            onChange={(e) => onChange(String(Math.round((Number(e.target.value) * 12 + (Number(inch) || 0)) * 2.54)))}>
            <option value="" disabled>{t(lang, "feet")}</option>
            {[4, 5, 6, 7].map((n) => <option key={n} value={n}>{n} ft</option>)}
          </select>
          <select aria-label={t(lang, "inches")} disabled={disabled || ft === ""} className={sel} value={inch}
            onChange={(e) => onChange(String(Math.round(((Number(ft) || 5) * 12 + Number(e.target.value)) * 2.54)))}>
            <option value="" disabled>in</option>
            {Array.from({ length: 12 }, (_, n) => <option key={n} value={n}>{n} in</option>)}
          </select>
        </>
      ) : (
        <input id={id} inputMode="numeric" maxLength={3} disabled={disabled} value={value} placeholder="170" onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 3))} className={cn(sel, "w-24")} />
      )}
      <div className="ml-auto flex rounded-full bg-canvas p-0.5 text-xs" role="group" aria-label={t(lang, "unit")}>
        {(["ft", "cm"] as const).map((u) => (
          <button key={u} type="button" aria-pressed={unit === u} onClick={() => setUnit(u)} className={cn("rounded-full px-2.5 py-1 font-semibold", unit === u ? "bg-white text-indigo shadow-sm" : "text-ink-muted")}>
            {u === "ft" ? "ft + in" : "cm"}
          </button>
        ))}
      </div>
    </div>
  );
}

export function FormStep({ widget, lang, active, onAnswer }: WidgetProps<"form">) {
  const [vals, setVals] = useState<Vals>(() => Object.fromEntries(widget.fields.map((f) => [f.key, f.value ?? ""])));
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [pin, setPin] = useState<Pin>(null);
  const [tried, setTried] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const set = (k: string, v: string) => setVals((x) => ({ ...x, [k]: v }));

  const pinField = widget.fields.find((f) => f.type === "pincode");
  const pinVal = pinField ? vals[pinField.key] : "";

  // Pincode → city, state and the post offices in it (server-side India Post directory).
  useEffect(() => {
    if (!pinVal || !/^[1-9]\d{5}$/.test(pinVal)) return;
    let gone = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the spinner while the lookup runs
    setPin("loading");
    fetch(`/api/pincode/${pinVal}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { city: string; state: string; localities: string[] } | null) => {
        if (gone) return;
        if (!d) { setPin("missing"); return; }
        setPin(d);
        setVals((x) => ({
          ...x,
          city: d.city,
          state: d.state,
          locality: d.localities.includes(x.locality ?? "") ? x.locality : d.localities.length === 1 ? d.localities[0] : "",
        }));
      })
      .catch(() => !gone && setPin("missing"));
    return () => { gone = true; };
  }, [pinVal]);

  const shown = widget.fields.filter((f) => visible(f, vals));
  const errs = Object.fromEntries(shown.map((f) => [f.key, check(f, vals[f.key] ?? "", lang)]));
  if (pinField && pin === "missing" && !errs[pinField.key]) errs[pinField.key] = t(lang, "errPinUnknown");
  const nBad = Object.values(errs).filter(Boolean).length;
  const pct = ((widget.step - 1) / widget.total) * 100;

  const summary = () => {
    const parts = shown.filter((f) => f.echo && vals[f.key]).map((f) => {
      const v = vals[f.key];
      const shownV = f.echo === "mask" ? `${f.label} ••••${v.slice(-4)}` : f.type === "money" ? inr(Number(v), lang) : v;
      return f.echoLabel ? `${f.echoLabel}: ${shownV}` : shownV;
    });
    return parts.length ? parts.join(" · ") : `✓ ${widget.title}`;
  };

  return (
    <motion.form
      ref={formRef}
      noValidate
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (nBad) {
          setTried(true);
          setTouched(Object.fromEntries(shown.map((f) => [f.key, true])));
          const first = shown.find((f) => errs[f.key]);
          if (first) formRef.current?.querySelector<HTMLElement>(`#${CSS.escape(`${widget.id}-${first.key}`)}, [aria-labelledby="${widget.id}-${first.key}-l"] button`)?.focus();
          return;
        }
        const out = Object.fromEntries(shown.map((f) => [f.key, (vals[f.key] ?? "").trim()]));
        onAnswer({ text: summary(), data: { form: out }, widgetId: widget.id }, "");
      }}
      className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-[var(--shadow-soft)]"
    >
      <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
        <span>{t(lang, "step")} {widget.step} {t(lang, "of")} {widget.total}</span>
        <span className="font-semibold text-ink">{widget.title}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-indigo-50">
        <motion.div className="h-full rounded-full brand-gradient" initial={{ width: `${pct}%` }} animate={{ width: `${(widget.step / widget.total) * 100}%` }} transition={{ duration: 0.6, ease: "easeOut" }} />
      </div>
      <div className="mt-4 space-y-1">
        {shown.map((f, i) => {
          const id = `${widget.id}-${f.key}`;
          const err = touched[f.key] ? errs[f.key] : "";
          const box = cn("mt-1 w-full rounded-xl border bg-canvas px-3 py-2.5 text-sm outline-none transition focus:bg-white", err ? "border-bad" : "border-line focus:border-sky focus:ring-2 focus:ring-sky/20");
          const blur = () => setTouched((x) => ({ ...x, [f.key]: true }));
          const v = vals[f.key] ?? "";
          let control: React.ReactNode;
          let below: React.ReactNode = f.hint ? <span className="text-ink-muted">{f.hint}</span> : null;

          if (f.type === "select" || f.type === "multi") {
            const picked = f.type === "multi" ? (v ? v.split(LIST_SEP) : []) : [v];
            control = (
              <div role={f.type === "multi" ? "group" : "radiogroup"} aria-labelledby={`${id}-l`} className="mt-1 flex flex-wrap gap-1.5">
                {f.options!.map((o) => {
                  const on = picked.includes(o);
                  return (
                    <button key={o} type="button" role={f.type === "multi" ? "checkbox" : "radio"} aria-checked={on} disabled={!active}
                      onClick={() => {
                        blur();
                        if (f.type === "select") return set(f.key, o);
                        let next = on ? picked.filter((x) => x !== o) : [...picked.filter((x) => x !== f.exclusive), o];
                        if (o === f.exclusive && !on) next = [o];
                        set(f.key, next.join(LIST_SEP));
                      }}
                      className={cn("rounded-full border px-3 py-1.5 text-sm transition", on ? "border-indigo bg-indigo text-white" : "border-line hover:border-sky")}>{o}</button>
                  );
                })}
              </div>
            );
            if (f.type === "multi" && !below) below = <span className="text-ink-muted">{t(lang, "pickAll")}</span>;
          } else if (f.type === "date") {
            control = <div className="mt-1"><DateField lang={lang} id={id} value={v} minAge={f.min} maxAge={f.max} disabled={!active} labelledBy={`${id}-l`} onChange={(iso) => { set(f.key, iso); }} /></div>;
          } else if (f.type === "height") {
            control = <HeightInput id={id} value={v} onChange={(cm) => { set(f.key, cm); blur(); }} disabled={!active} lang={lang} bad={!!err} />;
            if (v) below = <span className="text-ink-muted">{v} cm</span>;
          } else if (f.type === "locality" && pin && typeof pin === "object" && pin.localities.length > 1) {
            control = (
              <select id={id} disabled={!active} value={v} onBlur={blur} onChange={(e) => set(f.key, e.target.value)} className={box}>
                <option value="" disabled>{t(lang, "pickLocality")}</option>
                {pin.localities.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            );
          } else if (f.type === "money") {
            control = (
              <div className={cn(box, "flex items-center gap-1")}>
                <span className="text-ink-muted">₹</span>
                <input id={id} inputMode="numeric" disabled={!active} value={groupIN(v)} placeholder={f.placeholder} onBlur={blur}
                  onChange={(e) => set(f.key, e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 10))}
                  className="w-full bg-transparent tabular outline-none" />
              </div>
            );
            if (v && Number(v) >= 1e5) below = <span className="text-ink-muted">{inr(Number(v), lang)}{f.hint ? ` · ${f.hint}` : ""}</span>;
          } else {
            const isPin = f.type === "pincode";
            const numeric = f.type === "number" || f.type === "tel" || isPin;
            control = (
              <div className="relative">
                <input
                  id={id}
                  type={f.type === "email" ? "email" : f.type === "tel" ? "tel" : "text"}
                  inputMode={f.type === "email" ? "email" : numeric ? (f.key === "weight" ? "decimal" : "numeric") : undefined}
                  autoComplete={f.autoComplete ?? (isPin ? "postal-code" : "off")}
                  autoCapitalize={f.upper ? "characters" : f.type === "email" ? "none" : undefined}
                  spellCheck={f.type === "email" || f.upper ? false : undefined}
                  maxLength={f.maxLength ?? (isPin ? 6 : undefined)}
                  value={v}
                  placeholder={f.placeholder}
                  disabled={!active}
                  onBlur={blur}
                  onChange={(e) => {
                    let nv = e.target.value;
                    if (f.upper) nv = nv.toUpperCase().replace(/[^A-Z0-9]/g, "");
                    if (numeric) nv = nv.replace(f.key === "weight" ? /[^\d.]/g : /\D/g, "");
                    if (isPin && nv.length < 6) setPin(null);
                    set(f.key, nv);
                  }}
                  className={box}
                />
                {isPin && pin === "loading" && <Loader2 size={15} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-sky" />}
              </div>
            );
            if (isPin && pin && typeof pin === "object") below = <span className="inline-flex items-center gap-1 text-good"><MapPin size={11} /> {pin.city}, {pin.state}</span>;
            if ((f.key === "city" || f.key === "state") && pin && typeof pin === "object" && v === (f.key === "city" ? pin.city : pin.state)) below = <span className="text-ink-muted">{t(lang, "autofilled")}</span>;
            const fix = f.type === "email" ? emailFix(v) : null;
            if (fix) below = <button type="button" onClick={() => set(f.key, fix)} className="text-sky-600">{t(lang, "didYouMean")} <b>{fix}</b>?</button>;
          }

          return (
            <motion.div key={f.key} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}>
              <label htmlFor={f.type === "select" || f.type === "multi" || f.type === "date" ? undefined : id} id={`${id}-l`} className="text-xs font-medium text-ink-muted">
                {f.label}{f.optional && <span className="font-normal"> ({t(lang, "optional")})</span>}
              </label>
              {control}
              {/* Reserved line: errors appear without pushing the layout around. */}
              <span className={cn("mt-0.5 block min-h-[18px] text-[11px]", err && "text-bad")} aria-live="polite">{err || below}</span>
            </motion.div>
          );
        })}
      </div>
      {tried && nBad > 0 && <p className="mb-2 text-center text-xs text-bad">{t(lang, "fixFields").replace("{n}", String(nBad))}</p>}
      <motion.button type="submit" whileTap={{ scale: 0.97 }} disabled={!active} className="w-full rounded-xl bg-indigo py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-600 disabled:opacity-50">
        {t(lang, "continue")}
      </motion.button>
    </motion.form>
  );
}
