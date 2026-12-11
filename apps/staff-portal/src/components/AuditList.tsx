"use client";

import { Bot, Cog, User, UserCog } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { dateTime } from "@/lib/format";
import type { AuditRow } from "@/lib/types";
import { Badge, Empty } from "@/components/ui";

const ICON = { staff: UserCog, customer: User, system: Cog, agent: Bot } as const;

function diff(r: AuditRow): string {
  const parts: string[] = [];
  const show = (o: Record<string, unknown> | null) =>
    o
      ? Object.entries(o)
          .filter(([, v]) => v !== null && v !== undefined && v !== "")
          .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
          .join(", ")
      : "";
  if (r.before) parts.push(`${show(r.before)} →`);
  if (r.after) parts.push(show(r.after));
  if (r.meta) parts.push(`(${show(r.meta)})`);
  return parts.join(" ");
}

export function AuditList({ rows, compact }: { rows: AuditRow[]; compact?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!rows.length) return <Empty title="No events" />;
  return (
    <table className="w-full text-left text-[13px]">
      <thead className="text-[11px] uppercase tracking-wide text-slate-500">
        <tr>
          <th className="px-2 py-1.5 font-medium">Time</th>
          <th className="px-2 py-1.5 font-medium">Actor</th>
          <th className="px-2 py-1.5 font-medium">Event</th>
          {!compact && <th className="px-2 py-1.5 font-medium">Entity</th>}
          <th className="px-2 py-1.5 font-medium">Change</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const Icon = ICON[r.actor_type as keyof typeof ICON] ?? Cog;
          const flagged = r.event_type === "decision.override";
          return (
            <tr key={r.id} onClick={() => setOpen(open === r.id ? null : r.id)} className={cn("cursor-pointer border-t border-slate-100 align-top hover:bg-slate-50", flagged && "bg-amber-50/60")}>
              <td className="whitespace-nowrap px-2 py-1.5 text-slate-500 tabular">{dateTime(r.at)}</td>
              <td className="whitespace-nowrap px-2 py-1.5">
                <span className="inline-flex items-center gap-1.5 text-slate-800">
                  <Icon className="size-3.5 text-slate-400" /> {r.actor_name}
                </span>
              </td>
              <td className="whitespace-nowrap px-2 py-1.5">
                <Badge tone={flagged ? "amber" : r.event_type.startsWith("decision") ? "indigo" : "slate"} className="font-mono font-normal">
                  {r.event_type}
                </Badge>
              </td>
              {!compact && (
                <td className="whitespace-nowrap px-2 py-1.5 font-mono text-xs">
                  {r.entity_type === "application" ? (
                    <Link href={`/applications/${r.entity_id}`} onClick={(e) => e.stopPropagation()} className="text-brand hover:underline">
                      {r.entity_id}
                    </Link>
                  ) : (
                    <span className="text-slate-600">
                      {r.entity_type} {r.entity_id}
                    </span>
                  )}
                </td>
              )}
              <td className={cn("px-2 py-1.5 text-xs text-slate-600", open === r.id ? "whitespace-pre-wrap break-all" : "max-w-[420px] truncate")}>{diff(r) || "-"}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
