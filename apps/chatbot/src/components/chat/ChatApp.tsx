"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Globe, MoreVertical, Plus, Headset, X, Maximize2, Check } from "lucide-react";
import Link from "next/link";
import { useChat } from "./useChat";
import { MessageView } from "./MessageView";
import { Composer } from "./Composer";
import { Home } from "./Home";
import { DishaAvatar } from "../avatar/DishaAvatar";
import { LANGS, t } from "@/lib/i18n";
import type { UserTurn } from "@/lib/types";
import { cn } from "@/lib/format";
import { liveCardIndex } from "@/lib/live-cards";

type Props = { variant?: "page" | "panel"; onClose?: () => void; initialTopic?: string | null };

export function ChatApp({ variant = "page", onClose, initialTopic }: Props) {
  const chat = useChat();
  const { messages, send, busy, lang, changeLang, mood, setMood, answered, sid, reset } = chat;
  const liveIdx = liveCardIndex(messages);
  const [langOpen, setLangOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const sentTopic = useRef(false);
  const panel = variant === "panel";

  useEffect(() => {
    const el = scroller.current;
    if (el && messages.length) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    document.documentElement.lang = LANGS.find((l) => l.id === lang)?.htmlLang ?? "en";
  }, [lang]);

  useEffect(() => {
    if (!sid || !initialTopic || sentTopic.current) return;
    sentTopic.current = true;
    const map: Record<string, string> = { protection: "s1", child: "s2", retirement: "s3", status: "s4", savings: "s1" };
    send({ text: initialTopic === "savings" ? t(lang, "savingsStarter") : t(lang, map[initialTopic] ?? "s1"), data: { starter: initialTopic } });
  }, [sid, initialTopic, send, lang]);

  const answer = (turn: UserTurn, label: string) => send(turn, { answerLabel: label || undefined });

  return (
    <div className={cn("flex h-full flex-col bg-canvas", panel ? "rounded-[var(--radius-panel)]" : "min-h-dvh")}>
      <header className={cn("relative z-20 flex items-center gap-3 border-b border-line/70 bg-white/80 px-4 py-3 backdrop-blur-md", panel && "rounded-t-[var(--radius-panel)]")}>
        <DishaAvatar size={36} mood={mood} layoutId={messages.length ? "disha-avatar" : undefined} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold leading-tight text-ink">Disha</p>
          <p className="flex items-center gap-1.5 whitespace-nowrap text-[11px] text-ink-muted">
            <motion.span className="h-1.5 w-1.5 rounded-full bg-good" animate={{ opacity: [1, 0.4, 1] }} transition={{ duration: 2, repeat: Infinity }} />
            SBI Life AI advisor
          </p>
        </div>
        <div className="relative">
          <button type="button" onClick={() => { setLangOpen((o) => !o); setMenuOpen(false); }} className="flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-indigo hover:border-sky" aria-haspopup="listbox" aria-expanded={langOpen}>
            <Globe size={14} /> {LANGS.find((l) => l.id === lang)?.label}
          </button>
          <AnimatePresence>
            {langOpen && (
              <motion.ul role="listbox" initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.97 }} transition={{ duration: 0.15 }}
                className="absolute right-0 top-10 w-40 overflow-hidden rounded-2xl border border-line bg-white p-1 shadow-[var(--shadow-lift)]">
                {LANGS.map((l) => (
                  <li key={l.id}>
                    <button type="button" role="option" aria-selected={l.id === lang} onClick={() => { changeLang(l.id); setLangOpen(false); }}
                      className={cn("flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-canvas", l.id === lang && "font-semibold text-indigo")}>
                      {l.label} {l.id === lang && <Check size={14} />}
                    </button>
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>
        <div className="relative">
          <button type="button" onClick={() => { setMenuOpen((o) => !o); setLangOpen(false); }} className="rounded-full p-2 text-ink-muted hover:bg-canvas" aria-label="Menu"><MoreVertical size={18} /></button>
          <AnimatePresence>
            {menuOpen && (
              <motion.div initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.97 }} transition={{ duration: 0.15 }}
                className="absolute right-0 top-10 w-56 overflow-hidden rounded-2xl border border-line bg-white p-1 shadow-[var(--shadow-lift)]">
                <button type="button" onClick={() => { reset(); setMenuOpen(false); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-canvas"><Plus size={16} /> {t(lang, "newChat")}</button>
                <button type="button" onClick={() => { send({ text: t(lang, "human"), data: { action: "human" } }); setMenuOpen(false); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-canvas"><Headset size={16} /> {t(lang, "human")}</button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {panel && (
          <>
            <Link href="/chat" className="hidden rounded-full p-2 text-ink-muted hover:bg-canvas sm:block" aria-label={t(lang, "maximise")}><Maximize2 size={17} /></Link>
            <button type="button" onClick={onClose} className="rounded-full p-2 text-ink-muted hover:bg-canvas" aria-label={t(lang, "close")}><X size={18} /></button>
          </>
        )}
      </header>

      <div ref={scroller} className="relative flex-1 overflow-y-auto" onClick={() => { setLangOpen(false); setMenuOpen(false); }}>
        {messages.length === 0 ? (
          <Home
            lang={lang}
            sid={sid}
            compact={panel}
            onStarter={(text, goal) => send({ text, data: { starter: goal } })}
            onResume={() => send({ text: t(lang, "continueCta"), data: { action: "resume" } })}
            onStatus={() => send({ text: t(lang, "s4"), data: { starter: "status" } })}
          />
        ) : (
          <div className={cn("space-y-5 px-4 py-5", !panel && "mx-auto max-w-2xl")}>
            {messages.map((m, i) => (
              <MessageView key={m.id} m={m} lang={lang} sid={sid} isLast={i === messages.length - 1} cardsLive={i === liveIdx} answered={answered} onAnswer={answer} onRetry={(turn) => send(turn, { silent: true })} />
            ))}
          </div>
        )}
      </div>

      <div className={cn("border-t border-line/60 bg-canvas/90 px-3 pb-2 pt-3 backdrop-blur", panel && "rounded-b-[var(--radius-panel)]")}>
        <div className={cn(!panel && "mx-auto max-w-2xl")}>
          <Composer lang={lang} busy={busy} onSend={(text) => send({ text })} onTyping={(typing) => { if (!busy) setMood(typing ? "listening" : "idle"); }} />
          <p className="mt-2 text-center text-[10px] leading-tight text-ink-muted">{t(lang, "disclaimer")}</p>
        </div>
      </div>
    </div>
  );
}
