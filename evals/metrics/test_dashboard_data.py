"""The committed dashboard data covers every recorded run and matches the run's own scorecard."""
import json
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
DASH = REPO / "evals" / "reports" / "dashboard"


def _runs() -> dict:
    return {r["run_id"]: r for r in json.loads((DASH / "runs.json").read_text(encoding="utf-8"))["runs"]}


def test_every_run_is_on_the_dashboard():
    on_disk = {p.name for p in (REPO / "evals" / "runs").iterdir() if (p / "records.jsonl").exists()}
    assert on_disk == set(_runs()), "re-run: python -m evals.metrics.dashboard_data"


def test_recorded_scorecards_are_used_as_recorded():
    for run_id, r in _runs().items():
        card = REPO / "evals" / "runs" / run_id / "scorecard.json"
        if card.exists() and "attacks" not in run_id:
            sc = json.loads(card.read_text(encoding="utf-8"))
            assert (r["scorecard"]["passed"], r["scorecard"]["n"]) == (sc["passed"], sc["n"]), run_id


def test_grades_exist_for_every_run():
    for r in _runs().values():
        assert (REPO / r["grades_path"]).exists(), r["grades_path"]


def test_headline_runs_exist():
    data = json.loads((DASH / "runs.json").read_text(encoding="utf-8"))
    assert set(data["headline"]) <= set(_runs())
