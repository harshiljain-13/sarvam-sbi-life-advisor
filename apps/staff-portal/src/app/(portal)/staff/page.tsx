"use client";

import { UserPlus } from "lucide-react";
import { useState } from "react";
import { api, errorText, type StaffUser } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { useApi } from "@/lib/useApi";
import { PageHeader } from "@/components/PageHeader";
import { Badge, Button, Dialog, ErrorNote, Field, inputCls, Skeleton, useToast } from "@/components/ui";

type Row = StaffUser & { open_cases: number };

export default function StaffPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, error, reload } = useApi<Row[]>("/v1/staff/admin/users");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", role: "underwriter", title: "" });
  const [busy, setBusy] = useState(false);

  async function patch(id: number, body: Partial<StaffUser>) {
    try {
      await api(`/v1/staff/admin/users/${id}`, { method: "PATCH", json: body });
      toast("Saved");
      reload();
    } catch (e) {
      toast(errorText(e), "err");
    }
  }
  async function add() {
    setBusy(true);
    try {
      await api("/v1/staff/admin/users", { method: "POST", json: form });
      toast(`Added ${form.name}`);
      setAdding(false);
      setForm({ name: "", email: "", role: "underwriter", title: "" });
      reload();
    } catch (e) {
      toast(errorText(e), "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Staff" sub="Who can sign in to the portal and what they can do." actions={<Button variant="primary" onClick={() => setAdding(true)}><UserPlus className="size-4" /> Add staff</Button>} />
      <div className="p-6">
        {error && <ErrorNote text={error} onRetry={reload} />}
        {!data ? (
          <Skeleton className="h-48" />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  {["Name", "Email", "Title", "Role", "Open cases", "Status", ""].map((h) => (
                    <th key={h} className="px-3 py-2 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map((u) => (
                  <tr key={u.id} className={cn("h-11 border-t border-slate-100", !u.active && "text-slate-400")}>
                    <td className="px-3 font-medium">{u.name}{u.id === user?.id && <span className="ml-1 text-xs font-normal text-slate-500">(you)</span>}</td>
                    <td className="px-3">{u.email}</td>
                    <td className="px-3">{u.title}</td>
                    <td className="px-3">
                      <select aria-label={`Role for ${u.name}`} className={cn(inputCls, "h-8 w-36")} value={u.role} disabled={u.id === user?.id} onChange={(e) => patch(u.id, { role: e.target.value as StaffUser["role"] })}>
                        <option value="underwriter">Underwriter</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="px-3 tabular">{u.open_cases}</td>
                    <td className="px-3">{u.active ? <Badge tone="green">Active</Badge> : <Badge>Deactivated</Badge>}</td>
                    <td className="px-3 text-right">
                      {u.id !== user?.id && (
                        <Button size="sm" variant="ghost" onClick={() => patch(u.id, { active: !u.active })}>
                          {u.active ? "Deactivate" : "Reactivate"}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Dialog open={adding} onClose={() => setAdding(false)} title="Add staff" footer={<><Button onClick={() => setAdding(false)}>Cancel</Button><Button variant="primary" loading={busy} disabled={!form.name || !form.email} onClick={add}>Add</Button></>}>
        <div className="space-y-3">
          <Field label="Name"><input className={inputCls} autoComplete="off" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Work email"><input type="email" className={inputCls} autoComplete="off" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Title"><input className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Role">
            <select className={inputCls} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="underwriter">Underwriter</option>
              <option value="admin">Admin</option>
            </select>
          </Field>
        </div>
      </Dialog>
    </>
  );
}
