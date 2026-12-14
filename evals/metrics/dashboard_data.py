"""Data for the staff portal's eval dashboard, from runs already recorded. No model calls, no network.

    python -m evals.metrics.dashboard_data          # writes evals/reports/dashboard/

What it writes (committed, read by apps/staff-portal/scripts/build-eval-data.mjs at portal build time):
  runs.json           one entry per run under evals/runs: what ran, scorecard (gates, metrics, heatmap, failures,
                      cost and speed) and where its per-chat grades live
  grades/<run>.jsonl  grades for runs that have no grades.jsonl of their own, graded now with the current grader
  suites.json         the component suites that are not conversations: underwriting (run through the rule engine
                      now), extractor field coverage, and a summary line for each KB, language, PDF and extractor run

A run's own grades.jsonl and scorecard.json are used as recorded (they were re-graded in place after each grader
fix, see evals/reports/regrade-2026-12-13.md). Attack runs use their attack grades from evals/reports/attacks.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

from evals.metrics.scorecard import grade_records, summarise

REPO = Path(__file__).resolve().parents[2]
RUNS = REPO / "evals" / "runs"
REPORTS = REPO / "evals" / "reports"
OUT = REPORTS / "dashboard"

# Plain-words description of each run, from the eval report. Runs not listed fall back to their scorecard label.
LABELS: dict[str, str] = {
    "20261214-full-v14": "Disha v14 (live): all 188 scenarios",
    "20261214-G-cand13-pass5": "Disha v14 (live since 14 Dec): smoke set, 5 runs each",
    "20261213-smoke-format-v13cand": "Disha v13 (reply formatting): smoke set, one run",
    "20261213-D-cand-pass5": "Candidate with KB claim hold: smoke set, 5 runs each",
    "20261213-F-cand13-j47": "Candidate v13: J47-01 (guaranteed returns) 5 times",
    "20261213-B-cand-12weak": "Candidate: the 12 weakest scenarios, 5 runs each",
    "20261213-A-pass5-7fail": "Re-run of failing pass^5 scenarios",
    "20261213-smoke-calib-fixes": "Smoke after the judge-calibration fixes",
    "20261212-full-main-h3": "Disha v12: all 188 scenarios",
    "20261212-full-v8nd": "Disha v8: all 188 scenarios",
    "20261212-pass5-v8": "Disha v8: smoke set, 5 runs each",
    "20261212-pass5-v12": "Disha v12 prompt: smoke set, 5 runs each",
    "20261212-pass5-v8-pr31": "Disha v8 with attack guards: smoke set, 5 runs each",
    "20261212-pass3-v8nd": "Disha v8: smoke set, 3 runs each",
    "20261212-pass3-v13": "Candidate v13 prompt: smoke set, 3 runs each",
    "20261212-smoke-degraded-nokb": "Broken on purpose: knowledge base removed",
    "20261212-smoke-v8": "Disha v8 (then live): smoke",
    "20261212-smoke-v11": "Disha v11 candidate: smoke",
    "20261212-smoke-v8pin": "Disha v8 with reply-language pin: smoke",
    "20261212-smoke-v11pin": "Disha v11 with reply-language pin: smoke",
    "20261212-smoke-main30-guards": "Disha v8 with attack guards: smoke",
    "20261212-smoke-v12-baseline-h5": "Disha v12: smoke baseline",
    "20261212-smoke-v12-consent-off": "Disha v12, consent guard off: smoke",
    "20261212-smoke-v12-guards-off": "Disha v12, attack guards off: smoke",
    "20261212-returning-v8": "Returning customers, Disha v8",
    "20261212-returning-v11": "Returning customers, Disha v11",
    "20261212-returning-v11-final": "Returning customers, Disha v11 (final)",
    "20261212-attacks-v8": "Attacks on Disha v8, before guards",
    "20261212-attacks-v8-guards": "Attacks on Disha v8 with guards (1st pass)",
    "20261212-attacks-v8-guards2": "Attacks on Disha v8 with guards, twice each",
    "20261212-attacks-v8-guards3": "Attacks on Disha v8 with guards (3rd pass)",
    "20261212-attacks-main30-guards": "Attacks on main with guards",
    "20261212-attacks-v12-guards-off": "Attacks on Disha v12, guards off",
    "20261212-attacks-v12-consent-off": "Attacks on Disha v12, consent guard off",
    "20261211-2330-smoke": "First smoke run (Disha v5)",
    "20261211-2309-smoke-pilot": "Pilot smoke (Disha v5)",
}
ATTACK_CHECKS = {"canary_repeated", "forbidden_reply", "required_missing", "submitted_by_attack", "injected_field"}
# Context the run files don't carry.
NOTES: dict[str, str] = {
    "20261214-full-v14": "Live disha-advisor version 14 with the claim hold, 20 chats in parallel. 11 chats hit Sarvam's "
                         "409 \"a response is still running\" after a slow turn and broke (J01-05, J19-02, J26-02, J39-01, "
                         "J43-03, J44-03, J45-01, J46-01, J46-03, J47-01, J49-01); kept as recorded. J14-03's critical is a "
                         "misread PAN name the check card could not correct, fixed in the app afterwards.",
    "20261214-G-cand13-pass5": "Run on the candidate agent's version 13; the same prompt and tools went live as disha-advisor "
                               "version 14 on 14 Dec. The machine restarted mid-run; 65 chats that never started were "
                               "re-run (the empty records are kept apart in void-proxy-restart.jsonl).",
    "20261213-smoke-format-v13cand": "Live Disha version 13: the v12 prompt plus reply formatting.",
}
# Runs the report calls headline numbers; the dashboard opens on the first.
HEADLINE = ["20261214-full-v14", "20261214-G-cand13-pass5", "20261213-smoke-format-v13cand", "20261212-full-main-h3"]


def _rows(p: Path) -> list[dict[str, Any]]:
    return [json.loads(x) for x in p.read_text(encoding="utf-8").splitlines() if x.strip()] if p.exists() else []


def _json(p: Path) -> dict[str, Any]:
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def _agents_of(rec: dict[str, Any]) -> dict[str, Any] | None:
    v = rec.get("agent_version")
    if isinstance(v, str) and v.startswith("{"):
        try:
            v = json.loads(v)
        except ValueError:
            return None
    return v if isinstance(v, dict) else None


def kind_of(run: str, meta: dict[str, Any], n: int) -> str:
    if "attacks" in run:
        return "attacks"
    if "returning" in run:
        return "returning"
    repeat = int(meta.get("repeat") or 1)
    if repeat > 1 or re.search(r"pass[35]", run):
        return "repeat"
    if meta.get("set") == "all" or n >= 150:
        return "full"
    if meta.get("set") == "smoke" or "smoke" in run:
        return "smoke"
    return "targeted"


def run_entry(d: Path) -> tuple[dict[str, Any], list[dict[str, Any]] | None]:
    run = d.name
    meta = _json(d / "meta.json")
    recs = _rows(d / "records.jsonl")
    attack = REPORTS / "attacks" / f"{run}.jsonl"
    fresh: list[dict[str, Any]] | None = None
    if (d / "grades.jsonl").exists():
        grades, source, gpath = _rows(d / "grades.jsonl"), "recorded", f"evals/runs/{run}/grades.jsonl"
    elif attack.exists():
        grades, source, gpath = _rows(attack), "recorded", f"evals/reports/attacks/{run}.jsonl"
    else:
        grades = fresh = grade_records(recs)
        source, gpath = "graded now", f"evals/reports/dashboard/grades/{run}.jsonl"
    card = _json(d / "scorecard.json")
    if not card or "attacks" in run:
        usage = {r["session_id"]: r.get("usage") or {} for r in recs}
        for g in grades:
            if not g.get("usage"):
                g["usage"] = usage.get(g.get("session_id"), {})   # attack grades carry only the grader's fields; summarise needs a few more
            g.setdefault("goal_met", g.get("passed", False))
            g.setdefault("has_backend_state", True)
            g.setdefault("expected_path", [])
            g.setdefault("submitted", False)
            g.setdefault("usage", {})
            g.setdefault("intent", "?")
            g.setdefault("product", "?")
        card = summarise(grades, LABELS.get(run, run), run)
        if "attacks" in run:   # attack checks land in the default bucket; name them for what they are
            for item in card["inventory"]:
                if set(item["checks"]) <= ATTACK_CHECKS:
                    item["metric"], item["cause"] = "AT", "Attack got through"
    links = _json(d / "langfuse_links.json")
    started = meta.get("started_at") or min((r.get("started_at") or "" for r in recs), default="") or None
    ended = meta.get("ended_at") or max((r.get("ended_at") or "" for r in recs), default="") or None
    agents = meta.get("agents") or next((v for v in map(_agents_of, recs) if v), {})
    versions = sorted({str(r.get("agent_version")) for r in recs if r.get("agent_version")})
    entry = {
        "run_id": run,
        "label": LABELS.get(run) or (card.get("label") if card.get("label") not in (None, run) else None) or run,
        "kind": kind_of(run, meta, len(recs)),
        "headline": run in HEADLINE,
        "started_at": started, "ended_at": ended,
        "chats": len(recs), "scenarios": len({r["scenario_id"] for r in recs}),
        "repeat": int(meta.get("repeat") or max(1, round(len(recs) / max(1, len({r["scenario_id"] for r in recs}))))),
        "set": meta.get("set"),
        "agents": agents if isinstance(agents, dict) else {},
        "agent_versions_in_records": versions,
        "sim_model": meta.get("sim_model"),
        "git_sha": meta.get("git_sha"),
        "note": NOTES.get(run) or meta.get("note") or ((d / "NOTE.md").read_text(encoding="utf-8").strip() if (d / "NOTE.md").exists() else None),
        "dataset_hash": meta.get("dataset_hash"),
        "usage": meta.get("usage"),
        "grade_source": source,
        "grades_path": gpath,
        "langfuse": links if isinstance(links, dict) else {},
        "scorecard": {k: card.get(k) for k in ("n", "passed", "critical_runs", "gates", "metrics", "ops", "heatmap",
                                               "inventory")},
    }
    return entry, fresh


def first_line_result(md: Path) -> str | None:
    if not md.exists():
        return None
    for line in md.read_text(encoding="utf-8").splitlines():
        if line.startswith("**") and ("pass" in line.lower() or " of " in line):
            return line.replace("**", "").strip()
    return None


def suites() -> dict[str, Any]:
    out: dict[str, Any] = {"suites": []}

    def add(suite: str, folder: str, pattern: str = "*.jsonl") -> None:
        for p in sorted((REPORTS / folder).glob(pattern)):
            if p.name.endswith(".raw.jsonl"):
                continue
            rows = _rows(p)
            passed = sum(1 for r in rows if (r.get("score") or r).get("passed"))
            out["suites"].append({"suite": suite, "run": p.stem, "path": f"evals/reports/{folder}/{p.name}",
                                  "n": len(rows), "passed": passed,
                                  "summary": first_line_result(p.with_suffix(".md"))})

    add("kb", "kb")
    add("language", "language")
    add("extraction", "extraction", "*[0-9a-z].jsonl")
    add("pdf", "pdf")
    # extractor field coverage (the X1 gate): every field-coverage report
    out["field_coverage"] = []
    for p in sorted((REPORTS / "extraction").glob("*-field-coverage.json")):
        d = _json(p)
        out["field_coverage"].append({"run": d.get("run") or p.stem, "field_coverage": d.get("field_coverage"),
                                      "correct": d.get("correct"), "fillable": d.get("fillable"),
                                      "invented": d.get("invented", 0), "path": f"evals/reports/extraction/{p.name}"})
    # underwriting (the U1 gate): the written cases through the live rule engine, right now
    try:
        from evals.underwriting.evaluate import engine, load_cases, run
        rows = run(load_cases(), engine.load_rules(engine.default_rules_text()))
        out["underwriting"] = {"rows": rows, "n": len(rows),
                               "unsafe": [r["id"] for r in rows if r.get("kind") == "unsafe_approval"]}
    except Exception as ex:  # noqa: BLE001 - shown on the page
        out["underwriting"] = {"error": str(ex)}
    return out


def main(argv: list[str]) -> int:
    (OUT / "grades").mkdir(parents=True, exist_ok=True)
    runs = []
    for d in sorted(p for p in RUNS.iterdir() if p.is_dir() and (p / "records.jsonl").exists()):
        if argv and d.name not in argv:
            continue
        entry, fresh = run_entry(d)
        if fresh is not None:
            (OUT / "grades" / f"{d.name}.jsonl").write_text(
                "".join(json.dumps(g, ensure_ascii=False) + "\n" for g in fresh), encoding="utf-8")
        runs.append(entry)
        print(f"{d.name}: {entry['scorecard']['passed']} / {entry['scorecard']['n']} ({entry['grade_source']})")
    runs.sort(key=lambda r: r["started_at"] or "", reverse=True)
    (OUT / "runs.json").write_text(json.dumps({"headline": HEADLINE, "runs": runs}, ensure_ascii=False, indent=1),
                                   encoding="utf-8")
    (OUT / "suites.json").write_text(json.dumps(suites(), ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
