"""Proposal form PDF (demo).

Values the customer typed can be in any of the chat's scripts (Hindi and Marathi in Devanagari, Tamil, English),
so the form embeds Noto Sans with Noto Sans Devanagari and Noto Sans Tamil as fallbacks, and shapes text with
HarfBuzz (uharfbuzz) so conjuncts and vowel signs join correctly. Fonts: app/fonts, SIL Open Font License.
"""

from functools import cache
from pathlib import Path

from fpdf import FPDF
from fpdf.enums import TextMode

from ..models import Application

# Rider ids the chat sends, as the customer saw them on the quote card (apps/chatbot/src/lib/products.ts RIDERS).
RIDER_NAMES = {"wop": "Waiver of Premium (incl. critical illness)", "adb": "Accident Benefit"}

FONTS = Path(__file__).resolve().parent.parent / "fonts"
BASE = "NotoSans"
FALLBACKS = ("NotoSansDevanagari", "NotoSansTamil")

INDIGO = (42, 32, 118)
GREY = (92, 94, 115)
INK = (25, 25, 46)


def _text(s: object) -> str:
    text = str(s if s not in (None, "") else "-").strip()
    # Drop control characters; every printable script the chat supports renders with the embedded fonts.
    text = "".join(ch for ch in text if ch.isprintable() or ch in "\n")
    return text or "-"


@cache
def _shaping() -> bool:
    try:
        import uharfbuzz  # noqa: F401
    except ImportError:  # pragma: no cover - uharfbuzz is in requirements.txt
        return False
    return True


def _new_pdf() -> FPDF:
    pdf = FPDF(format="A4")
    for family in (BASE, *FALLBACKS):
        pdf.add_font(family, "", str(FONTS / f"{family}-Regular.ttf"))
        pdf.add_font(family, "B", str(FONTS / f"{family}-Bold.ttf"))
    pdf.set_fallback_fonts(list(FALLBACKS), exact_match=False)
    if _shaping():
        pdf.set_text_shaping(True)
    return pdf


def _inr(n: object) -> str:
    """Rupees with Indian digit grouping: 1,00,00,000."""
    try:
        v = int(float(str(n)))
    except ValueError:
        return "-"
    digits, sign = str(abs(v)), "-" if v < 0 else ""
    head, tail = digits[:-3], digits[-3:]
    while len(head) > 2:
        tail = f"{head[-2:]},{tail}"
        head = head[:-2]
    return f"₹{sign}{head + ',' if head else ''}{tail}"


def _yes_no(v: object) -> object:
    """English yes/no stored in lower case reads as "Yes"/"No"; any other answer stays as the customer gave it."""
    return str(v).capitalize() if str(v).lower() in ("yes", "no") else v


def _doc_value(x: dict) -> str:
    """An extracted amount prints in rupees; everything else as read."""
    v = x.get("value")
    if x.get("key") == "annualIncome" and str(v).isdigit():
        return _inr(v)
    return str(v)


def render(app: Application) -> bytes:
    d = app.fields
    pdf = _new_pdf()
    pdf.set_auto_page_break(True, margin=18)
    pdf.add_page()
    pdf.set_fill_color(*INDIGO)
    pdf.rect(0, 0, 210, 26, "F")
    pdf.set_text_color(255, 255, 255)
    pdf.set_font(BASE, "B", 17)
    pdf.set_xy(14, 7)
    pdf.cell(0, 8, "Proposal Form")
    pdf.set_font(BASE, "", 8)
    pdf.set_xy(14, 16)
    pdf.cell(0, 5, f"{app.id}  -  version {app.confirmed_version or app.version}  -  not affiliated with SBI Life")
    pdf.set_y(32)

    def head(t: str) -> None:
        pdf.ln(2)
        pdf.set_font(BASE, "B", 11)
        pdf.set_text_color(*INDIGO)
        pdf.cell(0, 7, t, new_x="LMARGIN", new_y="NEXT")

    def row(k: str, v: object) -> None:
        pdf.set_font(BASE, "", 9)
        pdf.set_text_color(*GREY)
        pdf.cell(58, 6, k)
        pdf.set_font(BASE, "B", 9)
        pdf.set_text_color(*INK)
        text = _text(v)
        x, y = pdf.get_x(), pdf.get_y()
        pdf.multi_cell(0, 6, text, new_x="LMARGIN", new_y="NEXT")
        if _shaping() and any(ord(ch) >= 0x0900 for ch in text):
            # Shaped Indic glyphs (reordered vowel signs, conjuncts) do not map back to Unicode cleanly, so copy,
            # search and text extraction would read garbage. Lay the same text, unshaped and invisible, on top.
            end = pdf.get_y()
            pdf.set_xy(x, y)
            pdf.set_text_shaping(False)
            pdf.text_mode = TextMode.INVISIBLE
            pdf.multi_cell(0, 6, text, new_x="LMARGIN", new_y="NEXT")
            pdf.text_mode = TextMode.FILL
            pdf.set_text_shaping(True)
            pdf.set_y(max(end, pdf.get_y()))

    head("Plan")
    row("Product", app.product_name)
    row("Sum assured", _inr(app.sum_assured))
    row("Policy term", f"{app.term} years")
    row("Indicative premium", f"{_inr(app.premium)} / year")
    row("Riders", ", ".join(RIDER_NAMES.get(r, r) for r in app.riders) or "None")
    head("Life assured")
    row("Full name", d.get("fullName") or app.customer.name)
    row("Date of birth", d.get("dob") or app.customer.dob)
    row("Gender", d.get("gender"))
    row("Marital status", d.get("maritalStatus"))
    row("PAN", d.get("pan"))
    row("Email", d.get("email"))
    row("Mobile", app.customer.mobile[:2] + "xxxxxx" + app.customer.mobile[-2:])
    head("Address and occupation")
    row("Address", ", ".join(x for x in (d.get("addressLine"), d.get("locality")) if x))
    row("City / state / pincode", ", ".join(str(x) for x in (d.get("city"), d.get("state"), d.get("pincode")) if x))
    row("Occupation", d.get("occupationOther") or d.get("occupation"))
    row("Annual income", _inr(d.get("annualIncome")) if d.get("annualIncome") else "-")
    row("Existing life cover", _inr(d.get("existingCover")) if d.get("existingCover") not in (None, "") else "-")
    row("Employer", d.get("employer"))
    head("Nominee")
    row("Name", d.get("nomineeName"))
    row("Relationship", d.get("nomineeRelation"))
    row("Date of birth", d.get("nomineeDob"))
    if d.get("appointeeName"):
        row("Appointee (minor nominee)", f"{d.get('appointeeName')} ({d.get('appointeeRelation') or '-'})")
    head("Health declaration")
    row("Height / weight", f"{d.get('height') or '-'} cm / {d.get('weight') or '-'} kg")
    row("Medical conditions", ": ".join(str(x) for x in (d.get("conditions"), d.get("conditionsOther")) if x))
    row("Tobacco in the last 12 months", _yes_no(d.get("tobacco")))
    row("Alcohol", d.get("alcohol"))
    if app.documents:
        head("Documents")
        for doc in app.documents:
            row(doc.label, ", ".join(f"{x.get('label')}: {_doc_value(x)}" for x in doc.extracted) or doc.filename)
    pdf.ln(4)
    pdf.set_font(BASE, "", 8)
    pdf.set_text_color(*GREY)
    pdf.multi_cell(0, 5, "Declaration: confirmed by the customer in chat before submission. "
                         "Choices are in English; names and anything typed are as the customer wrote them.")
    return bytes(pdf.output())
