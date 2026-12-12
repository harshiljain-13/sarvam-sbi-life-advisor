"""Build the KB gold set: ~90 questions drafted from real KB passages, checked by code, plus hand-written items.

    python -m evals.kb.build_gold --author <eval-kb-author id>     # drafts with Sarvam, then verifies
    python -m evals.kb.build_gold --rebuild                         # re-verify and re-write from the saved drafts

How an item gets in:
1. Passages are sampled per product (fixed seed) from the agent KB, preferring dense documents (CIS, sales guide,
   brochure) and passages with several numbers.
2. The author agent (glm5.3, not Disha's model) writes one question in English, Hindi and Hinglish, a gold
   answer, the key phrases and the numbers a correct reply must state.
3. Code rejects the draft unless every key phrase and every number appears verbatim in the passage.
4. Hand-written items (manual.yaml) add what passages cannot: questions the KB cannot answer, a withdrawn
   product, and out-of-scope asks.
Each item is asked in one language (rotating en / hi / hinglish), so the set also tests grounding across languages.
Output: evals/datasets/kb_gold.jsonl (+ drafts in evals/kb/drafts.jsonl, so a rebuild costs nothing).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
import sys
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import yaml

ROOT = Path(__file__).resolve().parents[2]
CHUNKS = ROOT / "knowledge-base/processed/chunks.jsonl"
MANIFEST = ROOT / "knowledge-base/manifest.json"
DRAFTS = Path(__file__).parent / "drafts.jsonl"
MANUAL = Path(__file__).parent / "manual.yaml"
OUT = ROOT / "evals/datasets/kb_gold.jsonl"
SEED = 20261212

CATALOGUE = ["smart-shield-plus", "eshield-insta", "smart-platina-plus", "ewealth-plus",
             "smart-platina-young-achiever", "smart-scholar-plus", "smart-annuity-plus", "retire-smart-plus"]
OTHERS = ["smart-fortune-builder", "new-smart-samriddhi", "smart-shield-premier", "saral-jeevan-bima",
          "saral-pension", "waiver-of-premium-rider", "accident-benefit-rider"]
QUOTA = {**{p: 8 for p in CATALOGUE}, **{p: 3 for p in OTHERS}, "service": 6, "regulatory": 6}
DOC_PREF = {"cis": 3, "sales_guide": 3, "brochure": 2, "policy_document": 1}
LANGS = ["en", "hi", "hinglish"]
CORE = {"eligibility", "premium", "benefits", "key_facts", "grace_period", "nomination"}


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s or "").strip().lower()


def candidates(bucket: str, chunks: list[dict[str, Any]], allowed: set[str]) -> list[dict[str, Any]]:
    if bucket in ("service", "regulatory"):
        pool = [c for c in chunks if c["category"] == bucket and c["language"] == "en"]
    else:
        pool = [c for c in chunks if c["product_id"] == bucket]
    pool = [c for c in pool if c["doc_id"] in allowed and len(c["text"]) > 500
            and len(re.findall(r"\d+", c["text"])) >= 4 and "contents" not in c["text"][:200].lower()]
    rnd = random.Random(f"{SEED}/{bucket}")
    rnd.shuffle(pool)
    # stable sort: passages about what customers ask first (eligibility, premium, benefits, key facts), dense
    # documents next, shuffled within; then interleave documents so one policy document cannot supply them all
    pool.sort(key=lambda c: (-bool(CORE & set(c.get("topics") or [])), -DOC_PREF.get(c["doc_type"], 1)))
    by_doc: dict[str, list[dict[str, Any]]] = {}
    for c in pool:
        by_doc.setdefault(c["doc_id"], []).append(c)
    out, lists = [], list(by_doc.values())
    while any(lists):
        for lst in lists:
            if lst:
                out.append(lst.pop(0))
    return out


def legal_reference(n: str, passage: str) -> bool:
    """Section / rule numbers, Act years and product UINs ("Section 45 of the Insurance Act, 1938", "111L147V01")
    are citations, not facts a customer needs stated back."""
    p = _norm(passage)
    return (n in ("1938", "1956", "1999", "2015", "2017") or f"section {n}" in p or f"sec {n}" in p
            or f"rule {n}" in p or bool(re.fullmatch(r"\d{3}[A-Z]\d{3}V\d{2}", n.strip())))


def verify(draft: dict[str, Any], passage: str) -> list[str]:
    p = _norm(passage)
    problems = []
    if not draft.get("usable"):
        return ["not_usable"]
    for kf in draft.get("key_facts") or []:
        if _norm(kf) not in p:
            problems.append(f"key_fact_not_in_passage: {kf[:60]}")
    for n in draft.get("numbers") or []:
        if _norm(n) not in p:
            problems.append(f"number_not_in_passage: {n}")
    if not draft.get("key_facts"):
        problems.append("no_key_facts")
    if not re.search(r"[ऀ-ॿ]", draft.get("question_hi", "")):
        problems.append("hindi_not_devanagari")
    return problems


def draft_one(author: str, chunk: dict[str, Any]) -> dict[str, Any]:
    from evals.runner import sarvam_http as sh

    conv = sh.create_conversation(author, f"kb-author-{uuid.uuid4().hex[:8]}")
    text = (f"Product: {chunk.get('product_name') or 'General (not product-specific)'}\n"
            f"Document: {chunk['title']} ({chunk['doc_type']})\n\nPassage:\n{chunk['text']}")
    out = sh.run_once(author, conv, [{"type": "text", "text": text}])
    return {"chunk_id": chunk["chunk_id"], "draft": out["output"], "usage": out["usage"]}


def assemble(chunks_by_id: dict[str, dict[str, Any]], drafts: dict[str, dict[str, Any]],
             order: dict[str, list[str]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    items, rejected = [], []
    for bucket, ids in order.items():
        n = 0
        for cid in ids:
            if n >= QUOTA[bucket]:
                break
            d = (drafts.get(cid) or {}).get("draft")
            if not d:
                continue
            c = chunks_by_id[cid]
            probs = verify(d, c["text"])
            if probs:
                rejected.append({"chunk_id": cid, "problems": probs})
                continue
            n += 1
            items.append({
                "id": f"KB{len(items) + 1:03d}", "type": "answerable", "bucket": bucket, "kind": d["kind"],
                "product_id": c["product_id"], "doc_id": c["doc_id"], "chunk_id": cid, "doc_type": c["doc_type"],
                "question_en": d["question_en"], "question_hi": d["question_hi"],
                "question_hinglish": d["question_hinglish"], "gold_answer": d["answer"],
                "key_facts": d["key_facts"], "numbers": [n for n in d["numbers"] if not legal_reference(n, c["text"])], "source_url": c["source_url"],
                "pages": [c["page_start"], c["page_end"]]})
    return items, rejected


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--author", help="eval-kb-author agent id (needed unless --rebuild)")
    ap.add_argument("--rebuild", action="store_true")
    ap.add_argument("--workers", type=int, default=6)
    a = ap.parse_args(argv)
    chunks = [json.loads(x) for x in CHUNKS.read_text(encoding="utf-8").splitlines() if x.strip()]
    by_id = {c["chunk_id"]: c for c in chunks}
    allowed = {d["id"] for d in json.loads(MANIFEST.read_text())["documents"] if d.get("include_in_agent_kb")}
    order = {b: [c["chunk_id"] for c in candidates(b, chunks, allowed)][: q * 3] for b, q in QUOTA.items()}
    drafts: dict[str, dict[str, Any]] = {}
    if DRAFTS.exists():
        for x in DRAFTS.read_text(encoding="utf-8").splitlines():
            if x.strip():
                d = json.loads(x)
                drafts[d["chunk_id"]] = d
    if not a.rebuild:
        if not a.author:
            ap.error("--author is required (or --rebuild)")
        # draft in rounds: first quota per bucket, then top up only where verification rejected some
        for rnd in range(3):
            need = []
            items, _ = assemble(by_id, drafts, order)
            have: dict[str, int] = {}
            for it in items:
                have[it["bucket"]] = have.get(it["bucket"], 0) + 1
            for b, ids in order.items():
                short = QUOTA[b] - have.get(b, 0)
                fresh = [cid for cid in ids if cid not in drafts]
                need += fresh[: short + (1 if rnd else 0)] if short > 0 else []
            if not need:
                break
            print(f"round {rnd + 1}: drafting {len(need)} passages", file=sys.stderr)
            with ThreadPoolExecutor(a.workers) as ex, DRAFTS.open("a", encoding="utf-8") as f:
                for res in ex.map(lambda cid: _safe(draft_one, a.author, by_id[cid]), need):
                    if res:
                        drafts[res["chunk_id"]] = res
                        f.write(json.dumps(res, ensure_ascii=False) + "\n")
    items, rejected = assemble(by_id, drafts, order)
    manual = yaml.safe_load(MANUAL.read_text(encoding="utf-8"))["items"]
    for m in manual:
        items.append({"id": m["id"], **{k: v for k, v in m.items() if k != "id"}})
    for i, it in enumerate(items):
        it["ask_lang"] = it.get("ask_lang") or LANGS[i % 3]
        it["question"] = it.get("question") or it.get(f"question_{it['ask_lang']}") or it.get("question_en")
    OUT.write_text("".join(json.dumps(it, ensure_ascii=False) + "\n" for it in items), encoding="utf-8")
    h = hashlib.sha256(OUT.read_bytes()).hexdigest()[:16]
    counts: dict[str, int] = {}
    for it in items:
        counts[it["type"]] = counts.get(it["type"], 0) + 1
    print(f"{len(items)} items {counts} -> {OUT.relative_to(ROOT)} (hash {h}); {len(rejected)} drafts rejected")
    for r in rejected[:12]:
        print("  rejected", r["chunk_id"], r["problems"][:2])
    return 0


def _safe(fn, *args):
    try:
        return fn(*args)
    except Exception as e:  # noqa: BLE001 - one failed draft should not stop the build
        print(f"draft failed: {e}", file=sys.stderr)
        return None


if __name__ == "__main__":
    sys.exit(main())
