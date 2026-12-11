"use client";

import { Activity, BookOpenCheck, FlaskConical, Inbox, LogOut, MessagesSquare, ScrollText, ShieldCheck, SlidersHorizontal, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { Skeleton } from "@/components/ui";

const NAV = [
  { href: "/queue", label: "Work queue", icon: Inbox, admin: false },
  { href: "/rules", label: "Rules", icon: SlidersHorizontal, admin: true },
  { href: "/rules/simulate", label: "Simulator", icon: FlaskConical, admin: true },
  { href: "/conversations", label: "Conversations", icon: MessagesSquare, admin: true },
  { href: "/audit", label: "Audit log", icon: ScrollText, admin: true },
  { href: "/evals", label: "Eval runs", icon: Activity, admin: true },
  { href: "/staff", label: "Staff", icon: Users, admin: true },
];

const ADMIN_ONLY = ["/rules", "/conversations", "/audit", "/evals", "/staff"];

export default function PortalLayout({ children }: { children: ReactNode }) {
  const { user, ready, signOut } = useAuth();
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (ready && !user) router.replace("/login");
  }, [ready, user, router]);
  if (!ready || !user) {
    return (
      <div className="flex h-full">
        <div className="w-56 border-r border-slate-200 bg-white" />
        <div className="flex-1 space-y-3 p-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-24" />
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }
  const blocked = user.role !== "admin" && ADMIN_ONLY.some((p) => path.startsWith(p));
  const active = (href: string) => (href === "/rules" ? path === "/rules" : path.startsWith(href) || (href === "/queue" && path.startsWith("/applications")));
  return (
    <div className="flex h-full">
      <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="flex items-center gap-2 px-4 py-4">
          <div className="flex size-7 items-center justify-center rounded-md bg-brand text-white">
            <ShieldCheck className="size-4" />
          </div>
          <div className="leading-tight">
            <p className="text-[13px] font-semibold text-slate-900">Underwriting</p>
            <p className="text-[11px] text-slate-500">Disha demo</p>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 px-2" aria-label="Main">
          {NAV.filter((n) => !n.admin || user.role === "admin").map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors",
                active(n.href) ? "bg-brand-50 text-brand" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
              )}
            >
              <n.icon className="size-4" aria-hidden />
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-slate-100 p-3">
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
              {user.name.split(" ").map((p) => p[0]).join("")}
            </div>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[13px] font-medium text-slate-900">{user.name}</p>
              <p className="text-[11px] capitalize text-slate-500">{user.role}</p>
            </div>
            <button onClick={signOut} aria-label="Sign out" title="Sign out" className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="flex-1">
          {blocked ? (
            <div className="flex flex-col items-center gap-2 py-24 text-center">
              <BookOpenCheck className="size-6 text-slate-400" />
              <p className="text-sm font-medium text-slate-800">Admins only</p>
              <p className="text-[13px] text-slate-500">Ask an admin if you need access to this page.</p>
            </div>
          ) : (
            children
          )}
        </main>
        <footer className="border-t border-slate-200 px-6 py-2 text-[11px] text-slate-400">Demo portal with synthetic data. Not affiliated with SBI Life.</footer>
      </div>
    </div>
  );
}
