"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, TrendingUp, PiggyBank, Sunset, GraduationCap, Languages, BookOpenCheck, UserCheck, ArrowRight, X } from "lucide-react";
import { ChatApp } from "../chat/ChatApp";
import { DishaAvatar } from "../avatar/DishaAvatar";

const TILES = [
  { topic: "protection", title: "Term protection", hi: "टर्म सुरक्षा", Icon: ShieldCheck },
  { topic: "savings", title: "ULIP", hi: "यूलिप", Icon: TrendingUp },
  { topic: "savings", title: "Guaranteed savings", hi: "गारंटीड बचत", Icon: PiggyBank },
  { topic: "retirement", title: "Retirement", hi: "रिटायरमेंट", Icon: Sunset },
  { topic: "child", title: "Child plans", hi: "चाइल्ड प्लान", Icon: GraduationCap },
];

function PhonePreview() {
  const lines = [
    { me: true, text: "Mere liye sahi term plan kaunsa hai?" },
    { me: false, text: "Aapki age ke hisaab se 2 plans mile hain. Chaliye compare karte hain." },
    { me: true, text: "₹1 crore cover, 30 saal" },
  ];
  return (
    <div className="relative mx-auto w-[280px] rounded-[40px] border-[10px] border-ink bg-canvas p-3 shadow-[var(--shadow-lift)]">
      <div className="mx-auto mb-3 h-5 w-24 rounded-full bg-ink" />
      <div className="flex items-center gap-2 rounded-2xl bg-white p-2.5 shadow-sm">
        <DishaAvatar size={28} mood="speaking" />
        <div><p className="text-xs font-bold">Disha</p><p className="text-[10px] text-ink-muted">SBI Life AI advisor</p></div>
      </div>
      <div className="mt-3 space-y-2">
        {lines.map((l, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8 + i * 0.9, type: "spring", stiffness: 260, damping: 22 }} className={l.me ? "flex justify-end" : "flex"}>
            <span className={l.me ? "max-w-[80%] rounded-2xl rounded-br-sm bg-indigo px-3 py-2 text-[11px] text-white" : "max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-3 py-2 text-[11px] text-ink shadow-sm"}>{l.text}</span>
          </motion.div>
        ))}
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 3.6 }} className="rounded-2xl bg-white p-3 shadow-sm">
          <p className="text-[10px] text-ink-muted">Indicative premium</p>
          <p className="text-lg font-bold text-indigo">₹14,820 <span className="text-[10px] font-normal text-ink-muted">/ year</span></p>
          <div className="mt-2 h-1.5 rounded-full bg-indigo-50"><motion.div className="h-full rounded-full bg-sky" initial={{ width: "20%" }} animate={{ width: "64%" }} transition={{ delay: 4, duration: 0.8 }} /></div>
        </motion.div>
      </div>
    </div>
  );
}

export function Landing() {
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState<string | null>(null);
  const [nudge, setNudge] = useState(false);
  const [panelKey, setPanelKey] = useState(0);
  const router = useRouter();

  useEffect(() => {
    const h = setTimeout(() => setNudge(true), 4000);
    return () => clearTimeout(h);
  }, []);

  const launch = (tp: string | null = null) => {
    setNudge(false);
    if (window.innerWidth < 640) {
      router.push(tp ? `/chat?topic=${tp}` : "/chat");
      return;
    }
    setTopic(tp);
    setPanelKey((k) => k + 1);
    setOpen(true);
  };

  return (
    <div className="min-h-dvh bg-white">
      <header className="sticky top-0 z-30 border-b border-line/60 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl brand-gradient text-sm font-black text-white">SL</span>
            <span className="text-lg font-extrabold tracking-tight text-indigo">SBI Life <span className="ml-1 rounded-md bg-sky-50 px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wider text-sky-600">Demo</span></span>
          </div>
          <nav className="hidden gap-6 text-sm font-medium text-ink-muted md:flex">
            {["Term", "ULIP", "Savings", "Retirement", "Child"].map((n) => <a key={n} href="#plans" className="transition hover:text-indigo">{n}</a>)}
          </nav>
          <button type="button" onClick={() => launch()} className="rounded-full bg-indigo px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-600">Chat with Disha</button>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full bg-sky/15 blur-3xl" />
        <div className="pointer-events-none absolute -left-40 top-40 h-[420px] w-[420px] rounded-full bg-indigo/10 blur-3xl" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 md:grid-cols-2 md:py-24">
          <div>
            <motion.span initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="inline-flex items-center gap-2 rounded-full border border-sky/30 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-600">
              <Languages size={14} /> English · हिंदी · Hinglish · मराठी · தமிழ்
            </motion.span>
            <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="mt-5 text-4xl font-extrabold leading-[1.1] tracking-tight text-ink sm:text-5xl">
              Apni family ki suraksha, <span className="text-gradient">aapki bhasha mein.</span>
            </motion.h1>
            <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16 }} className="mt-5 max-w-lg text-lg leading-relaxed text-ink-muted">
              Meet Disha, an AI advisor that explains SBI Life plans in your language, compares them honestly, and helps you apply in minutes. Every decision stays with SBI Life&apos;s experts.
            </motion.p>
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.24 }} className="mt-8 flex flex-wrap gap-3">
              <motion.button type="button" whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} onClick={() => launch()} className="inline-flex items-center gap-2 rounded-full brand-gradient px-6 py-3.5 text-sm font-semibold text-white shadow-[var(--shadow-lift)]">
                <DishaAvatar size={22} /> Chat with Disha <ArrowRight size={16} />
              </motion.button>
              <button type="button" onClick={() => launch("status")} className="rounded-full border border-line px-6 py-3.5 text-sm font-semibold text-indigo transition hover:border-sky hover:bg-sky-50">Track my application</button>
            </motion.div>
          </div>
          <motion.div initial={{ opacity: 0, y: 30, rotate: 3 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ delay: 0.3, type: "spring", stiffness: 120, damping: 18 }}>
            <PhonePreview />
          </motion.div>
        </div>
      </section>

      <section id="plans" className="bg-canvas py-16">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-2xl font-bold tracking-tight text-ink">Plans for every stage of life</h2>
          <p className="mt-1 text-ink-muted">Tap a category and Disha will walk you through it.</p>
          <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {TILES.map((tile, i) => (
              <motion.button key={tile.title} type="button" initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.06 }}
                whileHover={{ y: -4, boxShadow: "var(--shadow-lift)" }} onClick={() => launch(tile.topic)}
                className="group rounded-[var(--radius-card)] border border-line bg-white p-5 text-left shadow-[var(--shadow-soft)]">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-50 text-indigo transition group-hover:brand-gradient group-hover:text-white"><tile.Icon size={22} /></span>
                <p className="mt-4 font-semibold text-ink">{tile.title}</p>
                <p className="text-sm text-ink-muted">{tile.hi}</p>
              </motion.button>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16">
        <div className="mx-auto grid max-w-6xl gap-6 px-5 md:grid-cols-3">
          {[
            { Icon: BookOpenCheck, t: "Answers from official documents", d: "Every product fact links to the brochure or policy document it came from." },
            { Icon: Languages, t: "Your language, your way", d: "Hindi, Hinglish, English, Marathi and Tamil, switch anytime." },
            { Icon: UserCheck, t: "Humans stay in control", d: "You confirm before anything is submitted, and SBI Life's underwriters make every decision." },
          ].map((f) => (
            <div key={f.t} className="rounded-[var(--radius-card)] border border-line p-6">
              <f.Icon className="text-sky" size={26} />
              <p className="mt-4 font-semibold text-ink">{f.t}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">{f.d}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-line bg-canvas py-8 text-center text-xs text-ink-muted">
        Demo built for an interview. Not affiliated with SBI Life. Synthetic data only.
      </footer>

      {/* Launcher */}
      <AnimatePresence>
        {!open && (
          <motion.div className="fixed bottom-5 right-5 z-40 flex items-end gap-3" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }}>
            <AnimatePresence>
              {nudge && (
                <motion.div initial={{ opacity: 0, x: 12, scale: 0.9 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 12, scale: 0.9 }} className="mb-2 flex items-center gap-2 rounded-2xl rounded-br-sm bg-white px-4 py-3 text-sm font-medium text-ink shadow-[var(--shadow-lift)]">
                  Plan chunne mein madad chahiye?
                  <button type="button" onClick={() => setNudge(false)} className="text-ink-muted" aria-label="Dismiss"><X size={14} /></button>
                </motion.div>
              )}
            </AnimatePresence>
            <motion.button type="button" whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.94 }} onClick={() => launch()} aria-label="Chat with Disha"
              className="grid h-16 w-16 place-items-center rounded-full bg-white shadow-[var(--shadow-lift)] ring-4 ring-sky/15">
              <DishaAvatar size={44} layoutId="launcher-avatar" />
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && (
          <motion.div
            key={panelKey}
            className="fixed bottom-5 right-5 z-50 h-[min(720px,calc(100dvh-40px))] w-[420px] overflow-hidden rounded-[var(--radius-panel)] shadow-[0_24px_80px_-20px_rgba(42,32,118,0.45)]"
            style={{ transformOrigin: "bottom right" }}
            initial={{ opacity: 0, scale: 0.2, borderRadius: 999 }}
            animate={{ opacity: 1, scale: 1, borderRadius: 24 }}
            exit={{ opacity: 0, scale: 0.2, borderRadius: 999 }}
            transition={{ type: "spring", stiffness: 260, damping: 28 }}
          >
            <ChatApp variant="panel" onClose={() => setOpen(false)} initialTopic={topic} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
