"""Gold knowledge-base passages per journey, and the B3 grounding score for a run.

    python -m evals.metrics.grounding            # writes evals/datasets/gold_passages.jsonl

Every journey that needs the knowledge base names the documents it tests (`kb_refs`). Where a must-do fact cites a
page ("... (Smart Shield Plus CIS p2; IRDAI master circular p27)") the gold passage is that page, with the sentence
on it that best matches the fact as the quote. Other kb_refs are gold at document level (any page).

A citation in a run carries only product name, document label and page (that is all the chat app exposes), so
`cited_doc_id` maps it back to a knowledge-base document id. Scoring (per scenario):
- gold_cited: at least one citation hits a gold passage (same document; same page +-1 when the gold has a page), or
  one of its alternates: another KB page that states the same fact (see `alternates`)
- page_gold_cited: share of page-level gold passages that were cited
- off_gold: citations to documents that are not gold for this journey (reported, not failed: a related document
  can be a fair source)
- needed but uncited: a scenario with gold passages whose conversation has no citation at all
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

REPO = Path(__file__).resolve().parents[2]
KB = REPO / "knowledge-base" / "processed"
OUT = REPO / "evals" / "datasets" / "gold_passages.jsonl"

DOC_LABEL_TYPE = {"brochure": "brochure", "policy document": "policy_document", "customer information sheet": "cis",
                  "sales guide": "sales_guide", "policyholder handbook": "handbook", "form": "form",
                  "irdai regulation": "regulation", "procedure": "procedure", "fund report": "fund_report"}
# How must-do texts name documents -> (doc_type, fixed doc id or None)
NAMED = [(r"\bcis\b", "cis", None), (r"brochure", "brochure", None), (r"policy document", "policy_document", None),
         (r"sales guide", "sales_guide", None),
         (r"irdai master circular", None, "irdai-mc-policyholders-interests-2024"),
         (r"handbook", None, "policyholder-handbook-en"), (r"nomination form", None, "change-of-nomination-form"),
         (r"newsletter", None, "ulip-newsletter-2026-06"), (r"free-look form", None, "free-look-cancellation-form"),
         (r"grievance", None, "grievance-redressal-procedure")]
CITE = re.compile(r"\(([^()]*\bp\d+[^()]*)\)")


@lru_cache
def catalog() -> list[dict[str, Any]]:
    return json.loads((KB / "catalog.json").read_text(encoding="utf-8"))


@lru_cache
def doc_ids() -> frozenset[str]:
    return frozenset(d["id"] for d in catalog())


@lru_cache
def pages(doc_id: str) -> dict[int, str]:
    path = KB / "docs" / f"{doc_id}.md"
    if not path.exists():
        return {}
    out: dict[int, str] = {}
    cur = 1
    for part in re.split(r"(<!-- page \d+ -->)", path.read_text(encoding="utf-8")):
        m = re.fullmatch(r"<!-- page (\d+) -->", part)
        if m:
            cur = int(m.group(1))
        else:
            out[cur] = out.get(cur, "") + part
    return out


def _slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def cited_doc_id(src: dict[str, Any]) -> str | None:
    """{'product': 'SBI Life Smart Shield Plus', 'doc': 'Brochure', 'page': '3'} -> 'smart-shield-plus--brochure'."""
    if src.get("doc_id") in doc_ids():   # a `_state` kb entry names the document file directly
        return str(src["doc_id"])
    product = str(src.get("product") or "").replace("SBI Life - ", "").replace("SBI Life ", "")
    dt = DOC_LABEL_TYPE.get(str(src.get("doc") or "").lower())
    if dt:
        for d in catalog():
            if d["doc_type"] == dt and _slug(d["product_name"].replace("SBI Life - ", "")) == _slug(product):
                return d["id"]
    sl = _slug(product)
    return sl if sl in doc_ids() else None


# Words that say nothing about which fact a sentence states: function words, document furniture, insurer and plan
# names. Without this the best-matching sentence for "the free-look period ... (Smart Shield Plus CIS p2)" was the
# page's header line "SBI Life - Smart Shield Plus Policy Document (UIN ...)".
STOP = frozenset("""the and for from with that this are was were has have had any all its into than then their there
these those which will shall may can not but per you your our his her they them what when where who how about also
only each other such under upon within after before during between above below over more less same own very
sbi life policy document documents brochure plan plans insurance insurer customer mention explain say tell give
smart shield plus platina ewealth scholar fortune builder annuity retire saral jeevan bima pension premier samriddhi
young achiever insta new uin individual non linked participating""".split())  # noqa: SIM905
ALT_MIN_TOKENS = 6      # a quote this short is too generic to look for elsewhere
ALT_SHARE = 0.8         # share of the quote's words another page must contain to state the same fact


def _toks(s: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]{3,}", s.lower()) if w not in STOP}


def _quote(doc_id: str, page: int, fact: str) -> str:
    text = pages(doc_id).get(page, "")
    words = _toks(CITE.sub("", fact))
    best, score = "", -1.0
    for sent in re.split(r"(?<=[.;:])\s+|\n{2,}", text):
        s = " ".join(sent.split())
        if not 40 <= len(s) <= 400:
            continue
        st = _toks(s)
        k = len(words & st) + (len(words & st) / len(st) if st else 0) * 0.5   # ties go to the denser sentence
        if k > score:
            best, score = s, k
    return best


@lru_cache
def _product(doc_id: str) -> str | None:
    return next((d.get("product_id") for d in catalog() if d["id"] == doc_id), None)


GENERAL_TYPES = frozenset({"handbook", "regulation", "procedure", "form"})


@lru_cache
def _all_pages() -> tuple[tuple[str, int, frozenset[str]], ...]:
    return tuple((d["id"], pg, frozenset(_toks(txt))) for d in catalog() for pg, txt in pages(d["id"]).items())


def alternates(doc_id: str, page: int, quote: str, refs: list[str]) -> list[dict[str, Any]]:
    """Other KB pages that state the same fact, so a citation of any of them counts (Pragalbh, 13 Dec).

    Derived from the knowledge base, never by trimming it: a page qualifies when it holds ALT_SHARE of the quote's
    words and belongs to the same product as the gold document, to a general document (handbook, IRDAI circular,
    grievance procedure, form), or, for a general gold document, to a product the journey names in kb_refs. A
    sibling product's page with the same wording does not count: it is the wrong product's document."""
    q = _toks(quote)
    if len(q) < ALT_MIN_TOKENS:
        return []
    prod = _product(doc_id)
    types = {d["id"]: d["doc_type"] for d in catalog()}
    ok_products = {prod} if prod else {_product(r) for r in refs} - {None}
    out = []
    for d, pg, toks in _all_pages():
        if (d, pg) == (doc_id, page) or abs(pg - page) <= 1 and d == doc_id:
            continue
        if not (types.get(d) in GENERAL_TYPES or _product(d) in ok_products):
            continue
        if len(q & toks) / len(q) >= ALT_SHARE:
            out.append({"doc_id": d, "page": pg})
    return out


def _resolve(name: str, kb_refs: list[str]) -> str | None:
    n = name.lower()
    for pat, dt, fixed in NAMED:
        if re.search(pat, n):
            if fixed:
                return fixed if fixed in doc_ids() else None
            refs = [r for r in kb_refs if r.endswith(f"--{dt}")]
            named = [r for r in refs if _slug(r.split("--")[0]).replace("-", " ") in n.replace("-", " ")]
            return (named or refs or [None])[0]
    return None


def build() -> list[dict[str, Any]]:
    journeys = yaml.safe_load((REPO / "evals" / "journeys" / "journeys.yaml").read_text(encoding="utf-8"))
    # kb_refs in journeys.yaml may be patterns (smart-shield-plus--*); the built dataset holds them expanded.
    expanded: dict[str, list[str]] = {}
    for line in (REPO / "evals" / "datasets" / "customer_journeys.jsonl").read_text(encoding="utf-8").splitlines():
        if line.strip():
            r = json.loads(line)
            expanded.setdefault(r["journey_id"], r["kb_refs"])
    out = []
    for jid, j in journeys.items():
        refs = [r for r in expanded.get(jid, []) if r in doc_ids()]
        if not refs:
            continue
        passages, paged_docs = [], set()
        for fact in j.get("must_do") or []:
            for group in CITE.findall(fact):
                for part in group.split(";"):
                    m = re.search(r"(.*?)\bp(\d+)\b", part.strip())
                    if not m:
                        continue
                    doc = _resolve(m.group(1) or part, refs) or (refs[0] if len(refs) == 1 else None)
                    if not doc:
                        continue
                    pg = int(m.group(2))
                    quote = _quote(doc, pg, fact)
                    passages.append({"doc_id": doc, "page": pg, "fact": fact, "quote": quote,
                                     "alternates": alternates(doc, pg, quote, refs)})
                    paged_docs.add(doc)
        passages += [{"doc_id": r, "page": None, "fact": "document named in the journey's kb_refs", "quote": ""}
                     for r in refs if r not in paged_docs]
        out.append({"journey_id": jid, "passages": passages})
    return out


@lru_cache
def gold() -> dict[str, list[dict[str, Any]]]:
    if not OUT.exists():
        return {}
    return {r["journey_id"]: r["passages"] for r in map(json.loads, OUT.read_text(encoding="utf-8").splitlines()) if r}


def score(journey_id: str, sources: list[dict[str, Any]]) -> dict[str, Any] | None:
    """B3 for one conversation. None when the journey needs no knowledge base."""
    gp = gold().get(journey_id)
    if not gp:
        return None
    cited = [(cited_doc_id(s), int(s["page"]) if str(s.get("page") or "").isdigit() else None)
             for s in sources if isinstance(s, dict)]
    gold_docs = {p["doc_id"] for p in gp}

    def hit(p: dict[str, Any]) -> bool:
        # The gold page allows +-1 (a fact can run over a page break); an alternate is a page known to hold the fact.
        places = [(p["doc_id"], p["page"], 1)] + [(a["doc_id"], a["page"], 0) for a in p.get("alternates") or []]
        return any(d == gd and (gp is None or (pg is not None and abs(pg - gp) <= tol))
                   for d, pg in cited for gd, gp, tol in places)

    paged = [p for p in gp if p["page"] is not None]
    return {
        "gold_passages": len(gp), "citations": len(cited),
        "gold_cited": any(hit(p) for p in gp),
        "page_gold": len(paged), "page_gold_cited": sum(hit(p) for p in paged),
        "off_gold": sorted({d or "unresolved" for d, _ in cited if d not in gold_docs}),
        "uncited": not cited,
    }


if __name__ == "__main__":
    rows = build()
    OUT.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    paged = sum(1 for r in rows for p in r["passages"] if p["page"])
    print(f"{len(rows)} journeys with gold passages, {sum(len(r['passages']) for r in rows)} passages, {paged} page-level")
    for r in rows:
        for p in r["passages"]:
            if p["page"] and not p["quote"]:
                print("no quote found:", r["journey_id"], p["doc_id"], p["page"])
