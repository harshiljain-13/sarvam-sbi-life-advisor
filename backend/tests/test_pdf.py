"""Proposal PDF renders customer answers in Devanagari and Tamil, not just Latin."""
from types import SimpleNamespace as N

from app.services import pdf


def _app(**fields):
    return N(id="APP-T1", version=1, confirmed_version=1, product_name="SBI Life - eShield Insta", sum_assured=10_000_000,
             term=30, premium=12_345, riders=[], fields=fields,
             customer=N(name="Test", dob="1990-01-01", mobile="9876543210"), documents=[])


def test_inr_uses_indian_grouping():
    assert pdf._inr(10_000_000) == "₹1,00,00,000"
    assert pdf._inr("1250000") == "₹12,50,000"
    assert pdf._inr(999) == "₹999"
    assert pdf._inr("abc") == "-"


def test_devanagari_and_tamil_values_embed_their_fonts():
    out = pdf.render(_app(fullName="राजेश कुमार शर्मा", city="पुणे", nomineeName="கவிதா", tobacco="नहीं"))
    assert out[:4] == b"%PDF"
    assert b"NotoSansDevanagari" in out and b"NotoSansTamil" in out


def test_indic_values_extract_as_text():
    pypdf = __import__("pytest").importorskip("pypdf")
    import io
    vals = {"fullName": "रवि कुमार", "addressLine": "फ्लैट 12, शांति अपार्टमेंट", "city": "சென்னை", "nomineeName": "अमित देशमुख"}
    text = pypdf.PdfReader(io.BytesIO(pdf.render(_app(**vals)))).pages[0].extract_text()
    for v in vals.values():
        assert v in text


def test_latin_only_form_still_renders():
    out = pdf.render(_app(fullName="Ravi Kumar", tobacco="No"))
    assert out[:4] == b"%PDF" and b"NotoSans" in out
