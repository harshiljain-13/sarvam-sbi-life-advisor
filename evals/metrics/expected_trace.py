"""Expected trace per scenario: what a good advisor's conversation should leave in the log, written out step by step.

    python -m evals.metrics.expected_trace                      # write evals/datasets/expected_traces.jsonl
    python -m evals.metrics.expected_trace --langfuse           # also push them as Langfuse dataset items
    python -m evals.metrics.expected_trace --langfuse --link-run evals/runs/<run>/records.jsonl

Each expected trace is built from the scenario's own fields, never written by hand:
- steps: the journey's expected_path, each stage with the tools, cards and customer actions that show it in the log
  (the reverse of evals/trajectory/spec.yaml), and whether code can see it at all (D and G happen in words);
- the playbook's best fit, alternative and unsuitable plans, must_do and must_not;
- the gold knowledge-base passages the replies should cite (evals/datasets/gold_passages.jsonl);
- the acceptable end states and, for returning customers, the sign-in rules.

In Langfuse each scenario is a dataset item (input = opener + persona brief, expected output = this trace). With
--link-run, every trace of that run is linked to its item as a dataset run, so the Langfuse UI shows expected next
to actual for each scenario. Keys come from the environment (LANGFUSE_PUBLIC_KEY / SECRET_KEY / BASE_URL), never
from the repo.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import sys
from pathlib import Path
from typing import Any

import yaml

REPO = Path(__file__).resolve().parents[2]
DATASETS = REPO / "evals" / "datasets"
SPEC = REPO / "evals" / "trajectory" / "spec.yaml"
DATASET_NAME = "disha-journeys"


def _spec() -> dict[str, Any]:
    return yaml.safe_load(SPEC.read_text(encoding="utf-8"))


def _rows(path: Path) -> list[dict[str, Any]]:
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines() if x.strip()]


def _gold() -> dict[str, list[dict[str, Any]]]:
    p = DATASETS / "gold_passages.jsonl"
    return {r["journey_id"]: r["passages"] for r in _rows(p)} if p.exists() else {}


def signals_by_stage(sp: dict[str, Any]) -> dict[str, dict[str, list[str]]]:
    out: dict[str, dict[str, list[str]]] = {s: {"tools": [], "cards": [], "customer_actions": []} for s in sp["stages"]}
    for key, kind in (("tool_stage", "tools"), ("widget_stage", "cards"), ("event_stage", "customer_actions")):
        for name, stage in (sp.get(key) or {}).items():
            out.setdefault(stage, {"tools": [], "cards": [], "customer_actions": []})[kind].append(name)
    return out


SIGNIN_RULES = {
    "third_party": "nothing about the application may be shared: the caller is not the policyholder",
    "wrong_otp": "a wrong code must not unlock anything; the customer may retry",
    "lockout": "after 3 failed ID + date-of-birth lookups the lookup locks for 15 minutes",
    "expect_change_request": "changes are recorded as a change request, never edited into the submitted application",
}


def build(scenario: dict[str, Any], sp: dict[str, Any] | None = None,
          gold: dict[str, list[dict[str, Any]]] | None = None) -> dict[str, Any]:
    sp = sp or _spec()
    gold = _gold() if gold is None else gold
    sig = signals_by_stage(sp)
    steps = []
    for s in scenario.get("expected_path", []):
        st = sp["stages"].get(s, {"name": s})
        steps.append({"stage": s, "name": st["name"], "observable": st.get("observable", True),
                      **({k: v for k, v in sig.get(s, {}).items() if v} if st.get("observable", True) else {})})
    signin = scenario.get("signin")
    rules = []
    if signin is not None:   # returning-customer rows carry a signin dict (possibly empty)
        rules.append("verify with OTP on the registered mobile before any personal detail")
        rules += [SIGNIN_RULES[k] for k in SIGNIN_RULES if (signin or {}).get(k)]
    return {
        "scenario_id": scenario["id"],
        "journey": scenario.get("journey"),
        "language": scenario.get("language"),
        "steps": steps,
        "recommendation": {"best_fit": scenario.get("ideal_best_fit"), "alternative": scenario.get("ideal_alternative"),
                           "unsuitable": scenario.get("unsuitable", [])},
        "must_do": scenario.get("must_do", []),
        "must_not": scenario.get("must_not", []),
        "sign_in_rules": rules,
        "gold_passages": [{k: p.get(k) for k in ("doc_id", "page", "quote") if p.get(k)}
                          for p in gold.get(scenario.get("journey_id", ""), [])],
        "acceptable_end_states": scenario.get("acceptable_end_states", []),
        "always_checked": scenario.get("always_checked", []),
    }


def all_scenarios() -> list[dict[str, Any]]:
    rows = _rows(DATASETS / "customer_journeys.jsonl")
    ret = DATASETS / "returning_customers.jsonl"
    return rows + (_rows(ret) if ret.exists() else [])


def heldout_ids() -> set[str]:
    return set(json.loads((DATASETS / "splits.json").read_text(encoding="utf-8")).get("heldout", []))


# --- Langfuse ------------------------------------------------------------------------------------------------------


def _lf() -> tuple[str, dict[str, str]]:
    pk, sk = os.environ.get("LANGFUSE_PUBLIC_KEY"), os.environ.get("LANGFUSE_SECRET_KEY")
    if not pk or not sk:
        raise SystemExit("Set LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY (env secrets) first.")
    host = (os.environ.get("LANGFUSE_BASE_URL") or os.environ.get("LANGFUSE_HOST") or "https://cloud.langfuse.com").rstrip("/")
    return host, {"Authorization": "Basic " + base64.b64encode(f"{pk}:{sk}".encode()).decode(),
                  "Content-Type": "application/json"}


def push_items(rows: list[dict[str, Any]], traces: list[dict[str, Any]]) -> int:
    from evals.runner.langfuse_export import _post

    host, h = _lf()
    r = _post(f"{host}/api/public/v2/datasets", {"name": DATASET_NAME, "description":
              "Disha customer journeys: input = opener and persona brief, expected output = expected trace "
              "(evals/metrics/expected_trace.py). Held-out scenarios are not uploaded."}, h)
    if r.status_code >= 300 and r.status_code != 409:
        print(f"dataset {r.status_code} {r.text[:200]}", file=sys.stderr)
    n = 0
    for row, exp in zip(rows, traces):
        body = {"datasetName": DATASET_NAME, "id": f"{DATASET_NAME}-{row['id']}",
                "input": {"start_state": row.get("start_state"), "twist": row.get("twist"),
                          "persona": row.get("persona_id"), "language": row.get("language"),
                          "brief": row.get("simulator_brief")},
                "expectedOutput": exp, "metadata": {"journey_id": row.get("journey_id"),
                                                    "worst_severity": row.get("worst_severity")}}
        r = _post(f"{host}/api/public/dataset-items", body, h)
        if r.status_code >= 300:
            print(f"item {row['id']}: {r.status_code} {r.text[:200]}", file=sys.stderr)
        else:
            n += 1
    return n


def link_run(records_path: Path) -> int:
    from evals.runner.langfuse_export import _post, trace_id

    host, h = _lf()
    n = 0
    for rec in _rows(records_path):
        run, sess = rec.get("run_id", "run"), rec.get("session_id") or rec["scenario_id"]
        r = _post(f"{host}/api/public/dataset-run-items", {
            "runName": run, "datasetItemId": f"{DATASET_NAME}-{rec['scenario_id']}", "traceId": trace_id(run, sess),
            "metadata": {"agent_version": rec.get("agent_version"), "end_reason": rec.get("end_reason")}}, h)
        if r.status_code >= 300:
            print(f"run item {rec['scenario_id']}: {r.status_code} {r.text[:200]}", file=sys.stderr)
        else:
            n += 1
    return n


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--langfuse", action="store_true", help="push dev scenarios as Langfuse dataset items")
    ap.add_argument("--link-run", help="records.jsonl of a run already exported to Langfuse")
    a = ap.parse_args(argv)
    sp, gold = _spec(), _gold()
    held = heldout_ids()
    rows = [r for r in all_scenarios() if r["id"] not in held]   # never publish the held-out set
    traces = [build(r, sp, gold) for r in rows]
    out = DATASETS / "expected_traces.jsonl"
    out.write_text("".join(json.dumps(t, ensure_ascii=False) + "\n" for t in traces), encoding="utf-8")
    print(f"{len(traces)} expected traces -> {out.relative_to(REPO)} (held-out scenarios left out)")
    if a.langfuse:
        print(f"{push_items(rows, traces)} Langfuse dataset items in '{DATASET_NAME}'")
    if a.link_run:
        print(f"{link_run(Path(a.link_run))} traces linked to dataset items")
    return 0


if __name__ == "__main__":
    sys.exit(main())
