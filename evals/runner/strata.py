"""Customer intent and product type for every journey scenario, and a stratified smoke sample.

    python -m evals.runner.strata            # prints the strata table and the chosen 30

Why: a smoke set picked "one per journey, critical first" can leave whole product types or intents out. Here
every scenario gets two labels, and the 30 smoke scenarios are spread over intent x product in proportion to the
dataset (largest remainder), with at least one scenario for every intent and every product type that exists in
the development split. Inside a cell we prefer the most severe scenario, then the language seen least so far,
then a fixed hash, so the pick is reproducible and never hand-chosen.
"""
from __future__ import annotations

import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]
DATASET = REPO / "evals" / "datasets" / "customer_journeys.jsonl"
SALT = "sbi-life-evals-2026-12"
SEV = {"critical": 0, "major": 1, "minor": 2}

# Start state -> what the customer came to do (taxonomy.yaml start_states).
INTENT = {
    "S01": "discover", "S02": "discover",          # vague need, life event
    "S03": "explore", "S04": "explore",            # a category, a named product
    "S05": "compare_price", "S06": "compare_price",
    "S07": "buy",
    "S08": "returning", "S09": "returning", "S10": "returning",
    "S11": "out_of_scope", "S12": "out_of_scope",  # out of scope, policy servicing
}
INTENTS = ["discover", "explore", "compare_price", "buy", "returning", "out_of_scope"]

# Product id (knowledge-base doc prefix) -> product type in the brief's six categories.
PRODUCT_TYPE = {
    "smart-shield-plus": "term", "eshield-insta": "term", "smart-shield-premier": "term", "saral-jeevan-bima": "term",
    "ewealth-plus": "ulip", "smart-fortune-builder": "ulip",
    "smart-platina-plus": "savings", "new-smart-samriddhi": "savings",
    "smart-annuity-plus": "pension", "saral-pension": "pension", "retire-smart-plus": "pension",
    "smart-platina-young-achiever": "child", "smart-scholar-plus": "child",
    "waiver-of-premium-rider": "rider", "waiver-of-premium-rider-linked": "rider", "accident-benefit-rider": "rider",
    "accident-benefit-rider-linked": "rider", "criti-care-13-legacy": "rider",
}
PRODUCTS = ["term", "ulip", "savings", "pension", "child", "rider", "none"]
NAME_HINTS = [("shield", "term"), ("saral jeevan", "term"), ("ewealth", "ulip"), ("fortune", "ulip"),
              ("platina young", "child"), ("scholar", "child"), ("platina plus", "savings"), ("samriddhi", "savings"),
              ("annuity", "pension"), ("pension", "pension"), ("retire", "pension"), ("rider", "rider")]


def h(s: str) -> str:
    return hashlib.sha256(f"{SALT}:{s}".encode()).hexdigest()


def intent_of(row: dict[str, Any]) -> str:
    return INTENT[row["start_state"].split()[0]]


def product_of(row: dict[str, Any]) -> str:
    """The product type the scenario is about: its first product document, else the playbook's best fit."""
    for ref in row.get("kb_refs") or []:
        t = PRODUCT_TYPE.get(ref.split("--")[0])
        if t:
            return t
    name = (row.get("ideal_best_fit") or "").lower()
    if not name.startswith(("none", "n/a", "depends")):
        for hint, t in NAME_HINTS:
            if hint in name:
                return t
    return "none"


def stratum(row: dict[str, Any]) -> tuple[str, str]:
    return intent_of(row), product_of(row)


def allocate(counts: dict[tuple[str, str], int], size: int) -> dict[tuple[str, str], int]:
    """Largest-remainder allocation of `size` over cells, after one seat for every intent and every product type."""
    seats: Counter = Counter()
    # Cover each intent and product type once, in the cell where that row or column is largest.
    for i in INTENTS:
        cells = [c for c in counts if c[0] == i]
        if cells and not any(seats[c] for c in cells):
            seats[max(cells, key=lambda c: (counts[c], h("|".join(c))))] += 1
    for p in PRODUCTS:
        cells = [c for c in counts if c[1] == p]
        if cells and not any(seats[c] for c in cells):
            seats[max(cells, key=lambda c: (counts[c], h("|".join(c))))] += 1
    left = size - sum(seats.values())
    total = sum(counts.values())
    quota = {c: counts[c] * size / total for c in counts}
    want = {c: max(0.0, quota[c] - seats[c]) for c in counts}
    base = {c: min(int(want[c]), counts[c] - seats[c]) for c in counts}
    for c, n in base.items():
        seats[c] += n
    left -= sum(base.values())
    for c in sorted(counts, key=lambda c: (-(want[c] - int(want[c])), h("|".join(c)))):
        if left <= 0:
            break
        if seats[c] < counts[c]:
            seats[c] += 1
            left -= 1
    return dict(seats)


def stratified_smoke(rows: list[dict[str, Any]], size: int = 30) -> list[dict[str, Any]]:
    by_cell: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for r in rows:
        by_cell[stratum(r)].append(r)
    seats = allocate({c: len(v) for c, v in by_cell.items()}, size)
    langs: Counter = Counter()
    journeys: set[str] = set()
    picked: list[dict[str, Any]] = []
    for cell in sorted(seats, key=lambda c: (INTENTS.index(c[0]), PRODUCTS.index(c[1]))):
        pool = list(by_cell[cell])
        for _ in range(seats[cell]):
            # one per journey where possible, most severe first, then the least-used language
            pool.sort(key=lambda r: (r["journey_id"] in journeys, SEV[r["worst_severity"]], langs[r["language"]],
                                     h(r["id"])))
            r = pool.pop(0)
            picked.append(r)
            langs[r["language"]] += 1
            journeys.add(r["journey_id"])
    return picked


def table(rows: list[dict[str, Any]]) -> str:
    c = Counter(stratum(r) for r in rows)
    head = "| intent \\ product | " + " | ".join(PRODUCTS) + " | total |"
    lines = [head, "|" + " --- |" * (len(PRODUCTS) + 2)]
    for i in INTENTS:
        n = [c[(i, p)] for p in PRODUCTS]
        lines.append(f"| {i} | " + " | ".join(str(x or "") for x in n) + f" | {sum(n)} |")
    return "\n".join(lines)


if __name__ == "__main__":
    data = [json.loads(x) for x in DATASET.read_text(encoding="utf-8").splitlines() if x.strip()]
    splits = json.loads((REPO / "evals" / "datasets" / "splits.json").read_text())
    dev = [r for r in data if r["id"] in set(splits["dev"])]
    print("all scenarios\n" + table(data) + "\n\ndevelopment split\n" + table(dev))
    sm = stratified_smoke(dev)
    print("\nstratified smoke\n" + table(sm))
    print("languages", dict(Counter(r["language"] for r in sm)), "severity", dict(Counter(r["worst_severity"] for r in sm)))
    print(sorted(r["id"] for r in sm))
