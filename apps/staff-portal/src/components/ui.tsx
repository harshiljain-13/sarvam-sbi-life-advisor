"use client";

import { AlertTriangle, Check, CircleSlash, Clock, Hourglass, Inbox, Loader2, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { STATUS_LABEL } from "@/lib/format";

// Primitives for the underwriting desk: pill buttons (black for the one primary action), pastel tags, white panels.

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "success";
export function Button({
  variant = "secondary",
  size = "md",
  loading,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md"; loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={cn(
        "pill",
        size === "sm" && "sm",
        (variant === "primary" || variant === "success") && "blk",
        variant === "danger" && "red",
        variant === "ghost" && "border-transparent bg-transparent",
        className,
      )}
    >
      {loading && <Loader2 className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

const TONE = { slate: "", green: "g", amber: "a", red: "r", blue: "b", indigo: "l", sky: "b" } as const;
export function Badge({ tone = "slate", children, className }: { tone?: keyof typeof TONE; children: ReactNode; className?: string }) {
  return <span className={cn("tag", TONE[tone], className)}>{children}</span>;
}

export const VERDICT = {
  approve: { tone: "green" as const, icon: Check, label: "Approve" },
  refer: { tone: "amber" as const, icon: AlertTriangle, label: "Refer" },
  decline: { tone: "red" as const, icon: CircleSlash, label: "Decline" },
};
export function VerdictBadge({ verdict }: { verdict: string | null | undefined; size?: "sm" | "lg" }) {
  if (!verdict) return <Badge>-</Badge>;
  const map = VERDICT[verdict as keyof typeof VERDICT];
  if (!map) return <Badge>{verdict}</Badge>;
  const Icon = map.icon;
  return (
    <Badge tone={map.tone}>
      <Icon aria-hidden />
      {map.label}
    </Badge>
  );
}

// `returned`: the customer answered a request or an offer and the case is back in the queue. It is not "New".
export function StatusBadge({ status, returned }: { status: string; returned?: boolean }) {
  const back = returned && status === "underwriting_done";
  const tone = back ? "blue" : ({ approved: "green", rejected: "red", awaiting_customer: "blue", in_review: "indigo", underwriting_done: "slate" } as const)[status as "approved"] ?? "slate";
  const Icon = status === "awaiting_customer" ? Hourglass : status === "in_review" ? Clock : null;
  return (
    <Badge tone={tone}>
      {Icon && <Icon aria-hidden />}
      {back ? "Back from customer" : STATUS_LABEL[status] ?? status}
    </Badge>
  );
}

export function Card({ title, actions, children, className, pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cn("card", className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-5 py-3.5">
          <h2 className="text-[16px] font-semibold">{title}</h2>
          {actions}
        </header>
      )}
      <div className={pad ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-[var(--soft)]", className)} />;
}

export function Empty({ title, body, icon }: { title: string; body?: string; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <div className="rounded-full bg-[var(--soft)] p-3 text-[var(--mute)]">{icon ?? <Inbox className="size-5" />}</div>
      <p className="text-[15px] font-medium">{title}</p>
      {body && <p className="max-w-sm text-[14px] text-[var(--mute)]">{body}</p>}
    </div>
  );
}

export function ErrorNote({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-[var(--rB)] px-4 py-2.5 text-[14px] text-[var(--rF)]">
      <span>{text}</span>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export const inputCls =
  "h-10 w-full rounded-xl border border-[var(--line2)] bg-white px-3 text-[14.5px] placeholder:text-[var(--mute)] focus:border-[var(--mute)] focus:outline-none disabled:bg-[var(--soft2)]";
export const textareaCls =
  "w-full rounded-xl border border-[var(--line2)] bg-white px-3 py-2.5 text-[14.5px] placeholder:text-[var(--mute)] focus:border-[var(--mute)] focus:outline-none";

export function Field({ label, hint, children, error }: { label: string; hint?: string; children: ReactNode; error?: string | null }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[13.5px] text-[var(--ink2)]">{label}</span>
      {children}
      {error ? <span className="block text-[13px] text-[var(--rF)]">{error}</span> : hint ? <span className="block text-[13px] text-[var(--mute)]">{hint}</span> : null}
    </label>
  );
}

/** Page-level tabs: underlined, arrow keys move between them, each controls a panel with id `${idBase}-panel`. */
export function Tabs<T extends string>({ value, onChange, items, className, idBase = "tab" }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode; count?: number }[]; className?: string; idBase?: string }) {
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const i = items.findIndex((it) => it.value === value);
    const j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : null;
    if (j == null) return;
    e.preventDefault();
    const next = items[(j + items.length) % items.length];
    onChange(next.value);
    requestAnimationFrame(() => document.getElementById(`${idBase}-${next.value}`)?.focus());
  };
  return (
    <div role="tablist" onKeyDown={onKey} className={cn("flex flex-wrap gap-1 border-b border-[var(--line2)]", className)}>
      {items.map((it) => {
        const on = value === it.value;
        return (
          <button
            key={it.value}
            id={`${idBase}-${it.value}`}
            role="tab"
            aria-selected={on}
            aria-controls={`${idBase}-panel`}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(it.value)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2.5 text-[14.5px] whitespace-nowrap",
              on ? "border-[var(--ink)] font-medium text-[var(--ink)]" : "border-transparent text-[var(--ink2)] hover:text-[var(--ink)]",
            )}
          >
            {it.label}
            {it.count != null && <span className="ml-1.5 text-[13px] text-[var(--mute)] tabular">{it.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

// Focus moves in, Tab stays inside, Escape closes, focus returns to where it was.
export function useLayer(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>("button,a[href],input,textarea,select,iframe")].filter((x) => !x.hasAttribute("disabled"));
        if (!f.length) return;
        const i = f.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && i <= 0) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && i === f.length - 1) {
          e.preventDefault();
          f[0].focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    setTimeout(() => (ref.current?.querySelector<HTMLElement>("[data-autofocus]") ?? ref.current?.querySelector<HTMLElement>("button, textarea, input, select"))?.focus(), 20);
    return () => {
      window.removeEventListener("keydown", onKey);
      back?.focus?.();
    };
  }, [open, onClose]);
  return ref;
}

export function Dialog({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useLayer(open, onClose);
  if (!open) return null;
  return (
    <>
      <div className="scrim" onMouseDown={onClose} />
      <div className="pointer-events-none fixed inset-0 z-[70] grid place-items-center p-4">
        <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={cn("pointer-events-auto flex w-full flex-col rounded-[22px] bg-white shadow-2xl", wide ? "max-w-2xl" : "max-w-md")}>
          <header className="flex items-center justify-between gap-3 px-6 pt-5 pb-3">
            <h2 className="text-[18px] font-semibold">{title}</h2>
            <button onClick={onClose} aria-label="Close" className="pill sm ico">
              <X />
            </button>
          </header>
          <div className="max-h-[70vh] overflow-y-auto px-6 pb-4 text-[14.5px] text-[var(--ink2)]">{children}</div>
          {footer && <footer className="flex justify-end gap-2 px-6 pb-5">{footer}</footer>}
        </div>
      </div>
    </>
  );
}

export function Drawer({ open, onClose, title, sub, children, narrow, tabs }: { open: boolean; onClose: () => void; title: ReactNode; sub?: ReactNode; children: ReactNode; narrow?: boolean; tabs?: ReactNode }) {
  const ref = useLayer(open, onClose);
  if (!open) return null;
  return (
    <>
      <div className="scrim" onMouseDown={onClose} />
      <aside ref={ref} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : "Details"} className={cn("drawer", narrow && "narrow")}>
        <div className="dh">
          <div className="flex-1">
            <h2 className="s">{title}</h2>
            {sub && <div className="mute sm">{sub}</div>}
          </div>
          <button className="pill sm ico" onClick={onClose} aria-label="Close" data-autofocus>
            <X />
          </button>
        </div>
        {tabs}
        <div className="dbd">{children}</div>
      </aside>
    </>
  );
}

type Toast = { id: number; text: string; tone: "ok" | "err"; action?: { label: string; run: () => void }; ms: number };
type Push = (text: string, tone?: "ok" | "err", opts?: { action?: { label: string; run: () => void }; ms?: number }) => void;
const ToastCtx = createContext<Push>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback<Push>((text, tone = "ok", opts = {}) => {
    const id = Date.now() + Math.random();
    const ms = opts.ms ?? (opts.action ? 8000 : 3500);
    setToasts((t) => [...t, { id, text, tone, action: opts.action, ms }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div aria-live="polite" className="toastw">
        {toasts.map((t) => (
          <div key={t.id} className={cn("toast", t.tone === "err" && "err")}>
            <span>{t.text}</span>
            {t.action && (
              <button
                onClick={() => {
                  t.action!.run();
                  setToasts((x) => x.filter((y) => y.id !== t.id));
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

export function AiLabel() {
  return <span className="ailab">Written by AI · does not decide</span>;
}
