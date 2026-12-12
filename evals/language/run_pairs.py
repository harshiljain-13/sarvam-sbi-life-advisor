"""Ask each language pair through the chat app (a fresh chat per question) and score it.

    python -m evals.language.run_pairs --chat http://localhost:3000 --backend http://localhost:8000
    python -m evals.language.run_pairs --ids LP01,LP02          # a subset (each pair = 2 Disha chats)
    python -m evals.language.run_pairs --rescore evals/reports/language/<stamp>.jsonl

Uses the same local stack as the KB eval (evals/kb/README.md). Writes evals/reports/language/<stamp>.{md,jsonl}.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from evals.kb.run_kb import ask

from .scoring import score_pair

REPO = Path(__file__).resolve().parents[2]
PAIRS = REPO / "evals" / "datasets" / "language_pairs.jsonl"
REPORTS = REPO / "evals" / "reports" / "language"


def load() -> list[dict[str, Any]]:
    return [json.loads(x) for x in PAIRS.read_text(encoding="utf-8").splitlines() if x.strip()]


def report(rows: list[dict[str, Any]], usage: int) -> str:
    n = len(rows)
    by_lang = Counter(r["lang"] for r in rows)
    ok = Counter(r["lang"] for r in rows if r["passed"])
    fails = Counter(f for r in rows for f in r["fails"])
    rec = {lang: (sum(r["recall_en"] for r in rows if r["lang"] == lang) / by_lang[lang],
                  sum(r["recall_xx"] for r in rows if r["lang"] == lang) / by_lang[lang]) for lang in by_lang}
    lines = ["# Language-pair evaluation", "", (f"Generated {datetime.now(UTC):%Y-%m-%d %H:%M} UTC. "
             f"Pairs: {n}. Disha input tokens: {usage:,}."), "",
             f"**Passed {sum(r['passed'] for r in rows)}/{n}.**", "",
             "| Language | Pairs passed | Gold numbers stated (English) | Gold numbers stated (language) |",
             "|---|---|---|---|",
             *[f"| {k} | {ok[k]}/{v} | {rec[k][0]:.0%} | {rec[k][1]:.0%} |" for k, v in by_lang.items()], "",
             "| Failure | Count |", "|---|---|", *[f"| {k} | {v} |" for k, v in fails.most_common()], "", "## Failures", ""]
    for r in rows:
        if not r["passed"]:
            lines.append(f"- **{r['id']}** ({r['lang']}, {r['gold_id']}): {', '.join(r['fails'])}"
                         + (f"; only in English: {r['only_in_en']}" if r["only_in_en"] else "")
                         + (f"; only in {r['lang']}: {r['only_in_xx']}" if r["only_in_xx"] else ""))
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--chat", default="http://localhost:3000")
    ap.add_argument("--backend", default="http://localhost:8000")
    ap.add_argument("--ids")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--rescore")
    a = ap.parse_args(argv)
    pairs = {p["id"]: p for p in load()}
    if a.ids:
        pairs = {k: v for k, v in pairs.items() if k in set(a.ids.split(","))}
    if a.rescore:
        recs = [json.loads(x) for x in Path(a.rescore).read_text(encoding="utf-8").splitlines() if x.strip()]
    else:
        jobs = [(p, "en", p["question_en"]) for p in pairs.values()] + [(p, p["lang"], p["question"]) for p in pairs.values()]
        with ThreadPoolExecutor(a.workers) as ex:
            outs = list(ex.map(lambda j: ask({"id": f"{j[0]['id']}-{j[1]}", "ask_lang": j[1], "question": j[2]},
                                             a.chat, a.backend), jobs))
        recs = []
        for p in pairs.values():
            en = next(o for o in outs if o["id"] == f"{p['id']}-en")
            xx = next(o for o in outs if o["id"] == f"{p['id']}-{p['lang']}")
            recs.append({"id": p["id"], "en": en, "xx": xx})
    rows = []
    usage = 0
    for r in recs:
        p = pairs.get(r["id"])
        if not p:
            continue
        s = score_pair(p, r["en"]["reply"], r["xx"]["reply"])
        rows.append({**s, "reply_en": r["en"]["reply"], "reply_xx": r["xx"]["reply"],
                     "error": r["en"].get("error") or r["xx"].get("error")})
        usage += sum(int((t.get("result") or {}).get("inputTokens", 0)) for side in ("en", "xx")
                     for t in r[side].get("tools", []) if t.get("name") == "_usage")
    REPORTS.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M")
    if not a.rescore:
        (REPORTS / f"{stamp}.raw.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in recs),
                                                    encoding="utf-8")
    (REPORTS / f"{stamp}.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    md = report(rows, usage)
    (REPORTS / f"{stamp}.md").write_text(md, encoding="utf-8")
    print(md)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
