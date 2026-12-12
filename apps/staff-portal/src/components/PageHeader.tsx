import type { ReactNode } from "react";

export function PageHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-[1280px] flex-wrap items-end justify-between gap-4 px-8 pt-7 pb-5 max-sm:px-4">
      <div>
        <h1 className="t">{title}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
