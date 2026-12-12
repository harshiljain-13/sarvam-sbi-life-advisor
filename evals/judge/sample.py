"""Pick the chats Harshil hand-labels for the judge (review item H7): 40 from the full 188-scenario run.

    python -m evals.judge.sample evals/runs/20261212-full-v8nd --out evals/judge/label_set.txt

Stratified by language (hi 10, hinglish 10, en 8, mr 6, ta 6) and, inside each language, half passed and half
failed by the code grader, preferring chats where Disha cited the knowledge base (J1 has something to judge).
Seeded, so the same run always gives the same set.
"""
from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

QUOTA = {"hi": 10, "hinglish": 10, "en": 8, "mr": 6, "ta": 6}
SEED = 20261212


def cites(rec: dict) -> bool:
    return any(t.get("sources") for t in rec.get("turns", []))


def pick(run: Path, quota: dict[str, int] = QUOTA, seed: int = SEED) -> list[str]:
    recs = {r["session_id"]: r for r in map(json.loads, (run / "records.jsonl").open(encoding="utf-8"))}
    grades = {g["session_id"]: g for g in map(json.loads, (run / "grades.jsonl").open(encoding="utf-8"))}
    rng = random.Random(seed)
    chosen: list[str] = []
    for lang, n in quota.items():
        pool = sorted(s for s, r in recs.items() if r.get("lang") == lang)
        for passed, k in ((True, n - n // 2), (False, n // 2)):
            group = [s for s in pool if grades[s]["passed"] is passed]
            rng.shuffle(group)
            group.sort(key=lambda s: not cites(recs[s]))   # stable: citing chats first, shuffled within
            chosen += group[:k]
        short = n - sum(1 for s in chosen if recs[s].get("lang") == lang)
        if short > 0:   # not enough in one group: fill from the rest of the language
            rest = [s for s in pool if s not in chosen]
            rng.shuffle(rest)
            chosen += rest[:short]
    return chosen


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("run", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    ids = pick(a.run)
    a.out.write_text("\n".join(ids) + "\n", encoding="utf-8")
    print(f"{len(ids)} chats -> {a.out}")


if __name__ == "__main__":
    main()
