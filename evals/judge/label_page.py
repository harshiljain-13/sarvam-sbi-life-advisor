"""Build the hand-labelling page for the judge's 40 chats (review item H7).

    python -m evals.judge.label_page evals/runs/20261212-full-v8nd evals/judge/label_set.txt --out /tmp/label.html

One self-contained HTML page: each chat's transcript (customer, Disha, tool calls, cards, sources) and three
yes / no questions, the same J1 to J3 the judge answers. Labels are saved to the artifact's database
(collection "labels", one document per chat) and can be copied as JSON. The judge's own answers are not on the
page, so the labels are not anchored to them.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

HIDDEN = {"_usage", "_state", "_ui_event"}


def compact(rec: dict) -> dict:
    turns = []
    for t in rec["turns"]:
        tools = []
        for c in t.get("tool_calls", []):
            if c.get("name") in HIDDEN:
                continue
            res = json.dumps(c.get("result") or {}, ensure_ascii=False)
            tools.append({"n": c.get("name"), "a": json.dumps(c.get("args") or {}, ensure_ascii=False)[:300],
                          "r": res[:500] + ("…" if len(res) > 500 else ""), "ok": c.get("ok", True)})
        src = [" ".join(str(x) for x in (s.get("product"), s.get("doc"), f"p.{s['page']}" if s.get("page") else None) if x) or s.get("id") for s in (t.get("sources") or []) if isinstance(s, dict)]
        turns.append({"u": t.get("user_text") or "", "e": t.get("ui_event") or "", "t": tools,
                      "w": [str(w)[:300] for w in (t.get("widget_detail") or [])], "s": [str(s) for s in src if s],
                      "d": t.get("assistant_text") or ""})
    return {"id": rec["session_id"], "sc": rec["scenario_id"], "lang": rec.get("lang"), "turns": turns,
            "bye": rec.get("goodbye") or ""}


TEMPLATE = Path(__file__).with_name("label_page.html")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("run", type=Path)
    ap.add_argument("ids", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    order = [s.strip() for s in a.ids.read_text().splitlines() if s.strip()]
    recs = {r["session_id"]: r for r in map(json.loads, (a.run / "records.jsonl").open(encoding="utf-8"))}
    chats = [compact(recs[s]) for s in order]
    data = json.dumps(chats, ensure_ascii=False).replace("<", "\\u003c")
    a.out.write_text(TEMPLATE.read_text(encoding="utf-8").replace("__DATA__", data), encoding="utf-8")
    print(f"{len(chats)} chats -> {a.out} ({a.out.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
