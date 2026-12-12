"""The PDF eval: dataset is frozen, the checker is right, and known renderer gaps cannot spread.

Run: python -m pytest evals/pdf -q
"""

from __future__ import annotations

import json

import pytest

pytest.importorskip("pypdf", reason="pip install pypdf to run the PDF eval")
pytest.importorskip("sqlalchemy", reason="the PDF eval renders with the backend: pip install -r backend/requirements.txt")

from . import cases as C
from .evaluate import check, indian, load_cases, present, run

# Renderer gaps found on the first run (2026-12-12). A new failing case fails this suite; fixing one only needs its
# line removed. Owner: backend/app/services/pdf.py.
KNOWN_TOBACCO = "no tobacco row on the PDF (the form asks it; underwriting and pricing depend on it)"
KNOWN_SCRIPT = "Devanagari and Tamil answers are dropped: the PDF uses a Latin-only font"
KNOWN_FAILING = {f"P{i:03d}": KNOWN_TOBACCO for i in range(1, 35)} | {
    i: KNOWN_SCRIPT for i in ("P009", "P010", "P011", "P012", "P013")}


@pytest.fixture(scope="module")
def dataset():
    return load_cases()


def test_dataset_file_matches_the_generator(dataset):
    assert dataset == json.loads(json.dumps(C.build(), ensure_ascii=False)), "run python -m evals.pdf.cases"


def test_dataset_shape(dataset):
    assert len(dataset) >= 30 and len({c["id"] for c in dataset}) == len(dataset)


def test_indian_grouping():
    assert indian(10_000_000) == "1,00,00,000"
    assert indian(2_500_000) == "25,00,000"
    assert indian(14_500) == "14,500"
    assert indian(999) == "999"


def test_values_match_in_any_legitimate_form():
    assert present("Date of birth 13/04/1994", "dob", "1994-04-13")
    assert present("Annual income Rs 12,00,000", "annualIncome", "1200000")
    assert present("Address House No. 1147/B, Second\nFloor", "addressLine", "House No. 1147/B, Second Floor")
    assert not present("Date of birth 14/04/1994", "dob", "1994-04-13")


def _perfect_text(case):
    a = case["application"]
    f = a["fields"]
    parts = [f"{a['id']} version {a['confirmed_version']}", a["product_name"], f"Rs {indian(a['sum_assured'])}",
             f"{a['term']} years", f"Rs {indian(a['premium'])} / year", *a["riders"],
             *[str(v) for k, v in f.items() if k not in ("tobacco",)], f"Tobacco {f['tobacco']}",
             "Mobile 98xxxxxx10"]
    parts += [f"{x['label']}: {x['value']}" for d in a["documents"] for x in d["extracted"]]
    return "\n".join(parts)


def test_a_complete_pdf_passes(dataset):
    for c in dataset:
        bad = [x for x in check(c, _perfect_text(c)) if x["severity"] in ("critical", "major")]
        assert not bad, (c["id"], bad)


def test_the_checker_catches_each_kind_of_gap(dataset):
    c = dataset[0]
    good = _perfect_text(c)
    found = lambda t: {x["check"] for x in check(c, t)}
    assert "identity_missing" in found(good.replace(c["application"]["fields"]["pan"], "-"))
    assert "answer_missing" in found(good.replace("Tobacco No", ""))
    assert "version" in found(good.replace("version 1", "version 2"))
    assert "mobile_unmasked" in found(good + "\n9876543210")
    assert "internal_label" in found(good + "\nUW-DOC-03")


def test_no_new_pdf_failures(dataset):
    failing = {r["id"] for r in run(dataset) if not r["passed"]}
    assert failing <= set(KNOWN_FAILING), f"new PDF failures: {sorted(failing - set(KNOWN_FAILING))}"
