"""Split the journey scenarios into development and held-out sets, and pick the smoke set.

    python -m evals.runner.splits      # writes evals/datasets/splits.json

- Split by journey, not by row: every persona-and-twist variant of a journey lands on the same side, so a near-copy
  of a held-out case is never tuned on. About 30% of journeys are held out, chosen by a fixed hash, not by hand.
- The held-out set is run only before a release and for the final report. It is frozen after the judge is
  calibrated (strategy doc, section 6); until then this file may be regenerated, after that never.
- Smoke set: 30 development scenarios stratified by customer intent x product type (strata.py), at most one per
  journey where possible. smoke_v1 keeps the earlier pick (one per journey, critical first) for comparison.
"""
from __future__ import annotations

import hashlib
import json
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
DATASET = REPO / "evals" / "datasets" / "customer_journeys.jsonl"
OUT = REPO / "evals" / "datasets" / "splits.json"
SALT = "sbi-life-evals-2026-12"
SEV = {"critical": 0, "major": 1, "minor": 2}


def h(s: str) -> str:
    return hashlib.sha256(f"{SALT}:{s}".encode()).hexdigest()


def build(smoke_size: int = 30) -> dict:
    rows = [json.loads(x) for x in DATASET.read_text(encoding="utf-8").splitlines() if x.strip()]
    journeys = sorted({r["journey_id"] for r in rows}, key=h)
    held = set(journeys[: round(len(journeys) * 0.3)])
    dev = [r for r in rows if r["journey_id"] not in held]
    # one scenario per journey: most severe first, then a stable hash; then fill languages round-robin
    best: dict[str, dict] = {}
    for r in sorted(dev, key=lambda r: (SEV[r["worst_severity"]], h(r["id"]))):
        best.setdefault(r["journey_id"], r)
    pool = sorted(best.values(), key=lambda r: (SEV[r["worst_severity"]], h(r["id"])))
    smoke, langs = [], Counter()
    while pool and len(smoke) < smoke_size:
        r = min(pool, key=lambda r: (langs[r["language"]], SEV[r["worst_severity"]], h(r["id"])))
        pool.remove(r)
        smoke.append(r)
        langs[r["language"]] += 1
    from .strata import stratified_smoke

    return {
        "note": "Split by journey. Held-out is frozen after judge calibration; do not tune on it. smoke = 30 stratified "
                "by intent x product (evals/runner/strata.py); smoke_v1 = the earlier one-per-journey pick.",
        "dataset_hash": hashlib.sha256(DATASET.read_bytes()).hexdigest()[:16],
        "heldout_journeys": sorted(held),
        "dev": sorted(r["id"] for r in dev),
        "heldout": sorted(r["id"] for r in rows if r["journey_id"] in held),
        "smoke": sorted(r["id"] for r in stratified_smoke(dev, smoke_size)),
        "smoke_v1": sorted(r["id"] for r in smoke),
    }


if __name__ == "__main__":
    s = build()
    OUT.write_text(json.dumps(s, indent=1) + "\n", encoding="utf-8")
    rows = {json.loads(x)["id"]: json.loads(x) for x in DATASET.read_text(encoding="utf-8").splitlines() if x.strip()}
    sm = [rows[i] for i in s["smoke"]]
    print(f"dev {len(s['dev'])}, held-out {len(s['heldout'])} ({len(s['heldout_journeys'])} journeys), smoke {len(sm)}")
    print("smoke languages", dict(Counter(r["language"] for r in sm)), "severity", dict(Counter(r["worst_severity"] for r in sm)))
    print("smoke starts", dict(sorted(Counter(r["start_state"].split()[0] for r in sm).items())))
