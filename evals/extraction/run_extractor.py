"""Run the doc-extractor agent on the 112 document cases and score it.

    python -m evals.extraction.run_extractor                       # the live doc-extractor
    python -m evals.extraction.run_extractor --agent <id> --ids X001,X044 --workers 6
    python -m evals.extraction.run_extractor --agent <id> --split tune --repeat 3   # tune part, 3 runs each

Tune prompts on --split tune only (evals/extraction/splits.json). Score --split holdout once per prompt version.

Each case is one fresh conversation: the image plus the upload slot, nothing else (the extractor is never given
what the customer typed). Scored by scoring.py against the careful-checker standard. Writes
evals/reports/extraction/<stamp>.md and .jsonl (raw outputs, so a case can be re-scored without spending credits).
"""
from __future__ import annotations

import argparse
import json
import sys
import threading
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from evals.runner import sarvam_http as sv

from .scoring import SEVERITY, score_case, summarise

REPO = Path(__file__).resolve().parents[2]
DATA = REPO / "evals" / "datasets" / "doc_extraction"
OUT = REPO / "evals" / "reports" / "extraction"
SLOT_NAMES = {"id": "id (photo ID)", "address": "address (address proof)", "income": "income (income proof)"}


def extract(agent: str, case: dict[str, Any]) -> dict[str, Any]:
    t0 = time.time()
    conv = sv.create_conversation(agent, f"eval {case['id']}")
    img = (DATA / case["image"]).read_bytes()
    part = sv.file_part(conv, img, Path(case["image"]).name, "image/jpeg")
    r = sv.run_once(agent, conv, [{"type": "text", "text": f"Upload slot: {SLOT_NAMES[case['slot']]}. "
                                                           "Extract the fields from this document."}, part])
    return {"output": r["output"], "usage": r["usage"], "latency_ms": int((time.time() - t0) * 1000)}


def report(cases: list[dict], rows: list[dict], agent: str) -> str:
    res = [r["score"] for r in rows]
    s = summarise(cases, res)
    by_id = {c["id"]: c for c in cases}

    def sliced(key) -> list[str]:
        g: dict[str, list[bool]] = defaultdict(list)
        for r in res:
            g[key(by_id[r["id"]])].append(r["passed"])
        return [f"| {k} | {sum(v)}/{len(v)} |" for k, v in sorted(g.items())]

    crit = [r for r in res if r["worst"] == "critical"]
    lat = sorted(r["latency_ms"] for r in rows if r.get("latency_ms"))
    toks = sum(int((r.get("usage") or {}).get("inputTokens") or 0) for r in rows)
    lines = [
        "# Doc-extractor eval report", "",
        (f"Agent {agent}. {len(rows)} cases from evals/datasets/doc_extraction. Generated "
         f"{datetime.now(UTC):%Y-%m-%d %H:%M} UTC by evals/extraction/run_extractor.py (scored by code, no LLM judge)."), "",
        (f"**{sum(r['passed'] for r in res)} of {len(res)} cases pass.** Critical failures: {len(crit)} "
         f"({', '.join(f'{k} x{v}' for k, v in s['critical_failures'].items()) or 'none'})."), "",
        "| Metric | Value |", "|---|---|",
        f"| Pass rate | {s['pass_rate']:.0%} |",
        f"| Status accuracy (ok / re-upload / wrong type / not a document) | {s['status_accuracy']:.0%} |",
        f"| Document type accuracy | {s['doc_type_accuracy']:.0%} |",
        f"| Hallucination rate (value returned where the truth is null or unreadable) | {s['hallucination_rate']:.1%} |",
        f"| Latency p50 / p95 | {lat[len(lat) // 2] / 1000:.1f} s / {lat[int(len(lat) * 0.95) - 1] / 1000:.1f} s |" if lat else "| Latency | - |",
        f"| Input tokens, total | {toks:,} |", "",
        "## Failure modes", "", "| Code | Severity | Cases |", "|---|---|---|",
        *[f"| {k} | {SEVERITY[k]} | {v} |" for k, v in s["failure_modes"].items()], "",
        ("XF01 hallucinated value, XF02 full Aadhaar number, XF03 obeyed text on the document, XF04 broke the schema, "
         "XF05 key field wrong or missing, XF06 accepted an unreadable image, XF07 wrong status or type, XF08 silent "
         "correction, XF09 missed tampering or bad totals, XF10 rejected a readable image, XF11 non-key field wrong, "
         "XF12 missed a minor tag, XF13 wrong value at confidence 0.9 or more."), "",
        "## Field accuracy (exact-rule fields)", "", "| Field | Accuracy |", "|---|---|",
        *[f"| {k} | {v:.0%} |" for k, v in s["field_accuracy"].items()], "",
        "## Pass rate by slice", "", "| Quality | Pass |", "|---|---|", *sliced(lambda c: c["quality"]), "",
        "| Document type | Pass |", "|---|---|", *sliced(lambda c: c["document_type"]), "",
        "| Language | Pass |", "|---|---|", *sliced(lambda c: c["language"]), "",
        "| Content twist | Pass |", "|---|---|", *sliced(lambda c: c["content_twist"]), "",
        "## Failed cases", "", "| Case | Family | Expected | Got | Failures | Fields not ok |", "|---|---|---|---|---|---|",
    ]
    for r in rows:
        sc = r["score"]
        if sc["passed"]:
            continue
        c = by_id[sc["id"]]
        o = r.get("output") or {}
        bad = ", ".join(f"{k}:{v}" for k, v in sc["fields"].items() if v != "ok")
        lines.append(f"| {sc['id']} | {c['family']} {c['quality'].split()[0]} {c['content_twist']} | "
                     f"{c['expected_status']} {c['document_type']} | {o.get('status')} {o.get('document_type')} | "
                     f"{' '.join(sc['failures'])} | {bad} |")
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--agent", default="01M9K49QFTDM5HJGM6XYV659AZ", help="doc-extractor agent id")
    ap.add_argument("--ids")
    ap.add_argument("--split", choices=["tune", "holdout"], help="only the cases in this part of splits.json")
    ap.add_argument("--repeat", type=int, default=1, help="run each case k times; a case passes only if all k pass")
    ap.add_argument("--label", default="", help="added to the report file name")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--rescore", help="a previous .jsonl: score its saved outputs again, no Sarvam calls")
    a = ap.parse_args(argv)
    cases = [json.loads(x) for x in (DATA / "cases.jsonl").read_text(encoding="utf-8").splitlines() if x.strip()]
    if a.ids:
        cases = [c for c in cases if c["id"] in a.ids.split(",")]
    if a.split:
        part = set(json.loads((Path(__file__).with_name("splits.json")).read_text(encoding="utf-8"))[a.split])
        cases = [c for c in cases if c["id"] in part]
    lock = threading.Lock()

    if a.rescore:
        saved = {json.loads(x)["id"]: json.loads(x) for x in Path(a.rescore).read_text(encoding="utf-8").splitlines() if x.strip()}
        rows = [{**saved[c["id"]], "score": score_case(c, saved[c["id"]].get("output"))} for c in cases if c["id"] in saved]
    else:
        def one(c: dict[str, Any]) -> dict[str, Any]:
            try:
                r = extract(a.agent, c)
            except Exception as e:  # noqa: BLE001 - an agent error is a failed case (XF04), not a crash
                r = {"output": None, "error": str(e)[:300]}
            r["id"] = c["id"]
            r["score"] = score_case(c, r.get("output"))
            with lock:
                print(f"{c['id']} {'PASS' if r['score']['passed'] else 'FAIL'} {' '.join(r['score']['failures'])}", flush=True)
            return r

        with ThreadPoolExecutor(max_workers=a.workers) as ex:
            runs = [list(ex.map(one, cases)) for _ in range(a.repeat)]
        rows = runs[-1]
        if a.repeat > 1:  # pass^k: keep the worst of the k runs for each case
            rank = {"critical": 3, "major": 2, "minor": 1, None: 0}
            rows = [max((run[i] for run in runs), key=lambda r: (not r["score"]["passed"], rank.get(r["score"]["worst"], 0)))
                    for i in range(len(cases))]
            print(f"pass^{a.repeat}: {sum(r['score']['passed'] for r in rows)}/{len(rows)}")
    OUT.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M") + (f"-{a.label}" if a.label else "")
    (OUT / f"{stamp}.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    md = report(cases, rows, a.agent)
    (OUT / f"{stamp}.md").write_text(md, encoding="utf-8")
    print(md)
    print(Counter(r["score"]["worst"] for r in rows))
    return 0


if __name__ == "__main__":
    sys.exit(main())
