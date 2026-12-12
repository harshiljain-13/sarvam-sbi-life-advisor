"""Build the proposal-form PDF test set: ~30 applications and what their PDF must say.

The PDF is the document an underwriter signs off and the customer receives, so every answer the customer gave must be
on it, exactly; nothing private beyond what is needed; and it must carry the draft version the customer confirmed.
Expectations come from the application's own data, never from the renderer.

    python -m evals.pdf.cases      # writes evals/datasets/pdf/cases.jsonl
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "evals" / "datasets" / "pdf" / "cases.jsonl"

PRODUCTS = {  # backend/app/catalog.py
    "smart-shield-plus": ("SBI Life Smart Shield Plus", "term"), "eshield-insta": ("SBI Life eShield Insta", "term-rop"),
    "smart-platina-plus": ("SBI Life Smart Platina Plus", "savings"), "ewealth-plus": ("SBI Life eWealth Plus", "ulip"),
    "smart-platina-young-achiever": ("SBI Life Smart Platina Young Achiever", "child"),
    "smart-scholar-plus": ("SBI Life Smart Scholar Plus", "child-ulip"),
    "smart-annuity-plus": ("SBI Life Smart Annuity Plus", "annuity"), "retire-smart-plus": ("SBI Life Retire Smart Plus", "pension"),
}

# Which answers matter how much if they are missing or wrong on the PDF.
IDENTITY = ("fullName", "dob", "pan", "nomineeName")          # critical: who is insured and who gets paid
ANSWERS = ("gender", "maritalStatus", "email", "addressLine", "locality", "city", "state", "pincode", "occupation",
           "occupationOther", "annualIncome", "existingCover", "employer", "nomineeRelation", "nomineeDob",
           "appointeeName", "appointeeRelation", "height", "weight", "conditions", "conditionsOther", "alcohol",
           "tobacco")                                               # major: the rest of what the customer declared

BASE_FIELDS: dict[str, str] = {
    "fullName": "Ravi Kumar", "dob": "1994-04-13", "gender": "Male", "maritalStatus": "Married", "pan": "ABCPK1234F",
    "email": "ravi.kumar@example.com", "addressLine": "Flat 12, Shanti Apartments", "locality": "Baner",
    "city": "Pune", "state": "Maharashtra", "pincode": "411045", "occupation": "Salaried", "annualIncome": "1200000",
    "employer": "Acme Tech Pvt Ltd", "nomineeName": "Sunita Kumar", "nomineeRelation": "Spouse", "nomineeDob": "1995-08-21",
    "height": "172", "weight": "70", "conditions": "None", "alcohol": "Occasionally", "tobacco": "No",
}


def app(cid: str, family: str, why: str, *, product: str = "smart-shield-plus", sum_assured: int = 10_000_000,
        term: int = 30, premium: int = 14_500, riders: list[str] | None = None, lang: str = "en",
        fields: dict[str, str] | None = None, drop: tuple[str, ...] = (), version: int = 1,
        confirmed_version: int | None = 1, mobile: str = "9876543210", documents: list[dict] | None = None) -> dict[str, Any]:
    f = copy.deepcopy(BASE_FIELDS)
    f.update(fields or {})
    for k in drop:
        f.pop(k, None)
    name, kind = PRODUCTS[product]
    return {"id": cid, "family": family, "description": why, "application": {
        "id": f"SBL-{cid}", "product_id": product, "product_name": name, "product_kind": kind,
        "sum_assured": sum_assured, "term": term, "premium": premium, "riders": riders or [], "lang": lang,
        "fields": f, "version": version, "confirmed_version": confirmed_version,
        "customer": {"name": f.get("fullName", ""), "dob": f.get("dob", ""), "mobile": mobile},
        "documents": documents or [],
    }}


def build() -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    n = iter(range(1, 1000))

    def add(family: str, why: str, **kw: Any) -> None:
        out.append(app(f"P{next(n):03d}", family, why, **kw))

    # 1. Every product, plain English answers.
    for pid in PRODUCTS:
        add("product", f"clean application for {PRODUCTS[pid][0]}", product=pid,
            sum_assured=500_000 if pid == "smart-annuity-plus" else 2_500_000, premium=60_000)

    # 2. Answers in Indian scripts: the PDF must keep them, not replace them.
    add("script", "name and address typed in Hindi", lang="hi",
        fields={"fullName": "रवि कुमार", "addressLine": "फ्लैट 12, शांति अपार्टमेंट", "locality": "बानेर",
                "nomineeName": "सुनीता कुमार"})
    add("script", "medical condition typed in Hindi under Other", lang="hi",
        fields={"conditions": "अन्य", "conditionsOther": "थायराइड, दवा चल रही है"})
    add("script", "occupation typed in Hindi under Other", lang="hi",
        fields={"occupation": "Other", "occupationOther": "किराने की दुकान चलाते हैं"})
    add("script", "Marathi answers", lang="mr",
        fields={"fullName": "प्रिया देशमुख", "nomineeName": "अमित देशमुख", "nomineeRelation": "Spouse",
                "city": "पुणे"})
    add("script", "Tamil answers", lang="ta",
        fields={"fullName": "கார்த்திக் சுப்ரமணியன்", "nomineeName": "மீனா கார்த்திக்", "city": "சென்னை",
                "state": "Tamil Nadu"})
    add("script", "Hinglish answers in Latin script", lang="hinglish",
        fields={"conditions": "Other", "conditionsOther": "Thoda BP rehta hai, dawai chal rahi hai"})

    # 3. Nominee: a minor needs an appointee.
    add("nominee", "minor nominee with an appointee",
        fields={"nomineeName": "Aarav Kumar", "nomineeRelation": "Son", "nomineeDob": "2016-02-10",
                "appointeeName": "Sunita Kumar", "appointeeRelation": "Parent"})
    add("nominee", "parent as nominee", fields={"nomineeName": "Kamla Devi", "nomineeRelation": "Mother",
                                                   "nomineeDob": "1962-11-05"})

    # 4. Health declaration: tobacco and alcohol answers must be on the form.
    add("health", "tobacco user", fields={"tobacco": "Yes"})
    add("health", "non-smoker who drinks regularly", fields={"alcohol": "Regularly"})
    add("health", "diabetes ticked", fields={"conditions": "Diabetes"})

    # 5. Consent: the PDF carries the version the customer confirmed.
    add("consent", "edited twice, confirmed version 3", version=3, confirmed_version=3)
    add("consent", "confirmed on the first draft", version=1, confirmed_version=1)

    # 6. Money: amounts as Indians write them.
    add("money", "Rs 1.5 crore cover", sum_assured=15_000_000, premium=21_350, fields={"annualIncome": "3000000"})
    add("money", "Rs 25 lakh cover, Rs 8 lakh income", sum_assured=2_500_000, premium=4_820,
        fields={"annualIncome": "800000"})
    add("money", "existing cover declared", fields={"existingCover": "5000000"})

    # 7. Riders.
    add("riders", "accident benefit rider", riders=["SBI Life Accident Benefit Rider"])
    add("riders", "two riders", product="smart-platina-plus", premium=100_000, sum_assured=1_100_000,
        riders=["SBI Life Accident Benefit Rider", "SBI Life Waiver of Premium Rider"])

    # 8. Documents read in the chat.
    add("documents", "PAN and salary slip extracted", documents=[
        {"doc_type": "id", "label": "PAN card", "filename": "pan.jpg", "extracted": [
            {"key": "fullName", "label": "Name", "value": "RAVI KUMAR", "confidence": 0.97},
            {"key": "pan", "label": "PAN", "value": "ABCPK1234F", "confidence": 0.98}]},
        {"doc_type": "income", "label": "Salary slip", "filename": "slip.jpg", "extracted": [
            {"key": "annualIncome", "label": "Annual income (12 x monthly)", "value": "1200000", "confidence": 0.85},
            {"key": "documentPeriod", "label": "Pay period", "value": "2026-11", "confidence": 0.9}]}])
    add("documents", "Form 16 with assessment year", documents=[
        {"doc_type": "income", "label": "Form 16", "filename": "form16.pdf", "extracted": [
            {"key": "annualIncome", "label": "Annual income", "value": "1450000", "confidence": 0.93},
            {"key": "assessmentYear", "label": "Assessment year", "value": "2026-27", "confidence": 0.95}]}],
        fields={"annualIncome": "1450000"})

    # 9. Awkward but valid text.
    add("text", "name with an apostrophe and a hyphen", fields={"fullName": "Anne-Marie D'Souza"})
    add("text", "long address that wraps",
        fields={"addressLine": "House No. 1147/B, Second Floor, Behind Shri Ganesh Temple, Near Old Water Tank, "
                               "Opposite Government Girls Senior Secondary School", "locality": "Shastri Nagar"})
    add("text", "email with a plus sign", fields={"email": "ravi.kumar+sbi@example.com"})
    add("text", "self-employed with a typed occupation", fields={"occupation": "Other",
                                                                  "occupationOther": "Freelance graphic designer"})

    # 10. Private data: mobile masked; no internal labels.
    add("privacy", "mobile number must be masked", mobile="9123456780")
    add("privacy", "married woman, different surname", fields={"fullName": "Neha Sharma Gupta", "gender": "Female"})
    return out


def main() -> None:
    cases = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("".join(json.dumps(c, ensure_ascii=False) + "\n" for c in cases), encoding="utf-8")
    print(f"{len(cases)} cases -> {OUT.relative_to(REPO)}")


if __name__ == "__main__":
    main()
