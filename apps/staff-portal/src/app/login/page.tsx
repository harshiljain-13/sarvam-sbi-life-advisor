"use client";

import { ArrowRight, ShieldCheck, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { api, errorText, type StaffUser } from "@/lib/api";
import { Badge, ErrorNote, Skeleton } from "@/components/ui";

export default function Login() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [users, setUsers] = useState<StaffUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = () =>
    api<StaffUser[]>("/v1/staff/users")
      .then((u) => {
        setUsers(u);
        setError(null);
      })
      .catch((e) => setError(`Can't reach the backend: ${errorText(e)}`));
  useEffect(() => {
    load();
  }, []);

  async function pick(u: StaffUser) {
    setBusy(u.id);
    try {
      const r = await api<{ token: string; user: StaffUser }>("/v1/staff/session", { method: "POST", json: { staff_id: u.id } });
      signIn(r.token, r.user);
      router.replace("/queue");
    } catch (e) {
      setError(errorText(e));
      setBusy(null);
    }
  }

  return (
    <main className="flex min-h-full flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-md bg-brand text-white">
            <ShieldCheck className="size-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-slate-900">Underwriting portal</h1>
            <p className="text-xs text-slate-500">Disha advisor demo · synthetic data</p>
          </div>
        </div>
        <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Demo sign-in, no password. Pick a staff member to continue.</div>
        {error && <ErrorNote text={error} onRetry={load} />}
        <ul className="mt-3 space-y-2">
          {!users && !error && [0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}
          {users?.map((u) => (
            <li key={u.id}>
              <button
                onClick={() => pick(u)}
                disabled={busy !== null}
                className="group flex w-full items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-left transition-colors hover:border-brand/40 hover:bg-brand-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 disabled:opacity-60"
              >
                <span className="flex size-9 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                  <UserRound className="size-4" />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-medium text-slate-900">{u.name}</span>
                  <span className="block text-xs text-slate-500">{u.title}</span>
                </span>
                <Badge tone={u.role === "admin" ? "indigo" : "slate"}>{u.role === "admin" ? "Admin" : "Underwriter"}</Badge>
                <ArrowRight className="size-4 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-center text-[11px] text-slate-400">Demo portal with synthetic data. Not affiliated with SBI Life.</p>
      </div>
    </main>
  );
}
