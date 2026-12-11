"use client";

import { motion } from "motion/react";
import { useRef, useState } from "react";
import { ArrowUp, Mic, Paperclip } from "lucide-react";
import type { Lang } from "@/lib/types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/format";

export function Composer({ lang, busy, onSend, onTyping }: { lang: Lang; busy: boolean; onSend: (text: string) => void; onTyping: (typing: boolean) => void }) {
  const [v, setV] = useState("");
  const ta = useRef<HTMLTextAreaElement>(null);
  const [tip, setTip] = useState("");
  const submit = () => {
    const text = v.trim();
    if (!text || busy) return;
    onSend(text);
    setV("");
    onTyping(false);
    if (ta.current) ta.current.style.height = "auto";
  };
  return (
    <div className="relative">
      {tip && <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="absolute -top-9 left-2 rounded-lg bg-ink px-2.5 py-1 text-xs text-white">{tip}</motion.div>}
      <div className="flex items-end gap-1.5 rounded-[22px] border border-line bg-white p-1.5 shadow-[var(--shadow-soft)] transition focus-within:border-sky/60 focus-within:shadow-[var(--shadow-lift)]">
        <button type="button" aria-label={t(lang, "attach")} onMouseEnter={() => setTip(t(lang, "attach"))} onMouseLeave={() => setTip("")} onClick={() => { setTip(lang === "hinglish" ? "Upload step par Disha poochegi" : lang === "hi" ? "अपलोड चरण पर दिशा पूछेगी" : "Disha will ask for documents at the upload step"); setTimeout(() => setTip(""), 2200); }}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-muted transition hover:bg-canvas hover:text-indigo">
          <Paperclip size={19} />
        </button>
        <textarea
          ref={ta}
          rows={1}
          value={v}
          placeholder={t(lang, "placeholder")}
          aria-label={t(lang, "placeholder")}
          onChange={(e) => {
            setV(e.target.value);
            onTyping(e.target.value.length > 0);
            e.target.style.height = "auto";
            e.target.style.height = Math.min(140, e.target.scrollHeight) + "px";
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          className="max-h-36 min-h-10 flex-1 resize-none bg-transparent py-2.5 text-[15px] leading-6 outline-none placeholder:text-ink-muted/70"
        />
        <button type="button" disabled aria-label={t(lang, "voiceSoon")} onMouseEnter={() => setTip(t(lang, "voiceSoon"))} onMouseLeave={() => setTip("")}
          className="grid h-10 w-10 shrink-0 cursor-not-allowed place-items-center rounded-full text-ink-muted/50">
          <Mic size={19} />
        </button>
        <motion.button type="button" whileTap={{ scale: 0.9 }} onClick={submit} disabled={!v.trim() || busy} aria-label={t(lang, "send")}
          animate={{ scale: v.trim() ? 1 : 0.92 }}
          className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full text-white transition-colors", v.trim() && !busy ? "brand-gradient shadow-md" : "bg-indigo-100")}>
          <ArrowUp size={19} />
        </motion.button>
      </div>
    </div>
  );
}
