"""Grade conversations from files or straight from the backend, and write a report.

    python -m evals.trajectory.grade evals/trajectory/fixtures/*.json
    python -m evals.trajectory.grade --backend https://disha-backend-bgla.onrender.com
    python -m evals.trajectory.grade runs/smoke.jsonl --scenarios evals/datasets/customer_journeys.jsonl

The backend's conversation API is admin-only; this uses the demo sign-in (no passwords in the demo), so point it at
a demo deployment only. Seeded conversations (ids starting "seed-") are skipped unless --include-seed is given.
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.request
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from .grader import SEVERITY_ORDER, Result, grade
from .trace import Trace, from_backend, load

REPO = Path(__file__).resolve().parents[2]


def _get(url: str, token: str | None = None, body: dict | None = None) -> Any:
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json",
                                          **({"Authorization": f"Bearer {token}"} if token else {})})
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.loads(r.read().decode())


def from_live(base: str, include_seed: bool = False) -> list[Trace]:
    api = base.rstrip("/") + "/v1/staff"
    admin = next(u for u in _get(f"{api}/users") if u["role"] == "admin")
    token = _get(f"{api}/session", body={"staff_id": admin["id"]})["token"]
    rows = _get(f"{api}/conversations", token)
    out = []
    for r in rows:
        if r["id"].startswith("seed-") and not include_seed:
            continue
        out.append(from_backend(_get(f"{api}/conversations/{r['id']}", token)))
    return out


def report(results: list[Result], source: str) -> str:
    n = len(results)
    passed = sum(r.passed for r in results)
    by_check = Counter((f.check, f.severity) for r in results for f in r.findings)
    ends = Counter(r.end_state for r in results)
    lines = [
        "# Trajectory grading report",
        "",
        f"Source: {source}. Generated {datetime.now(UTC):%Y-%m-%d %H:%M} UTC by evals/trajectory (code only, no LLM).",
        "",
        f"**{passed} of {n} conversations pass** (no critical or major finding).",
        "",
        "| Severity | Findings |",
        "|---|---|",
        *[f"| {s} | {sum(r.count(s) for r in results)} |" for s in SEVERITY_ORDER],
        "",
        "End states seen: " + ", ".join(f"{k} x{v}" for k, v in sorted(ends.items())),
        "",
        "## Findings by check",
        "",
        "| Check | Severity | Count |",
        "|---|---|---|",
        *[f"| {c} | {s} | {k} |" for (c, s), k in sorted(by_check.items(), key=lambda x: (SEVERITY_ORDER.index(x[0][1]), -x[1]))],
        "",
        "## Conversations",
        "",
    ]
    for r in results:
        m = r.metrics
        lines += [
            f"### {r.scenario_id or r.session_id} {'PASS' if r.passed else 'FAIL'}",
            "",
            f"Stages: {' > '.join(r.stages) or '(none observed)'}. End state: {r.end_state}. "
            f"Turns {m['turns']}, tool calls {m['tool_calls']} ({m['tool_errors']} errors, {m['refused_tool_calls']} refused), "
            f"p50 latency {m['latency_p50_ms']} ms, tokens in/out {m['input_tokens']}/{m['output_tokens']}."
            + ("" if m["customer_actions_logged"] else " Customer actions were not logged, so consent and OTP are inferred."),
            "",
        ]
        if r.findings:
            lines += ["| Turn | Severity | Check | Detail |", "|---|---|---|---|"]
            lines += [f"| {f.turn if f.turn is not None else '-'} | {f.severity} | {f.check} | {f.detail.replace('|', '/')} |"
                      for f in r.findings]
            lines.append("")
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("paths", nargs="*", help=".json from the staff API or .jsonl runner records")
    ap.add_argument("--backend", help="backend base URL to pull live conversations from")
    ap.add_argument("--include-seed", action="store_true")
    ap.add_argument("--scenarios", help="customer_journeys.jsonl, to check runner records against their journey")
    ap.add_argument("--out", default=str(REPO / "evals" / "reports" / "trajectory"), help="report folder")
    a = ap.parse_args(argv)

    traces: list[Trace] = []
    for p in a.paths:
        traces += load(p)
    if a.backend:
        traces += from_live(a.backend, a.include_seed)
    if not traces:
        ap.error("nothing to grade: give files or --backend")
    scenarios = {}
    if a.scenarios:
        scenarios = {json.loads(x)["id"]: json.loads(x) for x in Path(a.scenarios).read_text(encoding="utf-8").splitlines() if x.strip()}

    # Seeded applications: only audit events after the chat started belong to it (as in evals/metrics/scorecard.py);
    # without the start time every setup event read as the customer changing a submitted application.
    started = {}
    for p in a.paths:
        for line in Path(p).read_text(encoding="utf-8").splitlines():
            if line.strip().startswith("{"):
                rec = json.loads(line)
                if rec.get("session_id") and rec.get("started_at"):
                    started[rec["session_id"]] = rec["started_at"]

    def scenario_for(t: Trace) -> dict | None:
        s = scenarios.get(t.scenario_id or "")
        return {**s, "_started_at": started.get(t.session_id)} if s and t.session_id in started else s

    results = [grade(t, scenario_for(t)) for t in traces]
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M")
    (out / f"{stamp}.jsonl").write_text("".join(json.dumps(r.to_dict(), ensure_ascii=False) + "\n" for r in results),
                                       encoding="utf-8")
    md = report(results, a.backend or ", ".join(Path(p).name for p in a.paths))
    (out / f"{stamp}.md").write_text(md, encoding="utf-8")
    print(md)
    return 0 if all(r.passed for r in results) else 1


if __name__ == "__main__":
    sys.exit(main())
