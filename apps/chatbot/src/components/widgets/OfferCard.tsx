"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { ArrowDown, Check, X } from "lucide-react";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";
import { inr, inrExact } from "@/lib/format";

// A lower cover the underwriter can approve. The numbers come from the backend's offer for this application.
// A tap sends the answer straight to the server's deterministic offer step (no model in between).
export function OfferCard({ widget, lang: uiLang, active, onAnswer }: WidgetProps<"offer">) {
  // Labels in the application's language (the underwriter's message above it is in that language too).
  const lang = widget.lang ?? uiLang;
  const [sent, setSent] = useState<"accept" | "decline" | null>(null);
  const answer = (choice: "accept" | "decline") => {
    if (!active || sent) return;
    setSent(choice);
    const label = t(lang, choice === "accept" ? "offerAccepted" : "offerDeclined");
    onAnswer({ text: label, data: { offerResponse: choice, applicationId: widget.applicationId }, widgetId: widget.id }, choice === "accept" ? `✓ ${label}` : label);
  };
  const off = !active || !!sent;

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-[var(--shadow-soft)]" data-testid="offer-card">
      <p className="text-sm font-semibold text-ink">{t(lang, "offerTitle")}</p>
      <p className="text-xs text-ink-muted">{widget.product.replace("SBI Life ", "")} · {widget.applicationId}</p>
      <dl className="mt-3 rounded-xl bg-indigo-50/60 p-3">
        <div className="flex items-baseline justify-between text-sm">
          <dt className="text-ink-muted">{t(lang, "offerApplied")}</dt>
          <dd className="tabular text-ink-muted line-through">{inr(widget.previousCover, lang)}</dd>
        </div>
        <ArrowDown size={14} className="mx-auto my-1 text-ink-muted" aria-hidden />
        <div className="flex items-baseline justify-between">
          <dt className="text-sm text-ink">{t(lang, "offerNew")}</dt>
          <dd className="tabular text-lg font-bold text-indigo">{inr(widget.offeredCover, lang)}</dd>
        </div>
        <div className="mt-1 flex items-baseline justify-between text-sm">
          <dt className="text-ink-muted">{t(lang, "offerPremium")}</dt>
          <dd className="tabular font-medium text-ink">{inrExact(widget.premium)} {t(lang, "offerPerYear")}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs leading-relaxed text-ink-muted">{t(lang, "offerNote")}</p>
      <div className="mt-3 flex gap-2">
        <motion.button type="button" whileTap={{ scale: 0.97 }} disabled={off} onClick={() => answer("accept")}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo py-3 text-sm font-semibold text-white transition disabled:opacity-40">
          <Check size={15} /> {t(lang, "offerAccept")}
        </motion.button>
        <motion.button type="button" whileTap={{ scale: 0.97 }} disabled={off} onClick={() => answer("decline")}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-line px-4 py-3 text-sm font-semibold text-ink transition hover:bg-indigo-50 disabled:opacity-40">
          <X size={15} /> {t(lang, "offerDecline")}
        </motion.button>
      </div>
    </motion.div>
  );
}
