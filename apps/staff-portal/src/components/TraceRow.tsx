"use client";

import { ChevronRight } from "lucide-react";
import type { TraceItem } from "@/lib/types";
import { VerdictBadge } from "@/components/ui";

const fmtVal = (v: unknown) => (typeof v === "boolean" ? (v ? "yes" : "no") : v == null ? "missing" : typeof v === "number" ? (Math.round(v * 100) / 100).toLocaleString("en-IN") : String(v));

/** One rule from a trace: what fired (or passed) and, folded, the conditions with their actual values. */
export function TraceRow({ t }: { t: TraceItem }) {
  return (
    <li className="py-1.5">
      <details className="rid">
        <summary>
          <ChevronRight aria-hidden />
          <span className="mono">{t.id}</span>
          {t.fired ? <VerdictBadge verdict={t.outcome} /> : <span className="ok sm">passed</span>}
          <span className="text-[var(--ink)]">{t.fired ? t.reason : t.name}</span>
        </summary>
        <p className="mute sm">
          {t.name} · fires when {t.match === "any" ? "any" : "all"} of:{" "}
          {t.conditions.map((c, i) => (
            <span key={i} className="mono" style={{ display: "block", color: c.matched ? "var(--ink)" : undefined }}>
              {c.matched ? "✓" : "·"} {c.field} {c.op} {fmtVal(c.value)} (actual {fmtVal(c.actual)})
            </span>
          ))}
        </p>
      </details>
    </li>
  );
}
