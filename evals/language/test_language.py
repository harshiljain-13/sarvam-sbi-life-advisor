"""Language-pair set: frozen dataset, scorer catches inconsistency and wrong language.

Run: python -m pytest evals/language -q
"""

from __future__ import annotations

import json

from . import build_pairs as B
from .scoring import gold_found, lang_ok, score_pair

PAIR = {"id": "LPX", "gold_id": "KB029", "lang": "mr", "numbers": ["30", "15"]}


def test_dataset_matches_the_generator():
    rows = [json.loads(x) for x in B.OUT.read_text(encoding="utf-8").splitlines() if x.strip()]
    assert rows == json.loads(json.dumps(B.build(), ensure_ascii=False))
    assert len(rows) == 40 and {r["lang"] for r in rows} == {"hi", "hinglish", "mr", "ta"}


def test_language_detection():
    assert lang_ok("eWealth Plus मध्ये ग्रेस पीरियड 30 दिवसांचा आहे.", "mr")
    assert lang_ok("சலுகைக் காலம் 30 நாட்கள்.", "ta")
    assert not lang_ok("The grace period is 30 days for annual premiums.", "ta")
    assert lang_ok("Grace period 30 din ka hai.", "hinglish")


def test_gold_numbers_in_any_script():
    assert gold_found(["30", "15"], "वार्षिक प्रीमियमसाठी ३० दिवस आणि मासिकसाठी १५ दिवस") == {"30", "15"}
    assert gold_found(["1800 267 9090"], "Call 1800-267-9090") == {"1800 267 9090"}


def test_consistent_pair_passes_and_inconsistent_fails():
    en = "The grace period is 30 days for yearly and 15 days for monthly premiums."
    good = "वार्षिक प्रीमियमसाठी 30 दिवस आणि मासिक प्रीमियमसाठी 15 दिवसांचा ग्रेस पीरियड आहे."
    bad = "वार्षिक प्रीमियमसाठी 30 दिवसांचा ग्रेस पीरियड आहे."
    assert score_pair(PAIR, en, good)["passed"]
    r = score_pair(PAIR, en, bad)
    assert "inconsistent_facts" in r["fails"] and r["only_in_en"] == ["15"]
    assert "wrong_language" in score_pair(PAIR, en, en)["fails"]
