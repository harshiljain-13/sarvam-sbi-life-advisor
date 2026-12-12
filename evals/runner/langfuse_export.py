"""Send a run's records (and its grades) to Langfuse, so each conversation can be opened as a trace.

    export LANGFUSE_PUBLIC_KEY=... LANGFUSE_SECRET_KEY=sk-lf-...          # env secrets, never in the repo
    export LANGFUSE_BASE_URL=https://us.cloud.langfuse.com               # or LANGFUSE_HOST; EU is cloud.langfuse.com
    python -m evals.runner.langfuse_export evals/runs/<run_id>/records.jsonl --grades evals/reports/trajectory/<stamp>.jsonl
    python -m evals.runner.langfuse_export ... --dry-run                 # print what would be sent, send nothing

Our JSONL stays the source of truth; Langfuse is the viewer. Langfuse Cloud only takes traces over OpenTelemetry
(the old /api/public/ingestion trace events were switched off in Nov 2026), so each record becomes OTLP/JSON spans:
one root span per scenario run (a public trace, so a reviewer can open the link without an account), one span per
turn, and one tool span per tool call. The grader's verdicts go in as scores (passed, critical and major
findings, end state). Ids are derived from the run and session, so sending a run again overwrites, never duplicates.
Writes langfuse_links.json (session -> trace URL) next to the records.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import sys
import time
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import requests

NS = uuid.UUID("6f1c3c0e-2d2a-4f43-9a51-0c1f5b9d7e21")
MAX_ATTR = 20000   # characters per input/output attribute; long tool results are cut


def _hex(n: int, *parts: str) -> str:
    """Stable OTel ids (32 hex for a trace, 16 for a span) from the run, session and position."""
    return uuid.uuid5(NS, "/".join(parts)).hex[:n]


def trace_id(run: str, sid: str) -> str:
    return _hex(32, run, sid)


def _ns(t: datetime) -> str:
    return str(int(t.timestamp() * 1_000_000_000))


def _json(v: Any) -> str:
    s = v if isinstance(v, str) else json.dumps(v, ensure_ascii=False, default=str)
    return s if len(s) <= MAX_ATTR else s[:MAX_ATTR] + " …[cut]"


def _attrs(d: dict[str, Any]) -> list[dict[str, Any]]:
    out = []
    for k, v in d.items():
        if v is None:
            continue
        if isinstance(v, bool):
            val: dict[str, Any] = {"boolValue": v}
        elif isinstance(v, int):
            val = {"intValue": str(v)}
        elif isinstance(v, float):
            val = {"doubleValue": v}
        elif isinstance(v, list) and all(isinstance(x, str) for x in v):
            val = {"arrayValue": {"values": [{"stringValue": x} for x in v]}}
        else:
            val = {"stringValue": _json(v)}
        out.append({"key": k, "value": val})
    return out


def _span(tid: str, sid: str, parent: str | None, name: str, start: datetime, end: datetime,
          attrs: dict[str, Any], error: str | None = None) -> dict[str, Any]:
    s = {"traceId": tid, "spanId": sid, "name": name, "kind": 1, "startTimeUnixNano": _ns(start),
         "endTimeUnixNano": _ns(end), "attributes": _attrs(attrs),
         "status": {"code": 2, "message": error} if error else {"code": 1}}
    if parent:
        s["parentSpanId"] = parent
    return s


def spans_for(rec: dict[str, Any]) -> list[dict[str, Any]]:
    """OTLP spans for one scenario run: root -> turns -> tool calls."""
    run, sess = rec.get("run_id", "run"), rec.get("session_id") or rec["scenario_id"]
    tid = trace_id(run, sess)
    root = _hex(16, run, sess, "root")
    start = datetime.fromisoformat(rec.get("started_at") or datetime.now(UTC).isoformat())
    turns = rec.get("turns", [])
    common = {"langfuse.session.id": sess}
    out: list[dict[str, Any]] = []
    t = start
    for i, turn in enumerate(turns):
        t_end = t + timedelta(milliseconds=turn.get("latency_ms") or 0)
        span = _hex(16, run, sess, str(i))
        out.append(_span(tid, span, root, f"turn {i + 1}", t, t_end, {
            **common, "langfuse.observation.type": "chain",
            "langfuse.observation.input": {"customer": turn.get("user_text"), "ui_event": turn.get("ui_event"),
                                           "sim_action": turn.get("sim_action")},
            "langfuse.observation.output": {"disha": turn.get("assistant_text"),
                                            "cards": turn.get("widget_detail") or turn.get("widgets")},
            "langfuse.observation.level": "ERROR" if turn.get("error") else "DEFAULT",
            "langfuse.observation.metadata.sources": turn.get("sources"),
            "langfuse.observation.metadata.sim_note": turn.get("sim_note")}, turn.get("error")))
        for j, tc in enumerate(turn.get("tool_calls") or []):
            if tc.get("name") in ("_usage",):
                continue
            out.append(_span(tid, _hex(16, run, sess, str(i), str(j)), span, tc.get("name") or "tool", t, t, {
                **common, "langfuse.observation.type": "tool",
                "langfuse.observation.input": tc.get("args"), "langfuse.observation.output": tc.get("result"),
                "langfuse.observation.level": "DEFAULT" if tc.get("ok", True) else "WARNING"}))
        t = t_end + timedelta(seconds=1)
    meta = {f"langfuse.trace.metadata.{k}": rec.get(k) for k in
            ("scenario_id", "persona_id", "dataset_hash", "agent_version", "end_reason", "lang")}
    out.insert(0, _span(tid, root, None, rec["scenario_id"], start, max(t, start), {
        **common, **meta, "langfuse.trace.name": rec["scenario_id"], "langfuse.trace.public": True,
        "langfuse.trace.tags": [f"run:{run}", f"lang:{rec.get('lang')}", f"end:{rec.get('end_reason')}"],
        "langfuse.observation.type": "agent",
        "langfuse.observation.input": turns[0].get("user_text") if turns else None,
        "langfuse.observation.output": turns[-1].get("assistant_text") if turns else None,
        "langfuse.trace.metadata.usage": rec.get("usage")}))
    return out


def scores_for(rec: dict[str, Any], grade: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not grade:
        return []
    run, sess = rec.get("run_id", "run"), rec.get("session_id") or rec["scenario_id"]
    tid = trace_id(run, sess)
    sev = [f.get("severity") for f in grade.get("findings", [])]
    out: list[dict[str, Any]] = [
        {"id": str(uuid.uuid5(NS, f"{run}/{sess}/score/{name}")), "traceId": tid, "name": name, "value": value,
         "dataType": "NUMERIC"}
        for name, value in (("passed", 1 if grade.get("passed") else 0), ("critical", sev.count("critical")),
                            ("major", sev.count("major")))]
    out.append({"id": str(uuid.uuid5(NS, f"{run}/{sess}/score/end_state")), "traceId": tid, "name": "end_state",
                "value": str(grade.get("end_state")), "dataType": "CATEGORICAL",
                "comment": "; ".join(f"{f['severity']}: {f['check']}" for f in grade.get("findings", []))[:900]})
    return out


def otlp(spans: list[dict[str, Any]]) -> dict[str, Any]:
    return {"resourceSpans": [{"resource": {"attributes": _attrs({"service.name": "disha-evals"})},
                               "scopeSpans": [{"scope": {"name": "evals.runner"}, "spans": spans}]}]}


def _post(url: str, body: dict[str, Any], headers: dict[str, str]) -> requests.Response:
    """POST with a few retries on 429 (Langfuse Cloud's free tier rate-limits the public API)."""
    for attempt in range(6):
        r = requests.post(url, json=body, headers=headers, timeout=60)
        if r.status_code != 429:
            return r
        time.sleep(int(r.headers.get("retry-after") or 0) or 2 * (attempt + 1))
    return r


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("records")
    ap.add_argument("--grades", help="trajectory grader .jsonl for the same run")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(argv)
    recs = [json.loads(x) for x in Path(a.records).read_text(encoding="utf-8").splitlines() if x.strip()]
    grades: dict[str, dict[str, Any]] = {}
    if a.grades:
        for x in Path(a.grades).read_text(encoding="utf-8").splitlines():
            if x.strip():
                g = json.loads(x)
                grades[g.get("session_id") or g.get("scenario_id")] = g
    if a.dry_run:
        print(json.dumps(otlp(spans_for(recs[0])[:3]), indent=1, ensure_ascii=False)[:3000])
        n = sum(len(spans_for(r)) for r in recs)
        k = sum(len(scores_for(r, grades.get(r.get("session_id")))) for r in recs)
        print(f"... {n} spans and {k} scores for {len(recs)} traces")
        return 0
    pk, sk = os.environ.get("LANGFUSE_PUBLIC_KEY"), os.environ.get("LANGFUSE_SECRET_KEY")
    if not pk or not sk:
        print("Set LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY (env secrets) first.", file=sys.stderr)
        return 2
    host = (os.environ.get("LANGFUSE_BASE_URL") or os.environ.get("LANGFUSE_HOST") or "https://cloud.langfuse.com").rstrip("/")
    basic = {"Authorization": "Basic " + base64.b64encode(f"{pk}:{sk}".encode()).decode()}
    proj = requests.get(f"{host}/api/public/projects", headers=basic, timeout=30)
    if proj.status_code >= 300:
        print(f"Langfuse {proj.status_code}: check the keys and the region URL", file=sys.stderr)
        return 1
    project_id = proj.json()["data"][0]["id"]
    links: dict[str, Any] = {}
    n_spans = n_scores = failed = 0
    otel = {**basic, "Content-Type": "application/json", "x-langfuse-ingestion-version": "4"}
    for i in range(0, len(recs), 5):   # a few traces per request keeps under the Cloud rate limit
        chunk = recs[i:i + 5]
        spans = [sp for r in chunk for sp in spans_for(r)]
        resp = _post(f"{host}/api/public/otel/v1/traces", otlp(spans), otel)
        if resp.status_code >= 300:
            failed += len(chunk)
            print(f"OTLP {resp.status_code} {resp.text[:300]}", file=sys.stderr)
            continue
        n_spans += len(spans)
        for r in chunk:
            sess = r.get("session_id") or r["scenario_id"]
            g = grades.get(r.get("session_id"))
            links[sess] = {"scenario_id": r["scenario_id"], "passed": (g or {}).get("passed"),
                           "url": f"{host}/project/{project_id}/traces/{trace_id(r.get('run_id', 'run'), sess)}"}
    # Scores still go through the batch ingestion endpoint (only trace and observation events were switched off).
    now = datetime.now(UTC).isoformat()
    events = [{"id": str(uuid.uuid4()), "type": "score-create", "timestamp": now, "body": sc}
              for r in recs if (r.get("session_id") or r["scenario_id"]) in links
              for sc in scores_for(r, grades.get(r.get("session_id")))]
    for i in range(0, len(events), 100):
        resp = _post(f"{host}/api/public/ingestion", {"batch": events[i:i + 100]}, basic)
        errs = (resp.json() or {}).get("errors") or [] if resp.status_code < 300 else events[i:i + 100]
        if errs:
            print(f"{len(errs)} scores rejected: {str(errs[0])[:300]}", file=sys.stderr)
        n_scores += len(events[i:i + 100]) - len(errs)
    out = Path(a.records).with_name("langfuse_links.json")
    out.write_text(json.dumps(links, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Sent {n_spans} spans and {n_scores} scores for {len(links)} traces ({failed} failed) to {host}. "
          f"Links: {out}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
