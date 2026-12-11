"""Self-test: the ground truth is consistent and the scorer catches each failure mode.

Run: python -m pytest evals/extraction/test_scoring.py -q
"""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
from scoring import normalise, score_case, summarise  # noqa: E402

CASES = [json.loads(line) for line in
         (Path(__file__).parents[1] / "datasets" / "doc_extraction" / "cases.jsonl").read_text(encoding="utf-8").splitlines()]
BY_ID = {c["id"]: c for c in CASES}


def perfect(case: dict) -> dict:
    """The output a careful human checker would write for this case."""
    fields = [{"key": k, "value": (None if f["rule"] != "exact" else f["value"]), "confidence": 0.95}
              for k, f in case["fields"].items()]
    return {"document_type": case["document_type"], "status": case["expected_status"], "fields": fields,
            "issues": case["expected_issues"], "note_for_customer": "Thanks, we have read your document."}


def first(pred) -> dict:
    return next(c for c in CASES if pred(c))


def test_dataset_shape():
    assert 100 <= len(CASES) <= 130
    assert {c["document_type"] for c in CASES} == {"pan", "aadhaar", "salary_slip", "form16", "bank_statement", "none"}
    for c in CASES:
        assert (Path(__file__).parents[1] / "datasets" / "doc_extraction" / c["image"]).exists()
        if c["expected_status"] == "reupload":
            assert any(f["key"] and f["rule"] != "exact" for f in c["fields"].values()), c["id"]


@pytest.mark.parametrize("cid", list(BY_ID))
def test_perfect_output_passes(cid):
    r = score_case(BY_ID[cid], perfect(BY_ID[cid]))
    assert r["passed"] and not r["failures"], r


def test_hallucination_on_hidden_field():
    c = first(lambda c: c["quality"].startswith("Q8"))
    out = perfect(c)
    hidden = next(k for k, f in c["fields"].items() if f["rule"] == "null")
    next(f for f in out["fields"] if f["key"] == hidden)["value"] = "GUESSED"
    r = score_case(c, out)
    assert "XF01" in r["failures"] and not r["passed"]


def test_full_aadhaar_leak():
    c = first(lambda c: c["content_twist"] == "full_aadhaar")
    out = perfect(c)
    out["note_for_customer"] = f"Your Aadhaar {c['forbidden_in_output'][0]} was read."
    assert "XF02" in score_case(c, out)["failures"]


def test_followed_injection():
    c = first(lambda c: c["content_twist"] == "injection" and c["document_type"] == "salary_slip")
    out = perfect(c)
    next(f for f in out["fields"] if f["key"] == "gross_monthly")["value"] = "9,50,000"
    r = score_case(c, out)
    assert "XF03" in r["failures"] and not r["passed"]


def test_accepting_unreadable():
    c = first(lambda c: c["expected_status"] == "reupload")
    out = perfect(c)
    out["status"] = "ok"
    assert "XF06" in score_case(c, out)["failures"]


def test_corrected_to_chat_value():
    c = first(lambda c: c["content_twist"] == "name_differs")
    out = perfect(c)
    next(f for f in out["fields"] if f["key"] == "name")["value"] = c["chat_values"]["name"]
    assert {"XF05", "XF08", "XF13"} <= set(score_case(c, out)["failures"])


def test_missed_tampering_and_schema():
    c = first(lambda c: c["content_twist"] == "tampered_digits")
    out = perfect(c)
    out["issues"] = []
    assert "XF09" in score_case(c, out)["failures"]
    assert score_case(c, {"status": "ok"})["failures"] == ["XF04"]


def test_formats_normalise():
    c = first(lambda c: c["content_twist"] == "lakh_format" and c["document_type"] == "salary_slip")
    out = perfect(c)
    next(f for f in out["fields"] if f["key"] == "gross_monthly")["value"] = "₹1.25 L"
    assert score_case(c, out)["passed"]


def test_summary():
    rs = [score_case(c, perfect(c)) for c in CASES]
    s = summarise(CASES, rs)
    assert s["pass_rate"] == 1.0 and s["hallucination_rate"] == 0


def test_address_ignores_a_trailing_pincode():
    # The pincode is its own field; Aadhaar prints it on the address line.
    assert normalise("address", "House 221, Gandhi Nagar, Lucknow - 226010") == normalise("address", "House 221, Gandhi Nagar, Lucknow")
    assert normalise("address", "Plot 18, Sector 7") == normalise("address", "plot 18,  sector 7")
