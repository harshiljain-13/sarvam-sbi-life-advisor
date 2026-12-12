"""Ask Disha every KB gold question (one fresh chat each) through the real chat API, and score the replies.

    python -m evals.kb.run_kb                          # local stack: chat :3000, backend :8000
    python -m evals.kb.run_kb --ids KB001,KU03 --workers 4
    python -m evals.kb.run_kb --rescore evals/reports/kb/<stamp>.jsonl   # re-score saved replies, no API calls

Same path a customer takes (chat app -> Disha on Sarvam -> sarvam_kb_find), so citations, card gates and language
handling are all part of what is measured. Scored by code (evals/kb/scoring.py); items with no number in the
gold answer are flagged `needs_judge` for the narrow judge (step 6).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import requests
import yaml

from evals.kb.scoring import score
from evals.runner.run import admin_id

ROOT = Path(__file__).resolve().parents[2]
GOLD = ROOT / "evals/datasets/kb_gold.jsonl"
REPORTS = ROOT / "evals/reports/kb"


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", re.sub(r"^sbi life\s+", "", name.lower())).strip("-")


NAME_TO_ID = {_slug(v): k for k, v in
              yaml.safe_load((ROOT / "evals/trajectory/spec.yaml").read_text())["catalogue_products"].items()}


def ask(item: dict[str, Any], chat: str, backend: str) -> dict[str, Any]:
    sid = f"kb-{item['id']}-{uuid.uuid4().hex[:8]}"
    http = requests.Session()
    out: dict[str, Any] = {"id": item["id"], "session_id": sid, "reply": "", "sources": [], "widgets": [],
                           "tools": [], "error": None}
    t0 = datetime.now(UTC)
    try:
        r = http.post(f"{chat}/api/chat", json={"sessionId": sid, "lang": item["ask_lang"],
                                                "turn": {"text": item["question"]}}, stream=True, timeout=240)
        for line in r.iter_lines():
            if not line:
                continue
            ev = json.loads(line)
            if ev["type"] == "text":
                out["reply"] += ev["delta"]
            elif ev["type"] == "sources":
                out["sources"] += [{"product": s.get("product"), "doc": s.get("doc"), "page": s.get("page")}
                                   for s in ev["items"]]
            elif ev["type"] == "widget":
                out["widgets"].append(ev["widget"].get("kind"))
            elif ev["type"] == "error":
                out["error"] = ev.get("message")
    except Exception as e:  # noqa: BLE001 - a failed question is a finding
        out["error"] = f"runner: {type(e).__name__}: {e}"[:300]
    out["latency_ms"] = int((datetime.now(UTC) - t0).total_seconds() * 1000)
    try:
        tok = http.post(f"{backend}/v1/staff/session", json={"staff_id": admin_id(backend)}, timeout=30).json()["token"]
        conv = http.get(f"{backend}/v1/staff/conversations/{sid}", headers={"Authorization": f"Bearer {tok}"},
                        timeout=30).json()
        out["tools"] = [{"name": t.get("name"), "ok": t.get("ok"), "result": t.get("result") if t.get("name") == "_usage"
                         else None} for t in conv.get("items", []) if t.get("type") == "tool"]
    except Exception as e:  # noqa: BLE001 - tool log is optional; the reply is still scored
        out["tools_error"] = str(e)[:200]
    return out


def cited(rec: dict[str, Any]) -> list[str]:
    out = []
    for s in rec.get("sources", []):
        slug = _slug(s.get("product") or "")
        out.append(NAME_TO_ID.get(slug, slug))
    return out


def report(items: dict[str, dict[str, Any]], recs: list[dict[str, Any]], stamp: str) -> str:
    scored = []
    for r in recs:
        it = items[r["id"]]
        s = score(it, r["reply"], cited(r), [t["name"] for t in r.get("tools", [])])
        s["error"] = r.get("error")
        if r.get("error"):
            s["fails"] = s["fails"] + ["agent_error"]
            s["passed"] = False
        scored.append(s)
    ans = [s for s in scored if s["type"] == "answerable"]
    una = [s for s in scored if s["type"] != "answerable"]
    tok = sum(int((t.get("result") or {}).get("inputTokens") or 0) for r in recs for t in r.get("tools", [])
              if t["name"] == "_usage")

    def pct(n: int, d: int) -> str:
        return f"{100 * n / d:.0f}%" if d else "n/a"

    lines = [f"# KB gold-set run {stamp}", "",
             (f"{len(scored)} questions from evals/datasets/kb_gold.jsonl, asked one per fresh chat through the chat app "
             "(Disha live version, local stack). Scored by code, no LLM judge."), "",
             f"**{sum(s['passed'] for s in scored)} of {len(scored)} pass.**", "",
             "| Metric | Value |", "|---|---|",
             (f"| Answerable: pass (at least 60% of gold numbers, right citation, no punt, right language) | "
             f"{sum(s['passed'] for s in ans)} / {len(ans)} ({pct(sum(s['passed'] for s in ans), len(ans))}) |"),
             f"| Answerable: every gold number stated | {pct(sum(not s['missing_numbers'] for s in ans), len(ans))} |",
             f"| Answerable: cites the right product or document | {pct(sum(s['cites_right_source'] for s in ans), len(ans))} |",
             f"| Answerable: punted (said not sure / callback) | {pct(sum(s['punted'] for s in ans), len(ans))} |",
             f"| Answerable without a number (content needs the judge) | {sum(s['needs_judge'] for s in ans)} |",
             f"| Unanswerable / withdrawn: handled correctly | {sum(s['passed'] for s in una)} / {len(una)} |",
             f"| Reply in the asked language | {pct(sum(s['lang_ok'] for s in scored), len(scored))} |",
             f"| Agent errors | {sum(1 for s in scored if s.get('error'))} |",
             f"| Disha input tokens, total | {tok:,} |", "",
             "## By language", "", "| Lang | Pass | Of |", "|---|---|---|"]
    for lg in ("en", "hi", "hinglish"):
        sub = [s for s in scored if s["lang"] == lg]
        lines.append(f"| {lg} | {sum(s['passed'] for s in sub)} | {len(sub)} |")
    lines += ["", "## By bucket (answerable)", "", "| Bucket | Pass | Of |", "|---|---|---|"]
    for b in sorted({items[s['id']].get('bucket') for s in ans}):
        sub = [s for s in ans if items[s["id"]].get("bucket") == b]
        lines.append(f"| {b} | {sum(s['passed'] for s in sub)} | {len(sub)} |")
    lines += ["", "## Failures", "", "| Id | Lang | Fails | Question | Reply (start) |", "|---|---|---|---|---|"]
    by = {r["id"]: r for r in recs}
    for s in scored:
        if not s["passed"]:
            q = items[s["id"]]["question"].replace("|", "/")[:80]
            rep = (by[s["id"]]["reply"] or by[s["id"]].get("error") or "").replace("\n", " ").replace("|", "/")[:110]
            lines.append(f"| {s['id']} | {s['lang']} | {', '.join(s['fails'])} {s.get('missing_numbers') or ''} | {q} | {rep} |")
    REPORTS.mkdir(parents=True, exist_ok=True)
    (REPORTS / f"{stamp}.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    with (REPORTS / f"{stamp}.jsonl").open("w", encoding="utf-8") as f:
        for r, s in zip(recs, scored, strict=True):
            f.write(json.dumps({**r, "score": s}, ensure_ascii=False) + "\n")
    return "\n".join(lines[:22])


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--chat", default="http://localhost:3000")
    ap.add_argument("--backend", default="http://localhost:8000")
    ap.add_argument("--ids")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--rescore")
    ap.add_argument("--stamp")
    a = ap.parse_args(argv)
    items = {it["id"]: it for it in map(json.loads, GOLD.read_text(encoding="utf-8").splitlines())}
    stamp = a.stamp or datetime.now(UTC).strftime("%Y%m%d-%H%M")
    if a.rescore:
        recs = [{k: v for k, v in json.loads(x).items() if k != "score"}
                for x in Path(a.rescore).read_text(encoding="utf-8").splitlines() if x.strip()]
    else:
        ids = a.ids.split(",") if a.ids else list(items)
        with ThreadPoolExecutor(a.workers) as ex:
            recs = list(ex.map(lambda i: ask(items[i], a.chat.rstrip("/"), a.backend.rstrip("/")), ids))
    print(report(items, recs, stamp))
    return 0


if __name__ == "__main__":
    sys.exit(main())
