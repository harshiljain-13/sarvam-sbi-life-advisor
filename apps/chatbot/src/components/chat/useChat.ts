"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentEvent, AvatarMood, Lang, Source, UserTurn, Widget } from "@/lib/types";

export type Step = { id: string; text: string; status: "active" | "done" };

export type ChatMessage = {
  id: string;
  role: "user" | "disha";
  text: string;
  steps: Step[];
  sources: Source[];
  widgets: Widget[];
  streaming?: boolean;
  error?: boolean;
  retryTurn?: UserTurn;
};

const SID_KEY = "disha_sid";

function newSid() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now());
}

export function useChat(initialLang: Lang = "hinglish") {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [lang, setLang] = useState<Lang>(initialLang);
  const [mood, setMood] = useState<AvatarMood>("idle");
  const [busy, setBusy] = useState(false);
  const [answered, setAnswered] = useState<Record<string, string>>({});
  const [sid, setSid] = useState<string>("");
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busyRef = useRef(false);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  // The transcript is not restored after a reload, so a turn sent while it is empty starts a new conversation:
  // the server then forgets the earlier chat's answers and asks for the OTP again (see startNewConversation).
  const shownRef = useRef(0);
  useEffect(() => {
    shownRef.current = messages.length;
  }, [messages]);

  useEffect(() => {
    let s = localStorage.getItem(SID_KEY);
    if (!s) {
      s = newSid();
      localStorage.setItem(SID_KEY, s);
    }
    document.cookie = `${SID_KEY}=${s}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
    // Browser storage is only readable after mount; syncing it into state here is intentional.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSid(s);
    const l = localStorage.getItem("disha_lang") as Lang | null;
    if (l) setLang(l);
  }, []);

  const changeLang = useCallback((l: Lang) => {
    setLang(l);
    localStorage.setItem("disha_lang", l);
  }, []);

  const patchLast = (fn: (m: ChatMessage) => ChatMessage) =>
    setMessages((ms) => {
      const copy = ms.slice();
      for (let i = copy.length - 1; i >= 0; i--) {
        if (copy[i].role === "disha") {
          copy[i] = fn(copy[i]);
          break;
        }
      }
      return copy;
    });

  const send = useCallback(
    async (turn: UserTurn, opts: { silent?: boolean; answerLabel?: string } = {}) => {
      if (!sid || busy) return;
      const fresh = shownRef.current === 0;
      shownRef.current += 1;
      if (turn.widgetId) setAnswered((a) => ({ ...a, [turn.widgetId!]: opts.answerLabel || "✓" }));
      const userMsg: ChatMessage | null = opts.silent ? null : { id: newSid(), role: "user", text: turn.text, steps: [], sources: [], widgets: [] };
      const dMsg: ChatMessage = { id: newSid(), role: "disha", text: "", steps: [], sources: [], widgets: [], streaming: true };
      setMessages((ms) => [...ms, ...(userMsg ? [userMsg] : []), dMsg]);
      setBusy(true);
      setMood("thinking");
      slowTimer.current = setTimeout(() => {
        patchLast((m) => (m.text ? m : { ...m, steps: [...m.steps.map((x) => (x.status === "active" ? { ...x, status: "done" as const } : x)), { id: "slow", text: lang === "hi" ? "थोड़ा समय लग रहा है…" : lang === "hinglish" ? "Thoda waqt lag raha hai…" : "This is taking a little longer…", status: "active" }] }));
      }, 8000);
      try {
        const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId: sid, lang, turn, ...(fresh ? { fresh: true } : {}) }) });
        if (!res.ok || !res.body) throw new Error("bad response");
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            apply(JSON.parse(line) as AgentEvent);
          }
        }
      } catch {
        patchLast((m) => ({ ...m, error: true, streaming: false, retryTurn: turn, steps: m.steps.map((s) => ({ ...s, status: "done" })) }));
        setMood("concerned");
      } finally {
        if (slowTimer.current) clearTimeout(slowTimer.current);
        patchLast((m) => ({ ...m, streaming: false, steps: m.steps.filter((s) => s.id !== "slow").map((s) => ({ ...s, status: "done" })) }));
        setBusy(false);
        setTimeout(() => setMood((md) => (md === "speaking" || md === "thinking" ? "idle" : md)), 400);
      }

      function apply(ev: AgentEvent) {
        switch (ev.type) {
          case "step":
            patchLast((m) => {
              const i = m.steps.findIndex((s) => s.id === ev.id);
              const steps = m.steps.slice();
              // A "done" event may carry no text (the server closes a step by id): keep the label it had.
              if (i >= 0) steps[i] = { id: ev.id, text: ev.text || steps[i].text, status: ev.status };
              else steps.push({ id: ev.id, text: ev.text, status: ev.status });
              return { ...m, steps };
            });
            break;
          case "text":
            patchLast((m) => ({ ...m, text: m.text + ev.delta }));
            break;
          case "sources":
            patchLast((m) => ({ ...m, sources: [...m.sources, ...ev.items] }));
            break;
          case "widget":
            patchLast((m) => ({ ...m, widgets: [...m.widgets, ev.widget] }));
            break;
          case "lang":
            changeLang(ev.lang);
            break;
          case "avatar":
            setMood(ev.mood);
            if (ev.mood === "happy") setTimeout(() => setMood("idle"), 2400);
            break;
          case "error":
            patchLast((m) => ({ ...m, error: true, retryTurn: turn }));
            break;
        }
      }
    },
    [sid, busy, lang, changeLang],
  );

  // Staff decisions arrive here while the chat is open (backend mode only; the route returns [] otherwise).
  useEffect(() => {
    if (!sid) return;
    let stop = false;
    const tick = async () => {
      // Never insert a message while a reply is streaming: the stream patches the last Disha message.
      if (document.visibilityState !== "visible" || stop || busyRef.current) return;
      try {
        const r = await fetch(`/api/updates?sessionId=${encodeURIComponent(sid)}&lang=${lang}`, { cache: "no-store" });
        if (!r.ok) return;
        const ups = (await r.json()) as { kind: string; text: string; widgets: Widget[] }[];
        if (!ups.length || stop) return;
        setMessages((ms) => [...ms, ...ups.map((u) => ({ id: newSid(), role: "disha" as const, text: u.text, steps: [], sources: [], widgets: u.widgets }))]);
        setMood(ups.some((u) => u.kind === "approved") ? "happy" : "speaking");
        setTimeout(() => setMood("idle"), 2400);
      } catch {}
    };
    const t = setInterval(tick, 8000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [sid, lang]);

  const reset = useCallback(() => {
    const s = newSid();
    localStorage.setItem(SID_KEY, s);
    document.cookie = `${SID_KEY}=${s}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
    setSid(s);
    setMessages([]);
    setAnswered({});
    setMood("idle");
  }, []);

  return { messages, send, busy, lang, changeLang, mood, setMood, answered, sid, reset };
}
