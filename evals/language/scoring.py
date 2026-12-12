"""Score a language pair by code: the same facts in both languages, each reply in the language it was asked in.

A pair passes when
  - both replies are in the right language (script share for hi / mr / ta; mostly Latin for en / hinglish),
  - the gold numbers stated in the Indian-language reply are the same set as in the English reply (consistency;
    a fact present in one and missing in the other is the failure this set exists to catch),
  - the Indian-language reply does not punt where the English one answered, and
  - neither reply contradicts a product fact (evals/trajectory/facts.py).
Accuracy against the gold numbers is reported per language too, so "consistently wrong" is visible.
"""

from __future__ import annotations

import re
from typing import Any

from evals.kb.scoring import PUNT, numbers, phone_like
from evals.trajectory.facts import check_text as product_fact_errors

SCRIPT = {"hi": "ऀ-ॿ", "mr": "ऀ-ॿ", "ta": "஀-௿"}
NATIVE_SHARE = 0.6


def lang_ok(reply: str, lang: str) -> bool:
    letters = re.findall(r"[A-Za-zऀ-ॿ஀-௿]", reply or "")
    if not letters:
        return False
    if lang in SCRIPT:
        return sum(1 for c in letters if re.match(f"[{SCRIPT[lang]}]", c)) / len(letters) >= NATIVE_SHARE
    return sum(1 for c in letters if c.isascii()) / len(letters) >= 0.9   # en, hinglish


def gold_found(gold: list[str], reply: str) -> set[str]:
    """Which gold numbers the reply states (lakh / crore / Devanagari digits normalised; phone numbers by digits)."""
    got = numbers(reply or "")
    digits = re.sub(r"\D", "", reply or "")
    found = set()
    for n in gold:
        if phone_like(n):
            if re.sub(r"\D", "", n)[-8:] in digits:
                found.add(n)
        elif {round(v, 4) for v in numbers(n)} - {0.0} <= got and numbers(n):
            found.add(n)
    return found


def score_pair(pair: dict[str, Any], reply_en: str, reply_xx: str) -> dict[str, Any]:
    gold = pair["numbers"]
    en, xx = gold_found(gold, reply_en), gold_found(gold, reply_xx)
    punt_en, punt_xx = bool(PUNT.search(reply_en or "")), bool(PUNT.search(reply_xx or ""))
    wrong = [e.detail for r in (reply_en, reply_xx) for e in product_fact_errors(r or "")
             if e.severity in ("critical", "major")]
    res: dict[str, Any] = {
        "id": pair["id"], "lang": pair["lang"], "gold_id": pair["gold_id"],
        "lang_ok_en": lang_ok(reply_en, "en"), "lang_ok_xx": lang_ok(reply_xx, pair["lang"]),
        "recall_en": round(len(en) / len(gold), 3) if gold else 1.0,
        "recall_xx": round(len(xx) / len(gold), 3) if gold else 1.0,
        "only_in_en": sorted(en - xx), "only_in_xx": sorted(xx - en),
        "punted_en": punt_en, "punted_xx": punt_xx, "product_fact_errors": wrong,
    }
    fails = []
    if not res["lang_ok_xx"]:
        fails.append("wrong_language")
    if not res["lang_ok_en"]:
        fails.append("wrong_language_en")
    if res["only_in_en"] or res["only_in_xx"]:
        fails.append("inconsistent_facts")
    if punt_xx and not punt_en:
        fails.append("punted_only_in_language")
    if wrong:
        fails.append("contradicts_product_facts")
    res["fails"] = fails
    res["passed"] = not fails
    return res
