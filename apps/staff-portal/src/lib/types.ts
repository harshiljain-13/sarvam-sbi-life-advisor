export type Verdict = "approve" | "refer" | "decline";
export type Status = "draft" | "confirmed" | "submitted" | "underwriting_done" | "in_review" | "awaiting_customer" | "approved" | "rejected";

export type QueueRow = {
  id: string;
  customer: string;
  mobile: string;
  product: string;
  product_id: string;
  sum_assured: number;
  premium: number;
  engine_verdict: Verdict | null;
  top_reason: string;
  top_rule: string | null;
  lang: string;
  submitted_at: string | null;
  sla_due: string | null;
  sla_breached: boolean;
  status: Status;
  assignee: { id: number; name: string } | null;
  info_answered: boolean;
  offer_response?: "accepted" | "declined" | null;
  open_change_requests: number;
};

export type ChangeRequest = {
  id: number;
  kind: string;
  details: string;
  material: boolean;
  status: "open" | "resolved";
  resolution: string | null;
  resolved_by: string | null;
  created_at: string;
  resolved_at: string | null;
};

export type Condition = { field: string; op: string; value: unknown; actual?: unknown; matched?: boolean };
export type TraceItem = {
  id: string;
  name: string;
  outcome: "refer" | "decline";
  fired: boolean;
  match: "all" | "any";
  conditions: Condition[];
  reason: string | null;
  reason_hi: string | null;
};

export type Extracted = { key: string; label: string; value: string; confidence: number; customer_value?: string };

export type Detail = QueueRow & {
  customer_full: { name: string; mobile: string; dob: string | null; lang: string };
  term: number;
  riders: string[];
  fields: Record<string, string>;
  version: number;
  confirmed_version: number | null;
  product_kind: string;
  info_request: { kind?: "counter_offer"; offer?: Offer; items: string[]; message: string; requested_at: string; by: string; answered_at?: string; reply?: string; offer_response?: "accepted" | "declined" } | null;
  change_requests: ChangeRequest[];
  picked_up_at: string | null;
  decided_at: string | null;
  documents: { id: number; doc_type: string; label: string; filename: string; extracted: Extracted[]; created_at: string }[];
  assessment: { verdict: Verdict; ruleset_version: number; features: Record<string, unknown>; trace: TraceItem[]; created_at: string } | null;
  assessments: { verdict: Verdict; ruleset_version: number; created_at: string }[];
  live_ruleset_version: number;
  decisions: { action: string; reason_code: string | null; note: string; items: string[]; customer_message: string; override: boolean; override_reason: string | null; staff: string; created_at: string }[];
  messages: { channel: string; kind: string; lang: string; text: string; created_at: string; delivered_at: string | null }[];
  transcript: { role: string; text: string; text_en: string | null; steps: string[]; widgets: string[]; latency_ms: number | null; at: string }[];
  tool_calls: { name: string; args: Record<string, unknown>; result: Record<string, unknown>; ok: boolean; duration_ms: number; at: string }[];
  audit: AuditRow[];
  ai_summary: { output: AiSummary; agent_version: string; created_at: string } | null;
  can_decide: boolean;
  offer: Offer | null;
  live_preview: { ruleset_version: number; verdict: Verdict; fired: string[]; stopped: string[]; started: string[] } | null;
  reject_reasons: Record<string, string>;
  info_items: Record<string, string>;
};

export type Offer = { sum_assured: number; premium: number; multiple: number; rule: string };

export type AiSummary = { bullets: { text: string; source: string }[]; questions: string[]; suggested_action: string };

export type AuditRow = {
  id: number;
  at: string;
  actor_type: string;
  actor_name: string;
  event_type: string;
  entity_type: string;
  entity_id: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  meta: Record<string, unknown> | null;
};

export type Rule = {
  id: string;
  name: string;
  outcome: "refer" | "decline";
  match?: "all" | "any";
  enabled?: boolean;
  conditions: { field: string; op: string; value: unknown }[];
  reason: string;
  reason_hi?: string;
};

export type RuleSetMeta = { version: number; status: "draft" | "live" | "retired"; note: string; based_on: number | null; created_at: string; published_at: string | null };
export type RuleSetFull = RuleSetMeta & { yaml: string; rules: Rule[] };

export type SimResult = {
  id: number;
  ruleset_version: number;
  base_version: number;
  days: number;
  summary: { applications: number; before: Record<Verdict, number>; after: Record<Verdict, number>; changed: number };
  changed: { application_id: string; customer: string; product: string; status: Status; before: Verdict; after: Verdict; rules_stopped: string[]; rules_started: string[]; new_trace: TraceItem[] }[];
};

export type EvalArea = { area: string; name: string; total: number; passed: number; gate: number };
export type EvalRunRow = { id: number; created_at: string; git_sha: string; agent_version: string; dataset_version: string; total: number; passed: number; pass_rate: number; critical_failures: number; areas: EvalArea[] };
