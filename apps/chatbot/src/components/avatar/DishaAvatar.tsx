"use client";

import { motion, useReducedMotion } from "motion/react";
import type { AvatarMood } from "@/lib/types";

// Disha's mark: two soft overlapping forms (indigo + sky) around a guiding light.
// Gender-neutral, faceless, animated per mood. A Rive version can replace this later
// behind the same props.
export function DishaAvatar({ mood = "idle", size = 40, layoutId }: { mood?: AvatarMood; size?: number; layoutId?: string }) {
  const reduce = useReducedMotion();
  const still = reduce ?? false;

  const body = {
    idle: { scale: [1, 1.04, 1], rotate: 0, transition: { duration: 3.6, repeat: Infinity, ease: "easeInOut" as const } },
    listening: { scale: 1.06, rotate: -6, transition: { type: "spring" as const, stiffness: 200, damping: 14 } },
    thinking: { scale: [1, 0.96, 1], rotate: [0, 8, 0], transition: { duration: 1.6, repeat: Infinity, ease: "easeInOut" as const } },
    speaking: { scale: [1, 1.07, 0.99, 1.05, 1], transition: { duration: 0.9, repeat: Infinity } },
    happy: { scale: [1, 1.18, 0.95, 1.06, 1], rotate: [0, -10, 10, 0], transition: { duration: 0.9 } },
    concerned: { scale: 0.94, rotate: 4, y: 1, transition: { type: "spring" as const, stiffness: 160, damping: 16 } },
  }[mood];

  const concerned = mood === "concerned";

  return (
    <motion.div layoutId={layoutId} className="relative shrink-0" style={{ width: size, height: size }} aria-hidden>
      <motion.div
        className="absolute inset-0 rounded-full"
        style={{ background: "radial-gradient(circle, rgba(0,180,238,0.35), transparent 70%)" }}
        animate={still ? {} : { opacity: mood === "thinking" || mood === "speaking" ? [0.5, 1, 0.5] : mood === "listening" ? 0.9 : 0.35, scale: mood === "happy" ? 1.5 : 1.25 }}
        transition={{ duration: 1.4, repeat: mood === "thinking" || mood === "speaking" ? Infinity : 0 }}
      />
      <motion.svg viewBox="0 0 48 48" width={size} height={size} className="relative" animate={still ? {} : body}>
        <defs>
          <linearGradient id="dg1" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={concerned ? "#4a4385" : "#2a2076"} />
            <stop offset="1" stopColor={concerned ? "#5b5aa8" : "#3a3fb0"} />
          </linearGradient>
          <linearGradient id="dg2" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#00b4ee" />
            <stop offset="1" stopColor="#5fd6ff" />
          </linearGradient>
        </defs>
        <path d="M8 26c0-10 7-18 16-18 6 0 9 4 9 9 0 9-8 19-16 19-5 0-9-4-9-10z" fill="url(#dg1)" />
        <path d="M40 22c0 10-7 18-16 18-6 0-9-4-9-9 0-9 8-19 16-19 5 0 9 4 9 10z" fill="url(#dg2)" opacity="0.9" style={{ mixBlendMode: "multiply" }} />
        <motion.circle
          cx="24" cy="24" r="4" fill="#fff"
          animate={still ? {} : mood === "thinking" ? { cx: [24, 30, 24, 18, 24], cy: [18, 24, 30, 24, 18] } : { r: mood === "happy" ? [4, 6, 4] : [3.6, 4.4, 3.6] }}
          transition={{ duration: mood === "thinking" ? 1.4 : 2.4, repeat: Infinity, ease: "easeInOut" }}
        />
        <circle cx="24" cy="24" r="8" fill="#fff" opacity="0.12" />
      </motion.svg>
      {mood === "happy" && !still && (
        <>
          {[0, 1, 2, 3].map((i) => (
            <motion.span
              key={i}
              className="absolute h-1.5 w-1.5 rounded-full"
              style={{ left: "50%", top: "50%", background: i % 2 ? "#00b4ee" : "#2a2076" }}
              initial={{ x: 0, y: 0, opacity: 1 }}
              animate={{ x: Math.cos((i * Math.PI) / 2 + 0.6) * size * 0.7, y: Math.sin((i * Math.PI) / 2 + 0.6) * size * 0.7, opacity: 0 }}
              transition={{ duration: 0.8, ease: "easeOut" }}
            />
          ))}
        </>
      )}
    </motion.div>
  );
}
