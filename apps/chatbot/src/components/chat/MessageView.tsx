"use client";

import { motion } from "motion/react";
import { RotateCcw } from "lucide-react";
import type { ChatMessage } from "./useChat";
import type { Lang, UserTurn } from "@/lib/types";
import { ThinkingSteps } from "./ThinkingSteps";
import { SourceChips } from "./SourceChips";
import { RichText } from "./RichText";
import { WidgetView } from "../widgets";
import { DishaAvatar } from "../avatar/DishaAvatar";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/format";

type Props = {
  m: ChatMessage;
  lang: Lang;
  sid: string;
  isLast: boolean;
  /** This message holds the newest card, so its cards stay usable even after later text-only turns. */
  cardsLive?: boolean;
  answered: Record<string, string>;
  onAnswer: (turn: UserTurn, label: string) => void;
  onRetry: (turn: UserTurn) => void;
};

export function MessageView({ m, lang, sid, isLast, cardsLive, answered, onAnswer, onRetry }: Props) {
  const live = isLast || !!cardsLive;
  if (m.role === "user") {
    return (
      <motion.div initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 30 }} className="flex justify-end">
        <div className="max-w-[80%] rounded-[20px] rounded-br-md bg-indigo px-4 py-2.5 text-[15px] leading-relaxed text-white shadow-sm">{m.text}</div>
      </motion.div>
    );
  }
  const waiting = m.streaming && !m.text && !m.steps.length;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 300, damping: 30 }} className="flex gap-2.5">
      <div className="pt-1"><DishaAvatar size={28} mood="idle" /></div>
      <div className="min-w-0 flex-1">
        <ThinkingSteps steps={m.steps} collapsed={!m.streaming || !!m.text} sourceCount={m.sources.length} lang={lang} />
        {waiting && (
          <div className="inline-flex gap-1 rounded-2xl bg-white px-4 py-3 shadow-sm">
            {[0, 1, 2].map((i) => <motion.span key={i} className="h-1.5 w-1.5 rounded-full bg-indigo/40" animate={{ y: [0, -4, 0] }} transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.12 }} />)}
          </div>
        )}
        {m.text && (
          <div className="max-w-[92%] rounded-[20px] rounded-tl-md bg-white px-4 py-3 text-[15px] leading-relaxed text-ink shadow-[0_1px_2px_rgb(26_26_46/0.05)]">
            <RichText text={m.text} tail={m.streaming ? <motion.span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 bg-sky" animate={{ opacity: [1, 0] }} transition={{ duration: 0.6, repeat: Infinity }} /> : null} />
          </div>
        )}
        <SourceChips sources={m.sources} lang={lang} />
        {/* An answered widget disappears: the user's own bubble already shows what they picked. */}
        {/* Cards come after the reply: while the turn streams they wait, so quick replies never show above the text.
            Quick replies from an earlier turn vanish once a newer message is on screen. Other cards stay usable until a
            newer card replaces them, then stay visible but greyed and untappable (the status tracker keeps its PDF
            link). */}
        {!m.streaming && m.widgets.filter((w) => !answered[w.id] && (isLast || w.kind !== "chips")).map((w) => (
          <div key={w.id} className={cn("mt-3", !live && w.kind !== "tracker" && "pointer-events-none select-none opacity-55 grayscale-[30%]")} aria-disabled={!live || undefined}>
            <WidgetView widget={w} lang={lang} sid={sid} active={live} onAnswer={onAnswer} />
          </div>
        ))}
        {m.error && (
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-bad/20 bg-bad/5 px-3 py-2 text-sm text-bad">
            {t(lang, "errorGeneric")}
            {m.retryTurn && <button type="button" onClick={() => onRetry(m.retryTurn!)} className="ml-auto inline-flex items-center gap-1 font-semibold"><RotateCcw size={14} /> {t(lang, "retry")}</button>}
          </div>
        )}
      </div>
    </motion.div>
  );
}
