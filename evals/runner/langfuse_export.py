"""Send a run's records (and its grades) to Langfuse, so each conversation can be opened as a trace.

    export LANGFUSE_PUBLIC_KEY=pk-lf-... LANGFUSE_SECRET_KEY=sk-lf-...   # env secrets, never in the repo
    export LANGFUSE_HOST=https://cloud.langfuse.com                      # or the US / self-hosted URL
    python -m evals.runner.langfuse_export evals/runs/<run_id>/records.jsonl --grades evals/reports/trajectory/<stamp>.jsonl
    python -m evals.runner.langfuse_export ... --dry-run                 # print the batch, send nothing

Our JSONL stays the source of truth; Langfuse is the viewer. One trace per scenario run (public, so a reviewer can
open the link without an account), one span per turn with the tool calls as child events, and the grader's
verdicts as scores (passed, critical and major findings, end state).
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import sys
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import requests

NS = uuid.UUID("6f1c3c0e-2d2a-4f43-9a51-0c1f5b9d7e21")


def _id(*parts: str) -> str:
    """Stable ids, so sending the same run twice updates the traces instead of duplicating them."""
    return str(uuid.uuid5(NS, "/".join(parts)))


def _ev(kind: str, body: dict[str, Any], ts: str) -> dict[str, Any]:
    return {"id": str(uuid.uuid4()), "type": kind, "timestamp": ts, "body": body}


def batch_for(rec: dict[str, Any], grade: dict[str, Any] | None) -> list[dict[str, Any]]:
    run, sid = rec.get("run_id", "run"), rec.get("session_id") or rec["scenario_id"]
    tid = _id(run, sid)
    start = datetime.fromisoformat(rec.get("started_at") or datetime.now(UTC).isoformat())
    now = start.isoformat()
    turns = rec.get("turns", [])
    out = [_ev("trace-create", {
        "id": tid, "name": f"{rec['scenario_id']}", "sessionId": sid, "public": True,
        "input": turns[0]["user_text"] if turns else None,
        "output": turns[-1]["assistant_text"] if turns else None,
        "tags": [f"run:{run}", f"lang:{rec.get('lang')}", f"end:{rec.get('end_reason')}"],
        "metadata": {"scenario_id": rec["scenario_id"], "persona_id": rec.get("persona_id"),
                     "dataset_hash": rec.get("dataset_hash"), "agent_version": rec.get("agent_version"),
                     "end_reason": rec.get("end_reason"), "usage": rec.get("usage")}}, now)]
    t = start
    for i, turn in enumerate(turns):
        t_end = t + timedelta(milliseconds=turn.get("latency_ms") or 0)
        span = _id(run, sid, str(i))
        out.append(_ev("span-create", {
            "id": span, "traceId": tid, "name": f"turn {i + 1}", "startTime": t.isoformat(), "endTime": t_end.isoformat(),
            "input": {"customer": turn.get("user_text"), "ui_event": turn.get("ui_event"), "sim_action": turn.get("sim_action")},
            "output": {"disha": turn.get("assistant_text"), "cards": turn.get("widget_detail") or turn.get("widgets")},
            "level": "ERROR" if turn.get("error") else "DEFAULT", "statusMessage": turn.get("error"),
            "metadata": {"sources": turn.get("sources"), "sim_note": turn.get("sim_note")}}, t.isoformat()))
        for j, tc in enumerate(turn.get("tool_calls") or []):
            if tc.get("name") in ("_usage",):
                continue
            out.append(_ev("event-create", {
                "id": _id(run, sid, str(i), str(j)), "traceId": tid, "parentObservationId": span, "name": tc.get("name"),
                "startTime": t.isoformat(), "input": tc.get("args"), "output": tc.get("result"),
                "level": "DEFAULT" if tc.get("ok", True) else "WARNING"}, t.isoformat()))
        t = t_end + timedelta(seconds=1)
    if grade:
        sev = [f.get("severity") for f in grade.get("findings", [])]
        for name, value in (("passed", 1 if grade.get("passed") else 0), ("critical", sev.count("critical")),
                            ("major", sev.count("major"))):
            out.append(_ev("score-create", {"id": _id(run, sid, "score", name), "traceId": tid, "name": name,
                                            "value": value, "dataType": "NUMERIC"}, now))
        out.append(_ev("score-create", {"id": _id(run, sid, "score", "end_state"), "traceId": tid, "name": "end_state",
                                        "value": str(grade.get("end_state")), "dataType": "CATEGORICAL",
                                        "comment": "; ".join(f"{f['severity']}: {f['check']}" for f in grade.get("findings", []))[:900]}, now))
    return out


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
    events = [e for r in recs for e in batch_for(r, grades.get(r.get("session_id")))]
    if a.dry_run:
        print(json.dumps(events[:6], indent=1, ensure_ascii=False))
        print(f"... {len(events)} events for {len(recs)} traces")
        return 0
    pk, sk = os.environ.get("LANGFUSE_PUBLIC_KEY"), os.environ.get("LANGFUSE_SECRET_KEY")
    if not pk or not sk:
        print("Set LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY (env secrets) first.", file=sys.stderr)
        return 2
    host = os.environ.get("LANGFUSE_HOST", "https://cloud.langfuse.com").rstrip("/")
    auth = "Basic " + base64.b64encode(f"{pk}:{sk}".encode()).decode()
    sent = 0
    for i in range(0, len(events), 200):
        r = requests.post(f"{host}/api/public/ingestion", json={"batch": events[i:i + 200]},
                          headers={"Authorization": auth}, timeout=60)
        if r.status_code >= 300:
            print(f"Langfuse {r.status_code}: {r.text[:300]}", file=sys.stderr)
            return 1
        errs = (r.json() or {}).get("errors") or []
        if errs:
            print(f"{len(errs)} events rejected, first: {errs[0]}", file=sys.stderr)
        sent += len(events[i:i + 200]) - len(errs)
    print(f"Sent {sent} events for {len(recs)} traces to {host}. Trace links: {host}/trace/<id> (public).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
