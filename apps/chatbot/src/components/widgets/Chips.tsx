"use client";

import { motion } from "motion/react";
import { useState } from "react";
import type { WidgetProps } from "./types";
import { cn } from "@/lib/format";

export function Chips({ widget, active, onAnswer }: WidgetProps<"chips">) {
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap">
      {widget.options.map((o, i) => (
        <motion.button
          key={o.value}
          type="button"
          disabled={!active}
          initial={{ opacity: 0, y: 8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: i * 0.04, type: "spring", stiffness: 380, damping: 26 }}
          whileTap={{ scale: 0.95 }}
          whileHover={{ y: -1 }}
          onClick={() => {
            if (widget.multi) setPicked((p) => (p.includes(o.value) ? p.filter((x) => x !== o.value) : [...p, o.value]));
            else onAnswer({ text: o.label, data: { value: o.value }, widgetId: widget.id }, o.label);
          }}
          className={cn(
            "shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors",
            picked.includes(o.value) ? "border-indigo bg-indigo text-white" : "border-indigo-100 bg-white text-indigo hover:border-sky hover:bg-sky-50",
            !active && "opacity-50",
          )}
        >
          {o.label}
        </motion.button>
      ))}
      {widget.multi && picked.length > 0 && (
        <button
          type="button"
          className="shrink-0 rounded-full bg-indigo px-4 py-2 text-sm font-semibold text-white"
          onClick={() => onAnswer({ text: picked.join(", "), data: { values: picked }, widgetId: widget.id }, picked.join(", "))}
        >
          ✓
        </button>
      )}
    </div>
  );
}
