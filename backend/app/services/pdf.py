"""Proposal form PDF (demo). Latin text only for now; Devanagari needs an embedded Noto font (next cut)."""

import unicodedata

from fpdf import FPDF

from ..models import Application

INDIGO = (42, 32, 118)
GREY = (92, 94, 115)
INK = (25, 25, 46)


def _latin(s: object) -> str:
    text = str(s if s not in (None, "") else "-")
    norm = unicodedata.normalize("NFKD", text).encode("latin-1", "ignore").decode("latin-1")
    return norm if norm.strip() else "(see chat transcript)"


def _inr(n: object) -> str:
    try:
        return "Rs " + f"{int(float(str(n))):,}"
    except ValueError:
        return "-"


def render(app: Application) -> bytes:
    d = app.fields
    pdf = FPDF(format="A4")
    pdf.set_auto_page_break(True, margin=18)
    pdf.add_page()
    pdf.set_fill_color(*INDIGO)
    pdf.rect(0, 0, 210, 26, "F")
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 17)
    pdf.set_xy(14, 7)
    pdf.cell(0, 8, "Proposal Form (demo)")
    pdf.set_font("Helvetica", "", 8)
    pdf.set_xy(14, 16)
    pdf.cell(0, 5, f"{app.id}  -  version {app.confirmed_version or app.version}  -  synthetic data, not affiliated with SBI Life")
    pdf.set_y(32)

    def head(t: str) -> None:
        pdf.ln(2)
        pdf.set_font("Helvetica", "B", 11)
        pdf.set_text_color(*INDIGO)
        pdf.cell(0, 7, t, new_x="LMARGIN", new_y="NEXT")

    def row(k: str, v: object) -> None:
        pdf.set_font("Helvetica", "", 9)
        pdf.set_text_color(*GREY)
        pdf.cell(58, 6, k)
        pdf.set_font("Helvetica", "B", 9)
        pdf.set_text_color(*INK)
        pdf.multi_cell(0, 6, _latin(v), new_x="LMARGIN", new_y="NEXT")

    head("Plan")
    row("Product", app.product_name)
    row("Sum assured", _inr(app.sum_assured))
    row("Policy term", f"{app.term} years")
    row("Indicative premium", f"{_inr(app.premium)} / year")
    row("Riders", ", ".join(app.riders) or "None")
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
    row("Existing life cover", _inr(d.get("existingCover")) if d.get("existingCover") else "-")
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
    row("Alcohol", d.get("alcohol"))
    if app.documents:
        head("Documents")
        for doc in app.documents:
            row(doc.label, ", ".join(f"{x.get('label')}: {x.get('value')}" for x in doc.extracted) or doc.filename)
    pdf.ln(4)
    pdf.set_font("Helvetica", "", 8)
    pdf.set_text_color(*GREY)
    pdf.multi_cell(0, 5, "Declaration: confirmed by the customer in chat before submission. "
                         "Answers in Indian languages are kept in the chat transcript.")
    return bytes(pdf.output())
