"use client";

import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { ShieldCheck, GraduationCap, Sunset, ClipboardCheck, ArrowRight, History } from "lucide-react";
import type { Lang } from "@/lib/types";
import { greeting, t } from "@/lib/i18n";
import { DishaAvatar } from "../avatar/DishaAvatar";

const STARTERS = [
  { key: "s1", goal: "protection", Icon: ShieldCheck, tint: "from-indigo-50 to-white" },
  { key: "s2", goal: "child", Icon: GraduationCap, tint: "from-sky-50 to-white" },
  { key: "s3", goal: "retirement", Icon: Sunset, tint: "from-indigo-50 to-white" },
  { key: "s4", goal: "status", Icon: ClipboardCheck, tint: "from-sky-50 to-white" },
] as const;

type Returning = { returning: boolean; name?: string; draft?: { product: string; progress: number } | null; latest?: { id: string; product: string; status: string } | null };

export function Home({ lang, sid, compact, onStarter, onResume, onStatus }: { lang: Lang; sid: string; compact?: boolean; onStarter: (text: string, goal: string) => void; onResume: () => void; onStatus: () => void }) {
  const [ret, setRet] = useState<Returning | null>(null);
  const [hello, setHello] = useState<"happy" | "idle">("happy");
  useEffect(() => {
    const h = setTimeout(() => setHello("idle"), 1600);
    return () => clearTimeout(h);
  }, []);
  useEffect(() => {
    if (!sid) return;
    fetch(`/api/session?sid=${sid}`).then((r) => r.json()).then(setRet).catch(() => {});
  }, [sid]);

  return (
    <div className={compact ? "px-4 pt-6" : "mx-auto max-w-2xl px-4 pt-10 sm:pt-16"}>
      <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 200, damping: 18 }} className="flex justify-center">
        <DishaAvatar size={compact ? 72 : 96} mood={hello} layoutId="disha-avatar" />
      </motion.div>
      <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className={`mt-5 text-center font-bold tracking-tight ${compact ? "text-2xl" : "text-3xl sm:text-4xl"}`}>
        <span className="text-gradient">{greeting(lang)}{ret?.returning && ret.name ? `, ${ret.name}` : ""}!</span>
      </motion.h1>
      <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="mt-2 text-center text-base font-medium text-ink">
        {t(lang, "intro")} {t(lang, "helpWith")}
      </motion.p>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }} className="mx-auto mt-2 max-w-md text-center text-xs leading-relaxed text-ink-muted">
        {t(lang, "disclosure")}
      </motion.p>

      {ret?.returning && (ret.draft || ret.latest) && (
        <motion.button type="button" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }} whileHover={{ y: -2 }}
          onClick={ret.draft ? onResume : onStatus}
          className="mt-6 flex w-full items-center gap-3 rounded-[var(--radius-card)] border border-sky/40 bg-white p-4 text-left shadow-[var(--shadow-soft)]">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sky-50 text-sky"><History size={20} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink">{t(lang, "continueTitle")}</span>
            <span className="block truncate text-xs text-ink-muted">{ret.draft ? `${ret.draft.product} · ${ret.draft.progress}%` : `${ret.latest!.product} · ${ret.latest!.id}`}</span>
          </span>
          <ArrowRight size={18} className="text-sky" />
        </motion.button>
      )}

      <div className={`mt-6 grid gap-3 ${compact ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"}`}>
        {STARTERS.map((s, i) => (
          <motion.button
            key={s.key}
            type="button"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.45 + i * 0.07, type: "spring", stiffness: 260, damping: 24 }}
            whileHover={{ y: -3, boxShadow: "var(--shadow-lift)" }}
            whileTap={{ scale: 0.98 }}
            onClick={() => onStarter(t(lang, s.key), s.goal)}
            className={`group flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-gradient-to-br ${s.tint} p-4 text-left shadow-[var(--shadow-soft)]`}
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-indigo shadow-sm transition group-hover:bg-indigo group-hover:text-white"><s.Icon size={20} /></span>
            <span className="flex-1 text-sm font-semibold text-ink">{t(lang, s.key)}</span>
            <ArrowRight size={16} className="text-ink-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
          </motion.button>
        ))}
      </div>
    </div>
  );
}
