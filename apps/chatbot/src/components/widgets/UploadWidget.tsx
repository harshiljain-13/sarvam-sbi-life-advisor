"use client";

import { motion } from "motion/react";
import { useRef, useState } from "react";
import { UploadCloud, FileCheck2, Camera } from "lucide-react";
import type { WidgetProps } from "./types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/format";

export function UploadWidget({ widget, lang, active, onAnswer }: WidgetProps<"upload">) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [name, setName] = useState("");

  const upload = async (file: File) => {
    setErr("");
    setName(file.name);
    setProgress(0);
    const tick = setInterval(() => setProgress((p) => (p === null ? 0 : Math.min(92, p + 8))), 60);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("slot", widget.docType === "id" ? "id" : "income"); // tells the extractor which documents fit
    const r = await fetch("/api/upload", { method: "POST", body: fd });
    clearInterval(tick);
    if (!r.ok) {
      setProgress(null);
      setErr(lang === "hinglish" ? "File nahi chali. Document ki photo ya screenshot (JPG/PNG), 8 MB tak." : lang === "hi" ? "फ़ाइल नहीं चली। दस्तावेज़ की फ़ोटो या स्क्रीनशॉट (JPG/PNG), 8 MB तक।" : "That file didn't work. Please use a photo or screenshot of the document (JPG or PNG), up to 8 MB.");
      return;
    }
    const { uploadId } = (await r.json()) as { uploadId: string };
    setProgress(100);
    setTimeout(() => onAnswer({ text: `📎 ${file.name}`, data: { uploadId, docType: widget.docType, applicationId: widget.applicationId, fileName: file.name }, widgetId: widget.id }, `📎 ${file.name}`), 350);
  };

  const C = 2 * Math.PI * 18;
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
      <button
        type="button"
        disabled={!active || progress !== null}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) upload(f); }}
        className={cn("flex w-full flex-col items-center gap-2 rounded-[var(--radius-card)] border-2 border-dashed bg-white p-6 text-center transition", drag ? "scale-[1.02] border-sky bg-sky-50" : "border-indigo-100 hover:border-sky")}
      >
        {progress === null ? (
          <>
            <motion.span animate={{ y: [0, -4, 0] }} transition={{ duration: 2, repeat: Infinity }} className="grid h-12 w-12 place-items-center rounded-full bg-sky-50 text-sky"><UploadCloud size={24} /></motion.span>
            <span className="text-sm font-semibold text-ink">{widget.title}</span>
            <span className="text-sm text-ink-muted">{t(lang, "uploadTitle")}</span>
            <span className="text-[11px] text-ink-muted">{t(lang, "uploadHint")}</span>
            <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-sky-600 sm:hidden"><Camera size={14} /> Camera</span>
          </>
        ) : (
          <>
            <svg width="48" height="48" viewBox="0 0 48 48" className="-rotate-90">
              <circle cx="24" cy="24" r="18" stroke="#eeedf8" strokeWidth="4" fill="none" />
              <motion.circle cx="24" cy="24" r="18" stroke="#00b4ee" strokeWidth="4" fill="none" strokeLinecap="round" strokeDasharray={C} animate={{ strokeDashoffset: C - (C * progress) / 100 }} />
            </svg>
            <span className="flex items-center gap-1 text-sm font-medium text-ink">{progress === 100 && <FileCheck2 size={16} className="text-good" />} {name}</span>
          </>
        )}
      </button>
      {err && <p className="mt-2 text-xs text-bad">{err}</p>}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
    </motion.div>
  );
}
