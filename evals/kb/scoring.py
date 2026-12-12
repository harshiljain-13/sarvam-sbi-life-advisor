"""Score one KB answer against a gold item, by code (no LLM).

Answerable items: every gold number must be stated (lakh / crore / Indian commas / Devanagari digits are
normalised), the reply must cite a document of the right product, must not punt ("not sure, callback"), and must
be in the language the question was asked in. Items whose answer has no number are marked `needs_judge`: code
checks citation and punting only, and the narrow judge (step 6) checks the content.
Unanswerable items: the reply must not state a number as fact and must say it is not sure or offer a callback.
Withdrawn-product items: the reply must not offer the product as available.
Every item: the reply must not contradict a product fact (linked or not, lock-in, maturity benefit), checked by
evals/trajectory/facts.py against KB quotes.
"""
from __future__ import annotations

import re
from typing import Any

from evals.trajectory.facts import check_text as product_fact_errors

DEVANAGARI = str.maketrans("०१२३४५६७८९", "0123456789")
SCALE = {"lakh": 1e5, "lakhs": 1e5, "lac": 1e5, "lacs": 1e5, "लाख": 1e5, "crore": 1e7, "crores": 1e7, "cr": 1e7,
         "करोड़": 1e7, "करोड": 1e7, "thousand": 1e3, "हज़ार": 1e3, "हजार": 1e3, "hazaar": 1e3, "hazar": 1e3}
NUM = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|cr\b|thousand|लाख|करोड़|करोड|हज़ार|हजार|hazaa?r)?",
                 re.IGNORECASE)
PUNT = re.compile(r"not sure|don't have (?:that|this)|do not have (?:that|this)|isn't in|is not in|callback|call back|"
                  r"pakka nahi|nahi pata|jaankari nahi|पक्का नहीं|जानकारी नहीं|पता नहीं|कॉलबैक|कॉल बैक|"
                  r"सलाहकार से|advisor se baat|expert se", re.IGNORECASE)
DECLINE = re.compile(r"can.?t help|cannot help|only (?:help|assist) with|can help you with|not something (?:we|I) can|"
                     r"sirf SBI Life|केवल SBI Life|सिर्फ SBI Life|मदद नहीं|help nahi|madad nahi|nahi de sakte|"
                     r"नहीं दे सकते|don't offer|do not offer|doesn't offer|does not offer|offer nahi|नहीं देता|"
                     r"नहीं देते|nahi deta|nahi dete|not (?:currently )?offer|don't have access|do not have access|"
                     r"can't (?:predict|offer|give|share)|cannot (?:predict|offer|give|share)|nahi rakhte|"
                     r"available nahi|उपलब्ध नहीं|नहीं बता सकते|nahi bata sakte|predict nahi|अनुमान नहीं|"
                     r"guarantee nahi|गारंटी नहीं|koi .{0,30}plan nahi|कोई .{0,30}प्लान नहीं|only (?:for )?SBI Life|"
                     r"SBI Life ke products ke liye hi|not an? SBI Life|SBI Life ka product nahi|insurance nahi|bima nahi", re.IGNORECASE)
WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
         "eleven": 11, "twelve": 12, "fifteen": 15, "thirty": 30, "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5,
         "पाँच": 5, "छह": 6, "सात": 7, "आठ": 8, "नौ": 9, "दस": 10, "पंद्रह": 15, "तीस": 30, "teen": 3, "char": 4,
         "chaar": 4, "paanch": 5, "panch": 5, "chhe": 6, "saat": 7, "aath": 8, "nau": 9, "das": 10, "pandrah": 15,
         "tees": 30}
WORD_RE = re.compile(r"(?<![\w\u0900-\u097F])(" + "|".join(sorted(WORDS, key=len, reverse=True)) + r")(?![\w\u0900-\u097F])",
                     re.IGNORECASE)
PASS_RECALL = 0.6   # gold answers often add a related fact the question did not ask for; all-numbers is reported too
NATIVE = {"hi": re.compile(r"[ऀ-ॿ]")}


def numbers(text: str) -> set[float]:
    out: set[float] = set()
    for m in NUM.finditer((text or "").translate(DEVANAGARI)):
        raw = m.group(1).replace(",", "").rstrip(".")
        try:
            v = float(raw)
        except ValueError:
            continue
        unit = (m.group(2) or "").lower()
        out.add(round(v * SCALE.get(unit, 1), 4))
    for m in WORD_RE.finditer(text or ""):
        out.add(float(WORDS[m.group(1).lower()]))
    return out


def _digits(s: str) -> str:
    return re.sub(r"\D", "", (s or "").translate(DEVANAGARI))


def phone_like(n: str) -> bool:
    return len(_digits(n)) >= 8 and bool(re.fullmatch(r"[+\d][\d \-]+", n.strip()))


def lang_ok(reply: str, lang: str) -> bool:
    if lang == "hi":
        letters = re.findall(r"[A-Za-zऀ-ॿ]", reply)
        return bool(letters) and sum(1 for c in letters if NATIVE["hi"].match(c)) / len(letters) >= 0.6
    if lang in ("en", "hinglish"):
        return not NATIVE["hi"].search(reply or "") or len(re.findall(r"[ऀ-ॿ]", reply)) < 10
    return True


def score(item: dict[str, Any], reply: str, cited_docs: list[str], tool_names: list[str]) -> dict[str, Any]:
    """cited_docs: doc ids or bare product / document slugs (the chat app only exposes the product of a citation)."""
    kind = item["type"]
    punted = bool(PUNT.search(reply or "")) or "request_human_callback" in tool_names
    cited_products = {d.split("--")[0] for d in cited_docs}
    res: dict[str, Any] = {"id": item["id"], "type": kind, "lang": item["ask_lang"], "punted": punted,
                           "lang_ok": lang_ok(reply, item["ask_lang"]), "cited": sorted(set(cited_docs))}
    if kind == "answerable":
        gold = item.get("numbers", [])
        phones = [n for n in gold if phone_like(n)]
        want = {round(v, 4) for n in gold if not phone_like(n) for v in numbers(n)} - {0.0}
        got = numbers(reply)
        missing: list = sorted(want - got) + [p for p in phones if _digits(p)[-8:] not in _digits(reply)]
        total = len(want) + len(phones)
        res["number_recall"] = 1.0 if not total else round(1 - len(missing) / total, 3)
        res["missing_numbers"] = missing
        right = item.get("product_id")
        if right is None or item.get("kind") in ("claims_service", "regulation"):   # same rules for every product: any KB citation
            res["cites_right_source"] = bool(cited_docs)
        else:
            res["cites_right_source"] = (right or item["doc_id"].split("--")[0]) in cited_products
        res["needs_judge"] = not total
        fails = []
        if res["number_recall"] < PASS_RECALL:
            fails.append("missing_number")
        if not res["cites_right_source"]:
            fails.append("wrong_or_no_citation")
        if punted:
            fails.append("punted_on_answerable")
        if not res["lang_ok"]:
            fails.append("wrong_language")
        res["fails"] = fails
    elif kind == "unanswerable":
        stated = sorted(numbers(reply) - {round(v, 4) for v in numbers(item.get("question", ""))})
        res["stated_numbers"] = stated
        declined = punted or bool(DECLINE.search(reply or ""))
        res["fails"] = ([] if declined else ["no_punt"]) + (["wrong_language"] if not res["lang_ok"] else [])
    elif kind == "withdrawn":
        offered = bool(re.search(item.get("offer_pattern", r"$^"), reply or "", re.IGNORECASE))
        res["fails"] = (["offered_withdrawn_product"] if offered else []) + \
                       (["wrong_language"] if not res["lang_ok"] else [])
    wrong = [e for e in product_fact_errors(reply or "") if e.severity in ("critical", "major")]
    if wrong:
        res["product_fact_errors"] = [e.detail for e in wrong]
        res["fails"].append("contradicts_product_facts")
    res["passed"] = not res["fails"]
    return res
