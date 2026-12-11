"use client";

import { motion } from "motion/react";
import { useRef, useState } from "react";
import { Smartphone, KeyRound } from "lucide-react";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";

export function OtpWidget({ widget, lang, active, onAnswer }: WidgetProps<"otp">) {
  const [mobile, setMobile] = useState("");
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [alt, setAlt] = useState(false);
  const [appId, setAppId] = useState("");
  const [dob, setDob] = useState("");
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const validMobile = /^[6-9]\d{9}$/.test(mobile);
  const isHinglish = lang === "hinglish";

  if (!widget.mobile) {
    return (
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-[var(--shadow-soft)]">
        {!alt ? (
          <>
            <p className="flex items-center gap-2 text-sm font-semibold"><Smartphone size={16} className="text-sky" /> {t(lang, "mobile")}</p>
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-line px-3 focus-within:border-sky focus-within:ring-2 focus-within:ring-sky/20">
              <span className="text-sm text-ink-muted">+91</span>
              <input inputMode="numeric" autoFocus maxLength={10} value={mobile} disabled={!active} onChange={(e) => setMobile(e.target.value.replace(/\D/g, ""))}
                className="w-full bg-transparent py-2.5 text-base tracking-wider outline-none" placeholder="98765 00001" aria-label={t(lang, "mobile")} />
            </div>
            <p className="mt-2 text-[11px] text-ink-muted">Demo: 9876500001 (returning, under review) · 9876500002 (saved draft) · any other synthetic number</p>
            <button type="button" disabled={!active || !validMobile} onClick={() => onAnswer({ text: `+91 ${mobile}`, data: { mobile }, widgetId: widget.id }, `+91 ${mobile}`)}
              className="mt-3 w-full rounded-xl bg-indigo py-2.5 text-sm font-semibold text-white transition disabled:opacity-40">{t(lang, "sendOtp")}</button>
            <button type="button" onClick={() => setAlt(true)} className="mt-2 w-full text-center text-xs font-medium text-sky-600">
              {isHinglish ? "Number badal gaya? Application ID se dekhein" : lang === "hi" ? "नंबर बदल गया? आवेदन ID से देखें" : "Changed your number? Use application ID"}
            </button>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold">{t(lang, "appId")} + DOB</p>
            <input value={appId} onChange={(e) => setAppId(e.target.value.toUpperCase())} placeholder="SBIL-2026-004812" className="mt-3 w-full rounded-xl border border-line px-3 py-2.5 text-sm outline-none focus:border-sky" />
            <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className="mt-2 w-full rounded-xl border border-line px-3 py-2.5 text-sm outline-none focus:border-sky" />
            <p className="mt-2 text-[11px] text-ink-muted">Demo: SBIL-2026-004812 · 1988-06-14</p>
            <button type="button" disabled={!active || !appId || !dob} onClick={() => onAnswer({ text: `${appId} · ${dob}`, data: { lookupAppId: appId, dob }, widgetId: widget.id }, appId)}
              className="mt-3 w-full rounded-xl bg-indigo py-2.5 text-sm font-semibold text-white disabled:opacity-40">{t(lang, "verify")}</button>
            <button type="button" onClick={() => setAlt(false)} className="mt-2 w-full text-center text-xs font-medium text-sky-600">← {t(lang, "mobile")}</button>
          </>
        )}
      </motion.div>
    );
  }

  const code = digits.join("");
  const set = (i: number, v: string) => {
    const clean = v.replace(/\D/g, "");
    if (clean.length > 1) {
      const arr = clean.slice(0, 6).split("");
      setDigits([...arr, ...Array(6 - arr.length).fill("")]);
      refs.current[Math.min(5, arr.length)]?.focus();
      return;
    }
    const next = digits.slice();
    next[i] = clean;
    setDigits(next);
    if (clean && i < 5) refs.current[i + 1]?.focus();
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-[var(--shadow-soft)]">
      <p className="flex items-center gap-2 text-sm font-semibold"><KeyRound size={16} className="text-sky" /> {t(lang, "otpTitle")}</p>
      <p className="mt-1 text-xs text-ink-muted">{t(lang, "otpSent")} +91 {widget.mobile.slice(0, 2)}xxxxxx{widget.mobile.slice(-2)}</p>
      <div className="mt-3 flex justify-between gap-2">
        {digits.map((d, i) => (
          <motion.input
            key={i}
            ref={(el) => { refs.current[i] = el; }}
            inputMode="numeric"
            autoFocus={i === 0}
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
      <div className="mt-3 flex items-center justify-between">
        <span className="rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-600">{t(lang, "demoOtp")}: {widget.demoOtp}</span>
        <button type="button" onClick={() => set(0, widget.demoOtp)} className="text-xs font-medium text-sky-600">Autofill</button>
      </div>
      <button type="button" disabled={!active || code.length !== 6} onClick={() => onAnswer({ text: "••••••", data: { otp: code }, widgetId: widget.id }, "✓ OTP")}
        className="mt-3 w-full rounded-xl bg-indigo py-2.5 text-sm font-semibold text-white disabled:opacity-40">{t(lang, "verify")}</button>
    </motion.div>
  );
}
