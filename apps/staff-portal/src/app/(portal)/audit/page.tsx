"use client";

import { Download, Lock } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { AuditRow } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { AuditList } from "@/components/AuditList";
import { PageHeader } from "@/components/PageHeader";
import { Button, ErrorNote, inputCls, Skeleton } from "@/components/ui";

export default function AuditPage() {
  const [actor, setActor] = useState("");
  const [event, setEvent] = useState("");
  const [entity, setEntity] = useState("");
  const [days, setDays] = useState("");
  const p = new URLSearchParams();
  if (actor) p.set("actor_type", actor);
  if (event) p.set("event_type", event);
  if (entity.trim()) p.set("entity_id", entity.trim());
  if (days) p.set("days", days);
  const { data, error, reload } = useApi<{ rows: AuditRow[]; event_types: string[] }>(`/v1/staff/audit?${p}`, { poll: 20000 });

  async function exportCsv() {
    const blob = await api<Blob>(`/v1/staff/audit?${p}&format=csv&limit=5000`);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "audit.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <PageHeader
        title="Audit log"
        sub={
          <span className="inline-flex items-center gap-1">
            <Lock className="size-3.5" /> Append-only. The database refuses updates and deletes on this table.
          </span>
        }
        actions={
          <Button onClick={exportCsv}>
            <Download className="size-4" /> Export CSV
          </Button>
        }
      />
      <div className="space-y-3 p-6">
        <div className="flex flex-wrap gap-2">
          <select aria-label="Actor" className={cn(inputCls, "w-auto")} value={actor} onChange={(e) => setActor(e.target.value)}>
            <option value="">Actor: all</option>
            <option value="staff">Staff</option>
            <option value="customer">Customer</option>
            <option value="system">System</option>
          </select>
          <select aria-label="Event type" className={cn(inputCls, "w-auto")} value={event} onChange={(e) => setEvent(e.target.value)}>
            <option value="">Event: all</option>
            {data?.event_types.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <input aria-label="Application or entity ID" className={cn(inputCls, "w-56")} placeholder="Application ID" value={entity} onChange={(e) => setEntity(e.target.value)} />
          <select aria-label="Period" className={cn(inputCls, "w-auto")} value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="">Any time</option>
            <option value="1">Last 24 hours</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
          </select>
        </div>
        {error && <ErrorNote text={error} onRetry={reload} />}
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-2">{data ? <AuditList rows={data.rows} /> : <Skeleton className="h-96" />}</div>
      </div>
    </>
  );
}
