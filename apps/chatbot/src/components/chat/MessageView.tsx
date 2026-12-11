"use client";

import { motion } from "motion/react";
import { RotateCcw } from "lucide-react";
import type { ChatMessage } from "./useChat";
import type { Lang, UserTurn } from "@/lib/types";
import { ThinkingSteps } from "./ThinkingSteps";
import { SourceChips } from "./SourceChips";
import { WidgetView } from "../widgets";
import { DishaAvatar } from "../avatar/DishaAvatar";
import { t } from "@/lib/i18n";

type Props = {
  m: ChatMessage;
  lang: Lang;
  sid: string;
  isLast: boolean;
  answered: Record<string, string>;
  onAnswer: (turn: UserTurn, label: string) => void;
  onRetry: (turn: UserTurn) => void;
};

export function MessageView({ m, lang, sid, isLast, answered, onAnswer, onRetry }: Props) {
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
          <div className="max-w-[92%] rounded-[20px] rounded-tl-md bg-white px-4 py-3 text-[15px] leading-relaxed text-ink shadow-[0_1px_2px_rgb(26_26_46/0.05)] whitespace-pre-wrap">
            {m.text}
            {m.streaming && <motion.span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 bg-sky" animate={{ opacity: [1, 0] }} transition={{ duration: 0.6, repeat: Infinity }} />}
          </div>
        )}
        <SourceChips sources={m.sources} />
        {m.widgets.map((w) => (
          <div key={w.id} className="mt-3">
            {answered[w.id] ? (
              <motion.span initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo">
                {answered[w.id]}
              </motion.span>
            ) : (
              <WidgetView widget={w} lang={lang} sid={sid} active={isLast && !m.streaming} onAnswer={onAnswer} />
            )}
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
