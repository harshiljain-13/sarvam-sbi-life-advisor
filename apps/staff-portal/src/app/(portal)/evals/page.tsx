"use client";

import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEval, type Index } from "@/lib/evalData";
import { PageHeader } from "@/components/PageHeader";
import { Empty, ErrorNote, Skeleton, Tabs } from "@/components/ui";
import { RunsTab } from "@/components/evals/RunsTab";
import { SuitesTab } from "@/components/evals/SuitesTab";
import { DatasetsTab } from "@/components/evals/DatasetsTab";
import { MetricsTab } from "@/components/evals/MetricsTab";

type Tab = "runs" | "suites" | "datasets" | "metrics";

function Dashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab = (params.get("tab") as Tab) || "runs";
  const { data, error, retry } = useEval<Index>("index.json");
  const built = data?.built_at ? new Date(data.built_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : null;
  // Every choice lives in the URL, so a view can be shared or reopened from the browser history.
  const set = (next: Record<string, string | null>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v == null) q.delete(k);
      else q.set(k, v);
    }
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };
  return (
    <>
      <PageHeader
        title="Eval dashboard"
        sub={
          <>
            Every recorded eval run, the metrics we grade on, and the datasets behind them{built ? `. Data built ${built}` : ""}.{" "}
            <span className="text-[var(--mute)]">Read from the run files in the repo; this page never runs an eval.</span>
          </>
        }
      />
      <div className="mx-auto max-w-[1280px] px-8 pb-4 max-sm:px-4">
          <Tabs<Tab>
            idBase="evals-tab"
            value={tab}
            onChange={(v) => set({ tab: v === "runs" ? null : v })}
            items={[
              { value: "runs", label: "Conversation runs", count: data ? data.runs.length : undefined },
              { value: "suites", label: "Component suites", count: data ? data.suites.length : undefined },
              { value: "datasets", label: "Datasets" },
              { value: "metrics", label: "How we grade" },
            ]}
          />
      </div>
      <div id="evals-tab-panel" role="tabpanel" aria-labelledby={`evals-tab-${tab}`} className="mx-auto max-w-[1280px] space-y-5 px-8 pb-10 max-sm:px-4">
        {error && <ErrorNote text={`Eval data: ${error}`} onRetry={retry} />}
        {!data && !error && <Skeleton className="h-96" />}
        {data?.missing && <Empty title="No eval data in this build" body="The portal build could not find evals/reports/dashboard. Run python -m evals.metrics.dashboard_data and rebuild." />}
        {data && !data.missing && (
          <>
            {tab === "runs" && <RunsTab index={data} p={{ run: params.get("run"), vs: params.get("vs"), q: params.get("q"), only: params.get("only") }} set={set} />}
            {tab === "suites" && <SuitesTab index={data} pick={params.get("suite")} onPick={(s) => set({ suite: s })} />}
            {tab === "datasets" && <DatasetsTab index={data} pick={params.get("ds")} onPick={(s) => set({ ds: s })} />}
            {tab === "metrics" && <MetricsTab />}
          </>
        )}
      </div>
    </>
  );
}

export default function Evals() {
  return (
    <Suspense fallback={<Skeleton className="m-8 h-96" />}>
      <Dashboard />
    </Suspense>
  );
}
