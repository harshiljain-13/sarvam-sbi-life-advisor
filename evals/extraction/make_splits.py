"""Split the 112 document cases into a tuning part and a hold-out part.

    python -m evals.extraction.make_splits

Seeded and stratified by family, so every family has cases on both sides. The three critical cases from the
live v3 run (X052, X062, X063) and X051, whose image was looked at while diagnosing v3, stay in the tuning part.
The split was made after the v3 report (which lists every failed case) had been read, so the hold-out is not
untouched by earlier runs: it is untouched by prompt v3 tuning. Tune prompts only on `tune`; score `holdout` once
per prompt version, at the end, and report it separately.
"""
from __future__ import annotations

import json
import random
from collections import defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CASES = REPO / "evals" / "datasets" / "doc_extraction" / "cases.jsonl"
OUT = Path(__file__).with_name("splits.json")
SEED = 20261212
HOLDOUT_SHARE = 1 / 3
PINNED_TUNE = {"X051", "X052", "X062", "X063"}  # images inspected while diagnosing v3


def main() -> None:
    cases = [json.loads(x) for x in CASES.read_text(encoding="utf-8").splitlines() if x.strip()]
    by_family: dict[str, list[str]] = defaultdict(list)
    for c in cases:
        by_family[c["family"]].append(c["id"])
    rng = random.Random(SEED)
    holdout: list[str] = []
    for fam in sorted(by_family):
        ids = sorted(by_family[fam])
        free = [i for i in ids if i not in PINNED_TUNE]
        rng.shuffle(free)
        n = min(len(free), max(1, round(len(ids) * HOLDOUT_SHARE))) if len(ids) > 1 else 0
        holdout += free[:n]
    holdout.sort()
    tune = sorted(c["id"] for c in cases if c["id"] not in set(holdout))
    OUT.write_text(json.dumps({
        "seed": SEED, "stratified_by": "family", "pinned_tune": sorted(PINNED_TUNE),
        "note": "Tune prompts on 'tune' only. Score 'holdout' once per prompt version and report it separately.",
        "tune": tune, "holdout": holdout,
    }, indent=1) + "\n", encoding="utf-8")
    print(f"tune {len(tune)}, holdout {len(holdout)}")


if __name__ == "__main__":
    main()
