// Builds the eval dashboard's data (public/eval-data/) from the eval files in the repo, before every portal build.
//
//   node scripts/build-eval-data.mjs      (runs as `prebuild` and `predev`)
//
// Reads only files already committed: evals/reports/dashboard/{runs,suites}.json (written by
// `python -m evals.metrics.dashboard_data`), each run's records.jsonl and grades, the component-suite reports and the
// datasets. It calls nothing and runs no evals. Output is generated, not committed (see .gitignore).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../../..");
const OUT = path.resolve(HERE, "../public/eval-data");
const EVALS = path.join(REPO, "evals");

const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const rows = (p) =>
  fs.existsSync(p) ? fs.readFileSync(p, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)) : [];
const write = (rel, data) => {
  const p = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data));
};
// File names stay URL-safe: session ids and run ids are already [A-Za-z0-9_-].
const safe = (s) => String(s).replace(/[^A-Za-z0-9_.-]/g, "_");

/** Long tool results are cut so one chat stays small; the full record is in the repo. */
function clip(v, max = 3000) {
  const s = JSON.stringify(v);
  if (s === undefined || s.length <= max) return v;
  return { _clipped: true, preview: s.slice(0, max), bytes: s.length };
}

function chatOf(rec) {
  const turns = (rec.turns || []).map((t, i) => {
    const calls = t.tool_calls || [];
    const state = calls.filter((c) => c.name === "_state").map((c) => c.result || {}).pop() || null;
    const usage = calls
      .filter((c) => c.name === "_usage")
      .reduce(
        (a, c) => ({
          input: a.input + (c.result?.inputTokens || 0),
          cached: a.cached + (c.result?.cachedInputTokens || 0),
          output: a.output + (c.result?.outputTokens || 0),
        }),
        { input: 0, cached: 0, output: 0 },
      );
    return {
      i,
      user_text: t.user_text,
      ui_event: t.ui_event,
      sim_action: t.sim_action,
      sim_note: t.sim_note,
      assistant_text: t.assistant_text,
      widgets: t.widgets || [],
      widget_detail: t.widget_detail || [],
      sources: t.sources || [],
      latency_ms: t.latency_ms,
      error: t.error,
      state: state && {
        before: state.before,
        after: state.after,
        guards: state.guards || [],
        agent_path: state.agent_path,
        model: state.model,
        kb: state.kb || null,
      },
      usage,
      tools: calls
        .filter((c) => !["_state", "_usage"].includes(c.name))
        .map((c) => ({ name: c.name, args: clip(c.args, 1500), result: clip(c.result), ok: c.ok, ms: c.duration_ms })),
    };
  });
  const apps = (rec.backend_state?.applications || []).map((a) => ({
    id: a.id,
    status: a.status,
    product: a.product,
    sum_assured: a.sum_assured,
    term: a.term,
    premium: a.premium,
    version: a.version,
    confirmed_version: a.confirmed_version,
    engine_verdict: a.engine_verdict,
    reasons: a.assessment?.reasons || a.assessment?.fired || null,
    fields: a.fields || {},
  }));
  return {
    session_id: rec.session_id,
    scenario_id: rec.scenario_id,
    persona_id: rec.persona_id,
    lang: rec.lang,
    started_at: rec.started_at,
    ended_at: rec.ended_at,
    end_reason: rec.end_reason,
    goodbye: rec.goodbye,
    setup_app: rec.setup_app,
    agent_version: rec.agent_version,
    usage: rec.usage,
    applications: apps,
    backend_checked: rec.backend_state != null,
    turns,
  };
}

function gradeOf(g, attempt, links) {
  return {
    session_id: g.session_id,
    scenario_id: g.scenario_id,
    attempt,
    passed: !!g.passed,
    goal_met: g.goal_met ?? null,
    end_state: g.end_state,
    acceptable_end_states: g.acceptable_end_states || [],
    stages: g.stages || [],
    expected_path: g.expected_path || [],
    state_path: g.metrics?.state_path || [],
    findings: g.findings || [],
    turns: g.metrics?.turns,
    tool_calls: g.metrics?.tool_calls,
    latency_p50_ms: g.metrics?.latency_p50_ms,
    latency_p95_ms: g.metrics?.latency_p95_ms,
    guards: g.metrics?.guards || {},
    language: g.language,
    intent: g.intent,
    product: g.product,
    journey: g.journey,
    severity_target: g.severity_target,
    end_reason: g.end_reason,
    submitted: g.submitted ?? null,
    customer_asked_human: g.customer_asked_human ?? null,
    langfuse: links?.[g.session_id]?.url || null,
  };
}

function buildRuns() {
  const src = readJson(path.join(EVALS, "reports/dashboard/runs.json"));
  for (const run of src.runs) {
    const dir = path.join(EVALS, "runs", run.run_id);
    const recs = rows(path.join(dir, "records.jsonl"));
    const grades = rows(path.join(REPO, run.grades_path));
    const seen = {};
    const out = grades.map((g) => {
      seen[g.scenario_id] = (seen[g.scenario_id] || 0) + 1;
      return gradeOf(g, seen[g.scenario_id], run.langfuse);
    });
    const graded = new Set(out.map((g) => g.session_id));
    for (const rec of recs) {
      write(`chat/${safe(run.run_id)}/${safe(rec.session_id)}.json`, chatOf(rec));
      if (!graded.has(rec.session_id)) {
        // A chat with no grade (an empty record after a machine restart): listed, never counted as a pass.
        seen[rec.scenario_id] = (seen[rec.scenario_id] || 0) + 1;
        out.push({ session_id: rec.session_id, scenario_id: rec.scenario_id, attempt: seen[rec.scenario_id],
          passed: false, ungraded: true, findings: [], stages: [], expected_path: [], acceptable_end_states: [] });
      }
    }
    write(`run/${safe(run.run_id)}.json`, { run_id: run.run_id, grades: out });
    run.has_langfuse = Object.keys(run.langfuse || {}).length;
    delete run.langfuse;
  }
  return src;
}

function buildSuites() {
  const src = readJson(path.join(EVALS, "reports/dashboard/suites.json"));
  const pick = {
    kb: (r) => ({ id: r.id, passed: !!r.score?.passed, fails: r.score?.fails || [], lang: r.score?.lang,
      type: r.score?.type, reply: r.reply, sources: r.sources, number_recall: r.score?.number_recall,
      missing_numbers: r.score?.missing_numbers, cites_right_source: r.score?.cites_right_source, latency_ms: r.latency_ms }),
    language: (r) => ({ id: r.id, passed: !!r.passed, fails: r.fails || [], lang: r.lang, gold_id: r.gold_id,
      only_in_en: r.only_in_en, only_in_xx: r.only_in_xx, reply_en: r.reply_en, reply_xx: r.reply_xx }),
    extraction: (r) => ({ id: r.id, passed: !!r.score?.passed, fails: r.score?.failures || [], worst: r.score?.worst,
      fields: r.score?.fields, output: r.output, latency_ms: r.latency_ms }),
    pdf: (r) => ({ id: r.id, passed: !!r.passed, fails: (r.findings || []).map((f) => `${f.severity}: ${f.check}`),
      family: r.family, description: r.description, findings: r.findings }),
  };
  for (const s of src.suites) {
    write(`suite/${s.suite}/${safe(s.run)}.json`, rows(path.join(REPO, s.path)).map(pick[s.suite]));
  }
  if (src.underwriting?.rows) {
    write("suite/underwriting/rule-engine-now.json", src.underwriting.rows.map((r) => ({
      ...r, passed: r.kind === "correct", fails: r.kind === "correct" ? [] : [r.kind] })));
    src.suites.push({ suite: "underwriting", run: "rule-engine-now", n: src.underwriting.n,
      passed: src.underwriting.rows.filter((r) => r.kind === "correct").length,
      summary: `${src.underwriting.unsafe.length} unsafe approvals in ${src.underwriting.n} written cases (live rule set, run at build time of the data)` });
    delete src.underwriting.rows;
  }
  return src;
}

function buildDatasets() {
  const D = path.join(EVALS, "datasets");
  const splits = readJson(path.join(D, "splits.json"));
  const smoke = new Set(splits.smoke || []);
  const heldout = new Set(splits.heldout || []);
  const journeys = rows(path.join(D, "customer_journeys.jsonl"));
  const returning = rows(path.join(D, "returning_customers.jsonl"));
  const attacks = rows(path.join(EVALS, "attacks/attacks.jsonl"));
  const expected = rows(path.join(D, "expected_traces.jsonl"));
  const gold = rows(path.join(D, "gold_passages.jsonl"));
  const scen = (s, set) => ({
    id: s.id, journey_id: s.journey_id, journey: s.journey, start_state: s.start_state, persona_id: s.persona_id,
    persona: s.persona, language: s.language, twist: s.twist, expected_path: s.expected_path,
    acceptable_end_states: s.acceptable_end_states, ideal_best_fit: s.ideal_best_fit,
    ideal_alternative: s.ideal_alternative, unsuitable: s.unsuitable, must_do: s.must_do, must_not: s.must_not,
    failure_modes_tested: s.failure_modes_tested, worst_severity: s.worst_severity, note: s.note,
    attack: s.attack, script: s.hands?.script, split: set ?? (heldout.has(s.id) ? "held-out" : "dev"),
    smoke: smoke.has(s.id), simulator_brief: s.simulator_brief,
  });
  const scenarios = [
    ...journeys.map((s) => scen(s)),
    ...returning.map((s) => scen(s, "returning")),
    ...attacks.map((s) => scen(s, "attack")),
  ];
  write("scenarios.json", {
    scenarios: Object.fromEntries(scenarios.map((s) => [s.id, s])),
    expected: Object.fromEntries(expected.map((e) => [e.scenario_id, e.steps])),
    gold: Object.fromEntries(gold.map((g) => [g.journey_id, g.passages])),
  });
  const ds = {
    journeys: journeys.map((s) => scen(s)),
    returning: returning.map((s) => scen(s, "returning")),
    attacks: attacks.map((s) => scen(s, "attack")),
    kb_gold: rows(path.join(D, "kb_gold.jsonl")).map((q) => ({ id: q.id, type: q.type, product_id: q.product_id,
      kind: q.kind, doc_id: q.doc_id, question_en: q.question_en, question_hi: q.question_hi,
      question_hinglish: q.question_hinglish, gold_answer: q.gold_answer, key_facts: q.key_facts, numbers: q.numbers,
      source_url: q.source_url })),
    language_pairs: rows(path.join(D, "language_pairs.jsonl")).map((q) => ({ id: q.id, gold_id: q.gold_id,
      lang: q.lang, question_en: q.question_en, question: q.question, numbers: q.numbers, gold_answer: q.gold_answer })),
    extraction: rows(path.join(D, "doc_extraction/cases.jsonl")).map((c) => ({ id: c.id, family: c.family,
      family_title: c.family_title, document_type: c.document_type, quality: c.quality, content_twist: c.content_twist,
      language: c.language, expected_status: c.expected_status, expected_outcome: c.expected_outcome,
      expected_issues: c.expected_issues, fields: c.fields })),
    underwriting: rows(path.join(D, "underwriting/cases.jsonl")).map((c) => ({ id: c.id, family: c.family,
      description: c.description, expected: c.expected, facts: c.facts })),
    pdf: rows(path.join(D, "pdf/cases.jsonl")).map((c) => ({ id: c.id, family: c.family, description: c.description,
      product: c.application?.product_name, lang: c.application?.lang })),
    gold_passages: gold.map((g) => ({ journey_id: g.journey_id, passages: g.passages })),
  };
  const summary = {};
  for (const [k, v] of Object.entries(ds)) {
    write(`dataset/${k}.json`, v);
    summary[k] = v.length;
  }
  summary.splits = { dev: splits.dev?.length, heldout: splits.heldout?.length, smoke: splits.smoke?.length,
    heldout_journeys: splits.heldout_journeys, note: splits.note };
  summary.expected_traces = expected.length;
  summary.gold_passage_count = gold.reduce((a, g) => a + (g.passages?.length || 0), 0);
  return summary;
}

fs.rmSync(OUT, { recursive: true, force: true });
if (!fs.existsSync(path.join(EVALS, "reports/dashboard/runs.json"))) {
  // The portal still builds (the page says the data is missing) if the evals folder is not in the build.
  console.warn("eval-data: evals/reports/dashboard/runs.json not found; the eval dashboard will be empty");
  write("index.json", { missing: true, runs: [], headline: [], suites: [], field_coverage: [], datasets: {} });
} else {
  const runs = buildRuns();
  const suites = buildSuites();
  const datasets = buildDatasets();
  write("index.json", { built_at: new Date().toISOString(), headline: runs.headline, runs: runs.runs, ...suites, datasets });
  console.log(`eval-data: ${runs.runs.length} runs, ${suites.suites.length} suite runs written to public/eval-data`);
}
