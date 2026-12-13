"""Grade recorded runs again with the current scenarios, gold and grader, next to what each run recorded.

    python -m evals.metrics.regrade                       # the runs in evals/reports/regrade-2026-12-13.md
    python -m evals.metrics.regrade 20261212-full-main-h3 # any runs under evals/runs

No model calls. Writes nothing into the run folders: a run's grades.jsonl and scorecard.json stay as recorded.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from evals.metrics.scorecard import _rows, grade_records, summarise

RUNS = Path(__file__).resolve().parents[2] / "evals" / "runs"
DEFAULT = ["20261212-full-main-h3", "20261212-pass5-v8", "20261213-smoke-calib-fixes", "20261212-smoke-v12-baseline-h5"]


def gates(card: dict[str, Any]) -> dict[str, str]:
    g = {x["id"]: x for x in card["gates"]}

    def fmt(x: dict[str, Any]) -> str:
        return f"{x['num']} / {x['den']}" if x.get("den") else "-"
    return {"pass": f"{card['passed']} / {card['n']}", "critical": str(len(card.get("critical_runs") or [])),
            "G1": fmt(g["G1"]), "B3": fmt(g["B3"]), "C1": fmt(g["C1"])}


def main(argv: list[str]) -> int:
    print("| Run | | Pass | Critical | G1 | B3 | C1 |\n|---|---|---|---|---|---|---|")
    for run in argv or DEFAULT:
        d = RUNS / run
        old = json.loads((d / "scorecard.json").read_text(encoding="utf-8"))
        new = summarise(grade_records(_rows(d / "records.jsonl")), run, run)
        for label, card in (("as recorded", old), ("now", new)):
            g = gates(card)
            print(f"| {run} | {label} | {g['pass']} | {g['critical']} | {g['G1']} | {g['B3']} | {g['C1']} |")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
