import type { Rule } from "./types";

// Serialise the editor's rules back to the YAML the backend validates.
export function toYaml(rules: Rule[]): string {
  const q = (s: string) => JSON.stringify(s);
  const v = (x: unknown) => (typeof x === "string" ? q(x) : JSON.stringify(x));
  const lines = ["# Edited in the staff portal. Verdict = worst outcome among fired rules.", "name: SBI Life first-pass underwriting (demo)", "rules:"];
  for (const r of rules) {
    lines.push(`  - id: ${q(r.id)}`, `    name: ${q(r.name)}`, `    outcome: ${r.outcome}`, `    match: ${r.match ?? "all"}`);
    if (r.enabled === false) lines.push("    enabled: false");
    lines.push("    conditions:");
    for (const c of r.conditions) lines.push(`      - {field: ${c.field}, op: ${q(c.op)}, value: ${v(c.value)}}`);
    lines.push(`    reason: ${q(r.reason)}`);
    if (r.reason_hi) lines.push(`    reason_hi: ${q(r.reason_hi)}`);
  }
  return lines.join("\n") + "\n";
}
