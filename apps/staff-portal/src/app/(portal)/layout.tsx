"use client";

import { Activity, ChevronRight, FlaskConical, Inbox, Lock, LogOut, MessagesSquare, ScrollText, ShieldCheck, SlidersHorizontal, User, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, type StaffUser } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { avatarColor, initials } from "@/lib/people";
import { useApi } from "@/lib/useApi";
import { Skeleton } from "@/components/ui";

type Item = { href: string; label: string; icon: typeof Inbox; count?: "review" | "mine" };
const GROUPS: { label: string; admin: boolean; items: Item[] }[] = [
  { label: "Work", admin: false, items: [{ href: "/queue", label: "Work queue", icon: Inbox, count: "review" }, { href: "/mine", label: "My cases", icon: User, count: "mine" }] },
  { label: "Rules", admin: true, items: [{ href: "/rules", label: "Rules", icon: SlidersHorizontal }, { href: "/rules/simulate", label: "Simulator", icon: FlaskConical }] },
  {
    label: "Agent ops",
    admin: true,
    items: [
      { href: "/conversations", label: "Conversations", icon: MessagesSquare },
      { href: "/evals", label: "Eval dashboard", icon: Activity },
      { href: "/audit", label: "Audit log", icon: ScrollText },
    ],
  },
  { label: "Admin", admin: true, items: [{ href: "/staff", label: "Staff", icon: Users }] },
];
const ADMIN_ONLY = ["/rules", "/conversations", "/audit", "/evals", "/staff"];
const CRUMB: Record<string, string> = { queue: "Work queue", mine: "My cases", rules: "Rules", conversations: "Conversations", evals: "Eval dashboard", audit: "Audit log", staff: "Staff" };

export default function PortalLayout({ children }: { children: ReactNode }) {
  const { user, ready, signIn, signOut } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [sideOpen, setSideOpen] = useState(false);
  const [people, setPeople] = useState<StaffUser[]>([]);
  const menuRef = useRef<HTMLDivElement>(null);
  const counts = useApi<{ counts: Record<string, number> }>(user ? "/v1/staff/queue?tab=mine" : null, { poll: 20000 });
  const live = useApi<{ version: number }>(user ? "/v1/staff/rulesets/live" : null, { poll: 60000 });

  useEffect(() => {
    if (ready && !user) router.replace("/login");
  }, [ready, user, router]);
  useEffect(() => {
    api<StaffUser[]>("/v1/staff/users").then(setPeople).catch(() => {});
  }, []);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);
  useEffect(() => {
    // The mobile sidebar closes when the route changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSideOpen(false);
  }, [path]);

  if (!ready || !user) {
    return (
      <div className="app">
        <div className="side" />
        <div className="main space-y-3 p-8">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-24" />
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }

  const switchTo = async (u: StaffUser) => {
    const r = await api<{ token: string; user: StaffUser }>("/v1/staff/session", { method: "POST", json: { staff_id: u.id } });
    signIn(r.token, r.user);
    setMenu(false);
    window.location.reload();
  };
  const isAdmin = user.role === "admin";
  const blocked = !isAdmin && ADMIN_ONLY.some((p) => path.startsWith(p));
  const active = (href: string) => (href === "/rules" ? path === "/rules" : href === "/queue" ? path.startsWith("/queue") : path.startsWith(href));
  const seg = path.split("/")[1] ?? "queue";
  const isCase = seg === "applications";
  const from = typeof window !== "undefined" ? (sessionStorage.getItem("uw_from") ?? "queue") : "queue";
  const c = counts.data?.counts ?? {};

  return (
    <div className="app">
      <aside className={cn("side", sideOpen && "open")} aria-label="Main navigation">
        <div className="brand">
          <span className="lg">
            <ShieldCheck className="size-5" aria-hidden />
          </span>
          <span>
            <b>Underwriting</b>
            <small>Disha · SBI Life</small>
          </span>
        </div>
        <div className="relative" ref={menuRef}>
          <button className="role" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
            <span className="av" style={{ background: avatarColor(user.id) }}>
              {initials(user.name)}
            </span>
            <span className="min-w-0 flex-1">
              <b className="truncate">{user.name}</b>
              <small>{isAdmin ? "Admin" : "Underwriter"} · switch</small>
            </span>
          </button>
          {menu && (
            <div role="menu" className="absolute top-[calc(100%-2px)] right-0 left-0 z-40 rounded-[14px] border border-[var(--line)] bg-white p-1.5 shadow-xl">
              {people
                .filter((p) => p.active)
                .map((p) => (
                  <button key={p.id} role="menuitem" onClick={() => switchTo(p)} className={cn("flex w-full items-center gap-2.5 rounded-[10px] p-2 text-left hover:bg-[var(--soft)]", p.id === user.id && "bg-[var(--soft)]")}>
                    <span className="av sm" style={{ background: avatarColor(p.id) }}>
                      {initials(p.name)}
                    </span>
                    <span className="flex-1 text-[14px]">{p.name}</span>
                    <span className="text-[12px] text-[var(--mute)] capitalize">{p.role}</span>
                  </button>
                ))}
              <button role="menuitem" onClick={signOut} className="mt-1 flex w-full items-center gap-2.5 rounded-[10px] border-t border-[var(--line)] p-2 text-left text-[14px] text-[var(--ink2)] hover:bg-[var(--soft)]">
                <LogOut className="size-4" /> Sign out
              </button>
            </div>
          )}
        </div>
        <nav aria-label="Main">
          {GROUPS.filter((g) => !g.admin || isAdmin).map((g) => (
            <div key={g.label}>
              <div className="lab">{g.label}</div>
              {g.items.map((n) => (
                <Link key={n.href} href={n.href} className={cn("ni", (active(n.href) || (isCase && from === n.href.slice(1))) && "on")} aria-current={active(n.href) ? "page" : undefined}>
                  <n.icon className="size-[18px]" aria-hidden />
                  {n.label}
                  {n.count && c[n.count] != null && <span className={cn("ct", n.count === "review" && c.review > 0 && "hot")}>{c[n.count]}</span>}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <p className="sfoot">Not affiliated with SBI Life. Agents run on Sarvam Managed Agents.</p>
      </aside>
      <main className="main">
        <header className="top">
          <button className="pill sm ham" onClick={() => setSideOpen(true)} aria-label="Open menu">
            Menu
          </button>
          <div className="crumb">
            {isCase ? (
              <>
                <Link href={`/${from}`}>{CRUMB[from] ?? "Work queue"}</Link>
                <ChevronRight className="size-4 text-[var(--mute)]" aria-hidden />
                <span className="mono">{path.split("/")[2]}</span>
              </>
            ) : path === "/rules/simulate" ? (
              <>
                <Link href="/rules">Rules</Link>
                <ChevronRight className="size-4 text-[var(--mute)]" aria-hidden />
                <span>Simulator</span>
              </>
            ) : path.startsWith("/evals/chat/") ? (
              <>
                <Link href="/evals">{CRUMB.evals}</Link>
                <ChevronRight className="size-4 text-[var(--mute)]" aria-hidden />
                <Link href={`/evals?run=${path.split("/")[3]}`} className="mono">{path.split("/")[3]}</Link>
                <ChevronRight className="size-4 text-[var(--mute)]" aria-hidden />
                <span className="mono">{path.split("/")[4]}</span>
              </>
            ) : path.startsWith("/conversations/") ? (
              <>
                <Link href={`/${seg}`}>{CRUMB[seg]}</Link>
                <ChevronRight className="size-4 text-[var(--mute)]" aria-hidden />
                <span className="mono">{path.split("/")[2]}</span>
              </>
            ) : (
              <span>{CRUMB[seg] ?? "Work queue"}</span>
            )}
          </div>
          <div className="grow" />
          {live.data && (
            <span className="tag hide-s" title="Live underwriting rules">
              Rules v{live.data.version}
            </span>
          )}
        </header>
        <div className={cn("view", isCase && "fill")}>
          {blocked ? (
            <div className="flex flex-col items-center gap-2 py-24 text-center">
              <Lock className="size-6 text-[var(--mute)]" />
              <p className="text-[15px] font-medium">Admins only</p>
              <p className="text-[14px] text-[var(--mute)]">Ask an admin if you need access to this page.</p>
            </div>
          ) : (
            children
          )}
        </div>
      </main>
      {sideOpen && <div className="scrim" style={{ zIndex: 75 }} onClick={() => setSideOpen(false)} />}
    </div>
  );
}
