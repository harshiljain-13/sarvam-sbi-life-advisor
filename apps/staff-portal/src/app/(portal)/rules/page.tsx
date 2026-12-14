"use client";

import { Code2, ListChecks, Plus, Rocket, RotateCcw, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, errorText } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateTime } from "@/lib/format";
import { toYaml } from "@/lib/rulesYaml";
import type { Rule, RuleSetFull, RuleSetMeta } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { PageHeader } from "@/components/PageHeader";
import { Badge, Button, Card, Dialog, ErrorNote, Field, inputCls, Skeleton, textareaCls, useToast, VerdictBadge } from "@/components/ui";

const BOOL_FIELDS = new Set(["age_below_entry", "age_above_entry", "has_diabetes", "has_hypertension", "has_heart_condition", "has_cancer", "smoker", "alcohol_regular", "hazardous_occupation", "income_proof_missing"]);

export default function RulesPage() {
  const router = useRouter();
  const toast = useToast();
  const live = useApi<RuleSetFull>("/v1/staff/rulesets/live");
  const versions = useApi<RuleSetMeta[]>("/v1/staff/rulesets");
  const fields = useApi<{ fields: Record<string, string>; ops: string[] }>("/v1/staff/rules/fields");
  const [base, setBase] = useState<RuleSetFull | null>(null);
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [sel, setSel] = useState(0);
  const [mode, setMode] = useState<"form" | "yaml">("form");
  const [yamlText, setYamlText] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState<RuleSetMeta | null>(null);
  const [publishNote, setPublishNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (live.data && !base) {
      // Load the live rule set into the editor once it arrives.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setBase(live.data);
      setRules(structuredClone(live.data.rules));
    }
  }, [live.data, base]);

  const dirty = useMemo(() => base && rules && toYaml(rules) !== toYaml(base.rules), [base, rules]);

  async function loadVersion(v: number) {
    try {
      const rs = await api<RuleSetFull>(`/v1/staff/rulesets/${v}`);
      setBase(rs);
      setRules(structuredClone(rs.rules));
      setSel(0);
      setMode("form");
    } catch (e) {
      toast(errorText(e), "err");
    }
  }

  async function toForm() {
    const r = await api<{ ok: boolean; problems?: string[]; rules?: Rule[] }>("/v1/staff/rulesets/validate", { method: "POST", json: { yaml: yamlText } });
    if (!r.ok) {
      setProblems(r.problems ?? []);
      return;
    }
    setProblems([]);
    setRules(r.rules!);
    setMode("form");
  }

  async function saveDraft() {
    if (!rules) return;
    setSaving(true);
    try {
      const yaml = mode === "yaml" ? yamlText : toYaml(rules);
      const rs = await api<RuleSetFull>("/v1/staff/rulesets", { method: "POST", json: { yaml, note, based_on: base?.version } });
      toast(`Saved draft v${rs.version}. Nothing is live until you publish it.`);
      setNote("");
      versions.reload();
      await loadVersion(rs.version);
    } catch (e) {
      setProblems(errorText(e).split("; "));
      toast("The rule set has problems", "err");
    } finally {
      setSaving(false);
    }
  }

  async function publish() {
    if (!publishing) return;
    setBusy(true);
    try {
      await api(`/v1/staff/rulesets/${publishing.version}/publish`, { method: "POST", json: { note: publishNote } });
      toast(`Rules v${publishing.version} are live for new submissions`);
      setPublishing(null);
      setPublishNote("");
      versions.reload();
      live.reload();
      await loadVersion(publishing.version);
      router.refresh();
    } catch (e) {
      toast(errorText(e), "err");
    } finally {
      setBusy(false);
    }
  }

  const update = (patch: Partial<Rule>) => setRules((rs) => rs!.map((r, i) => (i === sel ? { ...r, ...patch } : r)));
  const rule = rules?.[sel];

  return (
    <>
      <PageHeader
        title="Underwriting rules"
        sub={base ? `Editing from v${base.version} (${base.status}). Saving creates a draft. Nothing changes until you publish it from the version history.` : "Loading…"}
        actions={
          <>
            {dirty && (
              <Button
                variant="ghost"
                onClick={() => {
                  setRules(structuredClone(base!.rules));
                  setProblems([]);
                }}
              >
                <RotateCcw className="size-4" /> Discard changes
              </Button>
            )}
            <Button
              onClick={() => {
                if (mode === "form") {
                  setYamlText(toYaml(rules ?? []));
                  setMode("yaml");
                } else toForm();
              }}
            >
              {mode === "form" ? <Code2 className="size-4" /> : <ListChecks className="size-4" />} {mode === "form" ? "YAML view" : "Form view"}
            </Button>
          </>
        }
      />
      <div className="grid gap-4 p-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4">
          {live.error && <ErrorNote text={live.error} onRetry={live.reload} />}
          {problems.length > 0 && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">
              <p className="font-medium">Fix these before saving:</p>
              <ul className="ml-4 list-disc">
                {problems.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          {!rules ? (
            <Skeleton className="h-[520px]" />
          ) : mode === "yaml" ? (
            <Card title="YAML" pad={false}>
              <textarea aria-label="Rule set YAML" spellCheck={false} value={yamlText} onChange={(e) => setYamlText(e.target.value)} className="h-[560px] w-full resize-y rounded-b-lg p-4 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none" />
            </Card>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
              <Card
                title={`${rules.length} rules`}
                pad={false}
                actions={
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setRules((rs) => [...rs!, { id: `UW-NEW-${rs!.length + 1}`, name: "New rule", outcome: "refer", match: "all", conditions: [{ field: "age", op: ">", value: 60 }], reason: "Age is {age}." }]);
                      setSel(rules.length);
                    }}
                  >
                    <Plus className="size-3.5" /> Add
                  </Button>
                }
              >
                <ul className="divide-y divide-slate-100">
                  {rules.map((r, i) => {
                    const orig = base?.rules.find((x) => x.id === r.id);
                    const changed = !orig || JSON.stringify(orig) !== JSON.stringify(r);
                    return (
                      <li key={i}>
                        <button onClick={() => setSel(i)} className={cn("flex w-full items-center gap-2 px-3 py-2 text-left", i === sel ? "bg-brand-50/60" : "hover:bg-slate-50", r.enabled === false && "opacity-50")}>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
                              {r.id} {changed && <span className="size-1.5 rounded-full bg-accent" title="Changed" />}
                            </span>
                            <span className="block truncate text-[13px] text-slate-800">{r.name}</span>
                          </span>
                          <VerdictBadge verdict={r.outcome} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </Card>
              {rule && (
                <Card
                  title={<span className="font-mono">{rule.id}</span>}
                  actions={
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 text-xs text-slate-600">
                        <input type="checkbox" className="accent-brand" checked={rule.enabled !== false} onChange={(e) => update({ enabled: e.target.checked ? undefined : false })} /> Enabled
                      </label>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Delete rule"
                        onClick={() => {
                          setRules((rs) => rs!.filter((_, i) => i !== sel));
                          setSel(0);
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  }
                >
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="ID">
                        <input className={cn(inputCls, "font-mono")} value={rule.id} onChange={(e) => update({ id: e.target.value })} />
                      </Field>
                      <Field label="Outcome when it fires">
                        <select className={inputCls} value={rule.outcome} onChange={(e) => update({ outcome: e.target.value as Rule["outcome"] })}>
                          <option value="refer">Refer to underwriter</option>
                          <option value="decline">Decline</option>
                        </select>
                      </Field>
                    </div>
                    <Field label="Name">
                      <input className={inputCls} value={rule.name} onChange={(e) => update({ name: e.target.value })} />
                    </Field>
                    <div>
                      <div className="mb-1 flex items-center gap-2 text-xs font-medium text-slate-700">
                        Fires when
                        <select className={cn(inputCls, "h-7 w-auto text-xs")} value={rule.match ?? "all"} onChange={(e) => update({ match: e.target.value as "all" | "any" })}>
                          <option value="all">all</option>
                          <option value="any">any</option>
                        </select>
                        of these match
                      </div>
                      <ul className="space-y-1.5">
                        {rule.conditions.map((c, ci) => {
                          const setC = (p: Partial<typeof c>) => update({ conditions: rule.conditions.map((x, j) => (j === ci ? { ...x, ...p } : x)) });
                          const isBool = BOOL_FIELDS.has(c.field);
                          return (
                            <li key={ci} className="flex items-center gap-1.5">
                              <select
                                aria-label="Field"
                                className={cn(inputCls, "flex-1 font-mono text-xs")}
                                value={c.field}
                                title={fields.data?.fields[c.field]}
                                onChange={(e) => setC({ field: e.target.value, ...(BOOL_FIELDS.has(e.target.value) ? { op: "==", value: true } : {}) })}
                              >
                                {Object.keys(fields.data?.fields ?? { [c.field]: "" }).map((f) => (
                                  <option key={f} value={f}>
                                    {f}
                                  </option>
                                ))}
                              </select>
                              <select aria-label="Operator" className={cn(inputCls, "w-20 font-mono text-xs")} value={c.op} onChange={(e) => setC({ op: e.target.value })}>
                                {(fields.data?.ops ?? [c.op]).map((o) => (
                                  <option key={o}>{o}</option>
                                ))}
                              </select>
                              {isBool ? (
                                <select aria-label="Value" className={cn(inputCls, "w-24 text-xs")} value={String(c.value)} onChange={(e) => setC({ value: e.target.value === "true" })}>
                                  <option value="true">true</option>
                                  <option value="false">false</option>
                                </select>
                              ) : (
                                <input
                                  aria-label="Value"
                                  className={cn(inputCls, "w-28 font-mono text-xs")}
                                  value={String(c.value ?? "")}
                                  onChange={(e) => setC({ value: e.target.value === "" || Number.isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value) })}
                                />
                              )}
                              <button
                                aria-label="Remove condition"
                                disabled={rule.conditions.length === 1}
                                onClick={() => update({ conditions: rule.conditions.filter((_, j) => j !== ci) })}
                                className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                      <Button size="sm" variant="ghost" className="mt-1" onClick={() => update({ conditions: [...rule.conditions, { field: "age", op: ">", value: 0 }] })}>
                        <Plus className="size-3.5" /> Condition
                      </Button>
                      {fields.data && <p className="mt-1 text-[11px] text-slate-500">{rule.conditions.map((c) => `${c.field}: ${fields.data!.fields[c.field] ?? "?"}`).join(" · ")}</p>}
                    </div>
                    <Field label="Reason (English)" hint="Shown in the trace. Use {field} to insert a value, for example {cover_to_income}.">
                      <textarea className={textareaCls} rows={2} value={rule.reason} onChange={(e) => update({ reason: e.target.value })} />
                    </Field>
                    <Field label="Reason (Hindi)">
                      <textarea className={textareaCls} rows={2} value={rule.reason_hi ?? ""} onChange={(e) => update({ reason_hi: e.target.value || undefined })} />
                    </Field>
                  </div>
                </Card>
              )}
            </div>
          )}
          <Card>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[260px] flex-1">
                <Field label="Change note" hint="Why you're changing the rules. Goes into the version history and the audit log.">
                  <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Raise under-35 income multiple to 30x" />
                </Field>
              </div>
              <Button variant="primary" onClick={saveDraft} loading={saving} disabled={!dirty && mode === "form"}>
                <Save className="size-4" /> Save draft
              </Button>
            </div>
          </Card>
        </div>

        <Card title="Version history" pad={false}>
          {!versions.data ? (
            <div className="p-4">
              <Skeleton className="h-32" />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {versions.data.map((v) => (
                <li key={v.version} className={cn("px-4 py-2.5", base?.version === v.version && "bg-brand-50/40")}>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[13px] font-medium">v{v.version}</span>
                    <Badge tone={v.status === "live" ? "green" : v.status === "draft" ? "sky" : "slate"}>{v.status}</Badge>
                    <span className="ml-auto text-[11px] text-slate-500">{dateTime(v.published_at ?? v.created_at)}</span>
                  </div>
                  {v.note && <p className="mt-0.5 text-xs text-slate-600">{v.note}</p>}
                  <div className="mt-1 flex gap-2">
                    <button className="text-xs text-brand hover:underline" onClick={() => loadVersion(v.version)}>
                      Open in editor
                    </button>
                    {v.status !== "live" && (
                      <button className="text-xs text-brand hover:underline" onClick={() => setPublishing(v)}>
                        {v.status === "retired" ? "Roll back to this" : "Publish"}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <Dialog
        open={!!publishing}
        onClose={() => setPublishing(null)}
        title={publishing ? `Publish rules v${publishing.version}?` : ""}
        footer={
          <>
            <Button onClick={() => setPublishing(null)}>Cancel</Button>
            <Button variant="primary" onClick={publish} loading={busy}>
              <Rocket className="size-4" /> Publish
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-[13px] text-slate-700">
          <p>
            v{publishing?.version} becomes the live rule set for <b>new submissions only</b>. Cases already in review keep their verdict and show a banner that a newer rule set exists. To roll back, publish an earlier version again.
          </p>
          <Field label="Change note">
            <input className={inputCls} value={publishNote} onChange={(e) => setPublishNote(e.target.value)} placeholder={publishing?.note || "What changed and why"} />
          </Field>
        </div>
      </Dialog>
    </>
  );
}
