"use client";

import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Smartphone, KeyRound, Pencil } from "lucide-react";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";
import { cn, fmtDate, maskDob } from "@/lib/format";
import { DateField } from "./DateField";

const APP_ID_RE = /^SBIL-\d{4}-\d{6}$/;

// "sbil2026004812" → "SBIL-2026-004812" as the customer types.
function formatAppId(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const letters = s.slice(0, 4);
  const rest = s.slice(4).replace(/\D/g, "");
  let out = letters;
  if (rest.length) out += "-" + rest.slice(0, 4);
  if (rest.length > 4) out += "-" + rest.slice(4, 10);
  return out;
}

export function OtpWidget({ widget, lang, active, onAnswer }: WidgetProps<"otp">) {
  const [mobile, setMobile] = useState("");
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [alt, setAlt] = useState(false);
  const [appId, setAppId] = useState("");
  const [dob, setDob] = useState("");
  const [wait, setWait] = useState(30);
  const [resent, setResent] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const sentRef = useRef(false);
  const validMobile = /^[6-9]\d{9}$/.test(mobile);
  const mobileErr = mobile.length === 10 && !validMobile ? t(lang, "errMobile") : "";
  const forStatus = widget.purpose === "status";

  useEffect(() => {
    if (!widget.mobile || wait <= 0) return;
    const h = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(h);
  }, [wait, widget.mobile]);

  if (!widget.mobile) {
    const sendMobile = () => validMobile && onAnswer({ text: `+91 ${mobile.slice(0, 5)} ${mobile.slice(5)}`, data: { mobile }, widgetId: widget.id }, "");
    const sendApp = () => APP_ID_RE.test(appId) && dob && onAnswer({ text: `${appId} · ${maskDob(dob)}`, data: { lookupAppId: appId, dob }, widgetId: widget.id }, "");
    return (
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-[var(--shadow-soft)]">
        {!alt ? (
          <form onSubmit={(e) => { e.preventDefault(); sendMobile(); }}>
            <label htmlFor={`${widget.id}-m`} className="flex items-center gap-2 text-sm font-semibold"><Smartphone size={16} className="text-sky" /> {t(lang, "mobile")}</label>
            <div className={cn("mt-3 flex items-center gap-2 rounded-xl border px-3 focus-within:ring-2 focus-within:ring-sky/20", mobileErr ? "border-bad" : "border-line focus-within:border-sky")}>
              <span className="text-sm text-ink-muted">+91</span>
              <input id={`${widget.id}-m`} type="tel" inputMode="numeric" autoComplete="tel-national" autoFocus={active} maxLength={10} value={mobile} disabled={!active}
                onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "").slice(0, 10))}
                className="w-full bg-transparent py-2.5 text-base tracking-wider outline-none" placeholder="98765 00001" />
            </div>
            <span className={cn("mt-1 block min-h-4 text-[11px]", mobileErr ? "text-bad" : "text-ink-muted")}>{mobileErr || "Demo: 9876500001 (under review) · 9876500002 (saved draft) · any other"}</span>
            <button type="submit" disabled={!active || !validMobile}
              className="mt-2 w-full rounded-xl bg-indigo py-2.5 text-sm font-semibold text-white transition disabled:opacity-40">{t(lang, "sendOtp")}</button>
            {forStatus && (
              <button type="button" onClick={() => setAlt(true)} className="mt-2 w-full text-center text-xs font-medium text-sky-600">{t(lang, "useAppId")}</button>
            )}
          </form>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); sendApp(); }}>
            <label htmlFor={`${widget.id}-a`} className="text-sm font-semibold">{t(lang, "appId")}</label>
            <input id={`${widget.id}-a`} value={appId} autoFocus autoCapitalize="characters" spellCheck={false} maxLength={16}
              onChange={(e) => setAppId(formatAppId(e.target.value))} placeholder="e.g. SBIL-2026-004812"
              className="mt-2 w-full rounded-xl border border-line px-3 py-2.5 text-sm tracking-wide outline-none placeholder:text-ink-muted/50 focus:border-sky focus:ring-2 focus:ring-sky/20" />
            <p id={`${widget.id}-dl`} className="mt-3 text-sm font-semibold">{t(lang, "dobTitle")}</p>
            <div className="mt-1"><DateField lang={lang} id={`${widget.id}-d`} self onChange={setDob} disabled={!active} labelledBy={`${widget.id}-dl`} /></div>
            <p className="text-[11px] text-ink-muted">Demo: SBIL-2026-004812 · {fmtDate("1988-06-14")}</p>
            <button type="submit" disabled={!active || !APP_ID_RE.test(appId) || !dob}
              className="mt-3 w-full rounded-xl bg-indigo py-2.5 text-sm font-semibold text-white disabled:opacity-40">{t(lang, "verify")}</button>
            <button type="button" onClick={() => setAlt(false)} className="mt-2 w-full text-center text-xs font-medium text-sky-600">← {t(lang, "mobile")}</button>
          </form>
        )}
      </motion.div>
    );
  }

  const verify = (c: string) => {
    if (c.length !== 6 || sentRef.current) return;
    sentRef.current = true;
    onAnswer({ text: "••••••", data: { otp: c }, widgetId: widget.id }, "");
  };
  const set = (i: number, v: string) => {
    const clean = v.replace(/\D/g, "");
    if (clean.length > 1) {
      const arr = clean.slice(0, 6).split("");
      const next = [...arr, ...Array(6 - arr.length).fill("")];
      setDigits(next);
      refs.current[Math.min(5, arr.length)]?.focus();
      if (arr.length === 6) verify(next.join(""));
      return;
    }
    const next = digits.slice();
    next[i] = clean;
    setDigits(next);
    if (clean && i < 5) refs.current[i + 1]?.focus();
    if (next.every(Boolean)) verify(next.join(""));
  };

  return (
    <motion.form
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
      onSubmit={(e) => { e.preventDefault(); verify(digits.join("")); }}
      className="w-full max-w-sm rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-[var(--shadow-soft)]"
    >
      <p className="flex items-center gap-2 text-sm font-semibold"><KeyRound size={16} className="text-sky" /> {t(lang, "otpTitle")}</p>
      <p className="mt-1 flex items-center gap-2 text-xs text-ink-muted">
        {t(lang, "otpSent")} +91 {widget.mobile.slice(0, 2)}xxxxxx{widget.mobile.slice(-2)}
        <button type="button" disabled={!active} onClick={() => onAnswer({ text: t(lang, "changeNumber"), data: { changeMobile: true }, widgetId: widget.id }, "")}
          className="inline-flex items-center gap-1 font-medium text-sky-600"><Pencil size={11} /> {t(lang, "edit")}</button>
      </p>
      <div className="mt-3 flex justify-between gap-2">
        {digits.map((d, i) => (
          <motion.input
            key={i}
            ref={(el) => { refs.current[i] = el; }}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            autoFocus={i === 0 && active}
            value={d}
            disabled={!active}
            aria-label={`OTP digit ${i + 1}`}
            onChange={(e) => set(i, e.target.value)}
            onKeyDown={(e) => { if (e.key === "Backspace" && !d && i > 0) refs.current[i - 1]?.focus(); }}
            animate={d ? { scale: [1, 1.12, 1], borderColor: "#00b4ee" } : { borderColor: "#e7e8f0" }}
            className="h-12 w-11 rounded-xl border-2 bg-canvas text-center text-lg font-bold text-indigo outline-none focus:bg-white"
          />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between text-xs">
        <span className="rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-600">{t(lang, "demoOtp")}: {widget.demoOtp}</span>
        {wait > 0 ? (
          <span className="text-ink-muted">{t(lang, "resendIn")} 0:{String(wait).padStart(2, "0")}</span>
        ) : (
          <button type="button" onClick={() => { setWait(30); setResent(true); }} className="font-medium text-sky-600">{resent ? t(lang, "codeResent") : t(lang, "resend")}</button>
        )}
      </div>
      <button type="submit" disabled={!active || digits.join("").length !== 6}
        className="mt-3 w-full rounded-xl bg-indigo py-2.5 text-sm font-semibold text-white disabled:opacity-40">{t(lang, "verify")}</button>
    </motion.form>
  );
}
