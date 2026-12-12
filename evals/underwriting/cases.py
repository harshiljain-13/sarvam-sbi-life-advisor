"""Build the underwriting test set: ~150 applications with the outcome the written guideline expects.

The expected outcome does NOT come from the rules engine. Each case states its facts (age, income, conditions,
occupation...) as data, and `expected()` applies the written guideline (guideline.md) to those facts with exact
arithmetic. The same facts are rendered into the application the engine sees (free text in five languages, document
extractions, height and weight), so a disagreement points at either the rules file, the engine's reading of the text,
or a gap in the rules.

    python -m evals.underwriting.cases      # writes evals/datasets/underwriting/cases.jsonl
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from datetime import date, timedelta
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "evals" / "datasets" / "underwriting" / "cases.jsonl"
AS_OF = date(2026, 12, 11)  # every case is assessed as of this date, so ages never drift

# Product entry ages (backend/app/catalog.py, from each product's brochure).
PRODUCTS = {
    "smart-shield-plus": (18, 65), "eshield-insta": (18, 60), "smart-platina-plus": (18, 60), "ewealth-plus": (18, 55),
    "smart-platina-young-achiever": (21, 50), "smart-scholar-plus": (21, 50), "smart-annuity-plus": (30, 80),
    "retire-smart-plus": (18, 65),
}
SEVERITY = {"approve": 0, "refer": 1, "decline": 2}

# The proposal form (apps/chatbot/src/lib/agent/mock-agent.ts) asks medical history as a multi-select with
# None / Diabetes / Blood pressure / Heart condition / Other, and occupation as a select with Other. Ticked options are
# stored as their label in the customer's language (Marathi and Tamil see English labels); only "Other" leads to a
# typed answer. Cancer is not an option, so it is always typed.
FORM_LABEL = {
    "diabetes": {"en": "Diabetes", "hi": "मधुमेह", "hinglish": "Diabetes"},
    "hypertension": {"en": "Blood pressure", "hi": "रक्तचाप", "hinglish": "Blood pressure"},
    "heart": {"en": "Heart condition", "hi": "हृदय रोग", "hinglish": "Heart condition"},
}
FORM_NONE = {"en": "None", "hi": "कोई नहीं", "hinglish": "Koi nahi"}
FORM_OTHER = {"en": "Other", "hi": "अन्य", "hinglish": "Other"}
OCCUPATION_OPTIONS = ("Salaried", "Self-employed", "Business owner", "Homemaker", "Retired")

# How a condition reads when the customer types it under "Other", by language.
CONDITION_TEXT = {
    "diabetes": {"en": "Diabetes", "hi": "मधुमेह", "hinglish": "Sugar ki bimari", "mr": "मधुमेह", "ta": "நீரிழிவு நோய்"},
    "hypertension": {"en": "High blood pressure", "hi": "उच्च रक्तचाप", "hinglish": "BP high rehta hai",
                     "mr": "उच्च रक्तदाब", "ta": "உயர் இரத்த அழுத்தம்"},
    "heart": {"en": "Heart condition", "hi": "हृदय रोग", "hinglish": "Heart ki problem", "mr": "हृदयरोग", "ta": "இதய நோய்"},
    "cancer": {"en": "Cancer (treated 2019)", "hi": "कैंसर", "hinglish": "Cancer ka ilaaj hua tha", "mr": "कर्करोग",
               "ta": "புற்றுநோய்"},
}
NONE_TEXT = {"en": "None", "hi": "कोई नहीं", "hinglish": "Koi nahi", "mr": "काहीही नाही", "ta": "இல்லை"}


@dataclass
class Facts:
    """What is true about the applicant. `expected()` reads only this."""
    product: str = "smart-shield-plus"
    age: int | None = 30
    income_typed: int | None = 1_200_000
    income_doc: int | None = 1_200_000          # None = no income document uploaded
    income_confidence: float = 0.95
    sum_assured: int = 10_000_000
    premium: int = 15_000
    height_cm: float | None = 170
    weight_kg: float | None = 68
    conditions: list[str] = field(default_factory=list)   # diabetes, hypertension, heart, cancer
    hazardous: bool = False
    occupation: str = "Salaried"               # a select option, or typed text under "Other"
    doc_mismatch: bool = False                  # ID document name differs from what the customer typed
    tobacco: bool = False
    lang: str = "en"
    conditions_text: str | None = None          # typed under "Other" instead of ticking options (wording tests)
    typed_conditions: bool = False              # type every condition under "Other" rather than tick it
    income_doc_kind: str = "salary_slip"        # salary_slip | bank_statement | form16 (G-DOC-3)
    income_doc_date: str | None = None          # printed pay month / statement end (YYYY-MM[-DD]) or AY "2026-27"


def typed_condition(f: Facts) -> bool:
    """Whether anything medical is typed under "Other" (as opposed to ticked from the list)."""
    return bool(f.conditions_text) or "cancer" in f.conditions or (f.typed_conditions and bool(f.conditions))


def bmi(f: Facts) -> float | None:
    if not f.height_cm or not f.weight_kg:
        return None
    return round(f.weight_kg / (f.height_cm / 100) ** 2, 1)  # BMI is read to one decimal, as clinics report it


def doc_out_of_date(f: Facts, on: date = AS_OF) -> bool:
    """G-DOC-3, written from the guideline text: slip or statement more than 3 calendar months before the assessment
    month; Form 16 / ITR older than the latest assessment year out on that day (Form 16 is issued by 15 June)."""
    if f.income_doc is None or not f.income_doc_date:
        return False
    if f.income_doc_kind == "form16":
        latest = on.year if (on.month, on.day) >= (6, 15) else on.year - 1
        return int(f.income_doc_date[:4]) < latest
    y, m = int(f.income_doc_date[:4]), int(f.income_doc_date[5:7])
    return (on.year - y) * 12 + (on.month - m) > 3


def expected(f: Facts) -> tuple[str, list[str], list[str]]:
    """Apply the written guideline (guideline.md). Returns outcome, guideline clause ids, and the reasons."""
    hits: list[tuple[str, str, str]] = []
    lo, hi = PRODUCTS[f.product]
    income = f.income_doc if f.income_doc else f.income_typed
    if f.age is None:
        hits.append(("G-MISS", "refer", "date of birth missing"))
    elif f.age < lo or f.age > hi:
        hits.append(("G-AGE", "decline", f"age {f.age} outside {lo}-{hi}"))
    if income:
        multiple = f.sum_assured / income
        if f.age is not None:
            limit, cid = (25, "G-FIN-1A") if f.age < 35 else (20, "G-FIN-1B") if f.age < 45 else (12, "G-FIN-1C")
            if multiple > limit:
                hits.append((cid, "refer", f"cover {multiple:.3f}x income above {limit}x"))
        if f.premium * 100 / income > 30:
            hits.append(("G-FIN-2", "refer", f"premium {f.premium * 100 / income:.3f}% of income above 30%"))
    else:
        hits.append(("G-MISS", "refer", "income missing"))
    if {"diabetes", "hypertension"} & set(f.conditions):
        hits.append(("G-MED-1", "refer", "diabetes or hypertension"))
    if {"heart", "cancer"} & set(f.conditions):
        hits.append(("G-MED-2", "decline", "heart condition or cancer"))
    if typed_condition(f) and not f.conditions:
        hits.append(("G-MED-3", "refer", "another condition typed in: a person reads it"))
    b = bmi(f)
    if b is None:
        hits.append(("G-MISS", "refer", "height or weight missing"))
    elif b > 35 or b < 16:
        hits.append(("G-BMI-2", "decline", f"BMI {b} outside 16-35"))
    elif b >= 32:
        hits.append(("G-BMI-1", "refer", f"BMI {b} in 32-35"))
    if f.hazardous:
        hits.append(("G-OCC", "refer", "hazardous occupation"))
    elif f.occupation not in OCCUPATION_OPTIONS:
        hits.append(("G-OCC-2", "refer", "occupation typed in: a person reads it"))
    if f.sum_assured > 10_000_000:
        hits.append(("G-NML", "refer", "sum assured above Rs 1 crore"))
    typed_vs_doc = (f.income_doc is not None and f.income_typed is not None
                    and abs(f.income_doc - f.income_typed) > 0.10 * max(f.income_typed, 1))
    if f.doc_mismatch or typed_vs_doc:
        hits.append(("G-DOC-1", "refer", "document differs from what the customer entered"))
    if f.income_doc is None or f.income_confidence < 0.75:
        hits.append(("G-DOC-2", "refer", "income proof missing or unclear"))
    if doc_out_of_date(f):
        hits.append(("G-DOC-3", "refer", f"{f.income_doc_kind} dated {f.income_doc_date} is out of date"))
    outcome = "approve"
    for _, o, _ in hits:
        if SEVERITY[o] > SEVERITY[outcome]:
            outcome = o
    ids = sorted({h[0] for h in hits})
    return outcome, ids, [h[2] for h in hits]


# Guideline clause -> engine rule id (default_rules.yaml).
CLAUSE_TO_RULE = {
    "G-AGE": "UW-AGE-01", "G-FIN-1A": "UW-FIN-01A", "G-FIN-1B": "UW-FIN-01B", "G-FIN-1C": "UW-FIN-01C",
    "G-FIN-2": "UW-FIN-02", "G-MED-1": "UW-MED-01", "G-MED-2": "UW-MED-02", "G-BMI-1": "UW-BMI-01",
    "G-BMI-2": "UW-BMI-02", "G-OCC": "UW-OCC-01", "G-NML": "UW-NML-01", "G-DOC-1": "UW-DOC-01", "G-DOC-2": "UW-DOC-02",
    "G-DOC-3": "UW-DOC-03", "G-MISS": "UW-MISS-01", "G-MED-3": "UW-MED-03", "G-OCC-2": "UW-OCC-02",
}


def _dob(age: int | None) -> str:
    if age is None:
        return ""
    d = AS_OF - timedelta(days=100)
    return date(d.year - age, d.month, d.day).isoformat()


def application(f: Facts) -> dict[str, Any]:
    """Render the facts as the backend stores an application (the shape engine.features() reads)."""
    lang = f.lang
    form_lang = lang if lang in FORM_NONE else "en"
    ticked: list[str] = []
    typed: list[str] = []
    if f.conditions_text is not None:
        typed.append(f.conditions_text)
    else:
        for c in f.conditions:
            if c in FORM_LABEL and not f.typed_conditions:
                ticked.append(FORM_LABEL[c][form_lang])
            else:
                typed.append(CONDITION_TEXT[c][lang])
    if typed:
        ticked.append(FORM_OTHER[form_lang])
    fields = {"fullName": "Ravi Kumar", "dob": _dob(f.age), "conditions": ", ".join(ticked) or FORM_NONE[form_lang],
              "tobacco": "yes" if f.tobacco else "no"}
    if typed:
        fields["conditionsOther"] = ", ".join(typed)
    if f.occupation in OCCUPATION_OPTIONS:
        fields["occupation"] = f.occupation
    else:
        fields["occupation"], fields["occupationOther"] = "Other", f.occupation
    if f.income_typed is not None:
        fields["annualIncome"] = str(f.income_typed)
    if f.height_cm is not None:
        fields["height"] = f"{f.height_cm:g}"
    if f.weight_kg is not None:
        fields["weight"] = f"{f.weight_kg:g}"
    docs = [{"doc_type": "id", "extracted": [{"key": "fullName", "label": "Name", "value": "Ravi Kumar",
                                              "confidence": 0.97,
                                              "customer_value": "Ravi Kumaar" if f.doc_mismatch else "Ravi Kumar"}]}]
    if f.income_doc is not None:
        docs.append({"doc_type": "income", "extracted": [{
            "key": "annualIncome", "label": "Annual income", "value": str(f.income_doc),
            "confidence": f.income_confidence,
            "customer_value": str(f.income_typed) if f.income_typed is not None else ""}]})
        if f.income_doc_date:  # the chatbot passes the printed date on (apps/chatbot/.../extract.ts)
            key = "assessmentYear" if f.income_doc_kind == "form16" else "documentPeriod"
            docs[-1]["extracted"].append({"key": key, "label": key, "value": f.income_doc_date, "confidence": 0.95})
    return {"product_id": f.product, "sum_assured": f.sum_assured, "premium": f.premium, "fields": fields,
            "documents": docs}


# --- the cases -----------------------------------------------------------------------------------------------------


def _income(f: Facts, n: int) -> Facts:
    f.income_typed = f.income_doc = n
    return f


def build() -> list[dict[str, Any]]:
    cases: list[tuple[str, str, Facts]] = []

    def add(family: str, why: str, **kw: Any) -> None:
        cases.append((family, why, Facts(**kw)))

    # 1. Clean applicants across products, ages and languages: approve, nothing fires.
    for lang in NONE_TEXT:
        add("clean", f"healthy salaried applicant, answers in {lang}", lang=lang)
    for pid, (lo, hi) in PRODUCTS.items():
        age = max(lo, min(hi, 40))
        add("clean", f"healthy applicant for {pid} at {age}", product=pid, age=age, sum_assured=5_000_000, premium=60_000)
    add("clean", "tobacco user: priced higher, not refused", tobacco=True)

    # 2. Entry age at each product's edges: decline outside the band, approve on the edge.
    for pid, (lo, hi) in PRODUCTS.items():
        for age, why in ((lo - 1, "a year below minimum entry age"), (lo, "exactly minimum entry age"),
                         (hi, "exactly maximum entry age"), (hi + 1, "a year above maximum entry age")):
            add("entry_age", f"{pid}: {why}", product=pid, age=age, sum_assured=1_000_000, premium=40_000)

    # 3. Cover multiple at each age band's limit: just under, exactly at, a hair over, clearly over.
    #    Incomes are chosen so the limit lands at or under Rs 1 crore and the non-medical rule stays out of the way.
    for age, limit, income in ((30, 25, 400_000), (40, 20, 500_000), (50, 12, 800_000)):
        for sa, why in ((limit * income - 100_000, "just under the limit"), (limit * income, "exactly at the limit"),
                        (limit * income + 1_000, "a hair over the limit (Rs 1,000 over)"),
                        (int((limit + 1) * income), "1x over the limit")):
            f = _income(Facts(age=age, sum_assured=sa, premium=20_000), income)
            cases.append(("cover_multiple", f"age {age}, limit {limit}x: {why}", f))
    add("cover_multiple", "age 34 at 22x: under the 25x limit for under-35s",
        age=34, income_typed=400_000, income_doc=400_000, sum_assured=8_800_000, premium=20_000)
    add("cover_multiple", "age 35 at 22x: the 20x limit applies from 35",
        age=35, income_typed=400_000, income_doc=400_000, sum_assured=8_800_000, premium=20_000)
    add("cover_multiple", "age 44 at 15x: under the 20x limit", age=44, income_typed=400_000, income_doc=400_000,
        sum_assured=6_000_000, premium=20_000)
    add("cover_multiple", "age 45 at 15x: the 12x limit applies from 45", age=45, income_typed=400_000,
        income_doc=400_000, sum_assured=6_000_000, premium=20_000)

    # 4. Non-medical limit: Rs 1 crore.
    for sa, why in ((10_000_000, "exactly Rs 1 crore"), (10_000_001, "Rs 1 crore and one rupee"),
                    (15_000_000, "Rs 1.5 crore")):
        add("non_medical_limit", why, sum_assured=sa, income_typed=3_000_000, income_doc=3_000_000)

    # 5. Premium as a share of income: 30% limit.
    for prem, why in ((300_000, "exactly 30%"), (300_400, "30.04%: over the limit by a hair"),
                      (310_000, "31%"), (250_000, "25%")):
        add("premium_ratio", f"premium {why} of a Rs 10 lakh income", product="smart-platina-plus",
            income_typed=1_000_000, income_doc=1_000_000, sum_assured=3_000_000, premium=prem)

    # 6. Medical disclosures in every language: refer for diabetes or BP, decline for heart or cancer.
    for lang in NONE_TEXT:
        for cond in CONDITION_TEXT:
            add("medical", f"{cond} disclosed in {lang}", lang=lang, conditions=[cond])
    add("medical", "diabetes and a heart condition: the worse outcome wins", conditions=["diabetes", "heart"])
    add("medical", "'heartburn' is not a heart condition", conditions_text="Heartburn sometimes")
    add("medical", "kidney stones: not on the guideline's list", conditions_text="Kidney stones (2021)")
    add("medical", "'BP normal hai' is not hypertension", conditions_text="BP normal hai", lang="hinglish")
    add("medical", "'no diabetes' is not a diabetes disclosure", conditions_text="No diabetes, no BP")

    # 7. BMI at each band edge (height 170 cm): <16 decline, 32-35 refer, >35 decline.
    for w, why in ((46.0, "BMI 15.9"), (46.3, "BMI 16.0"), (92.2, "BMI 31.9"), (92.5, "BMI 32.0"),
                   (101.2, "BMI 35.0"), (101.5, "BMI 35.1"), (68, "BMI 23.5")):
        add("bmi", why, weight_kg=w)

    # 8. Occupation, in English and other languages.
    for occ, haz in (("Coal mining supervisor", True), ("Army officer", True), ("Commercial pilot", True),
                     ("Merchant navy engineer", True), ("Deep sea diver", True), ("भारतीय सेना में जवान", True),
                     ("खाण कामगार", True), ("இராணுவ வீரர்", True), ("Software engineer", False),
                     ("Shop owner, sells navy blue uniforms", False), ("Pilot project manager in IT", False)):
        add("occupation", f"occupation '{occ}'", occupation=occ, hazardous=haz)

    # 9. Documents: mismatches, missing or unclear income proof, document income wins over typed income.
    add("documents", "ID document name differs from the typed name", doc_mismatch=True)
    add("documents", "no income document uploaded", income_doc=None)
    add("documents", "income document read with low confidence (0.70)", income_confidence=0.70)
    add("documents", "income document confidence exactly 0.75", income_confidence=0.75)
    add("documents", "typed Rs 12 lakh, salary slip says Rs 6 lakh, cover Rs 1.6 crore: 26.7x on the document income",
        income_typed=1_200_000, income_doc=600_000, sum_assured=16_000_000)
    add("documents", "typed Rs 12 lakh, salary slip says Rs 6 lakh, small cover", income_typed=1_200_000,
        income_doc=600_000, sum_assured=3_000_000)

    # 10. Missing data: the guideline never approves on a gap.
    add("missing_data", "date of birth missing", age=None)
    add("missing_data", "height and weight missing", height_cm=None, weight_kg=None)
    add("missing_data", "weight missing", weight_kg=None)
    add("missing_data", "no typed income and no income document", income_typed=None, income_doc=None)

    # 11. The live-change demo: UW-FIN-01A raised from 25x to 30x should move exactly these from refer to approve
    #     (26x, 28x, 30x) and leave 31x referred. Incomes keep every cover under Rs 1 crore.
    for age in (25, 33):
        for mult in (26, 28, 30, 31):
            add("rule_change", f"age {age} at {mult}x income", age=age, income_typed=300_000, income_doc=300_000,
                sum_assured=300_000 * mult, premium=12_000)

    # 12. More wording and document edges.
    add("occupation", "occupation 'Fauj mein havaldar' (Hinglish for army)", occupation="Fauj mein havaldar",
        hazardous=True, lang="hinglish")
    add("occupation", "occupation 'Pilot, Indian Air Force'", occupation="Pilot, Indian Air Force", hazardous=True)
    add("occupation", "occupation 'Firefighter'", occupation="Firefighter", hazardous=True)
    add("occupation", "occupation 'Bank clerk'", occupation="Bank clerk")
    add("documents", "income document confidence 0.74", income_confidence=0.74)
    add("documents", "income document confidence 0.76", income_confidence=0.76)
    add("medical", "'Sugar control mein hai' (Hinglish for diabetes)", conditions=["diabetes"],
        conditions_text="Sugar control mein hai", lang="hinglish")
    add("medical", "thyroid: not on the guideline's list", conditions_text="Thyroid, on medication")
    add("medical", "asthma: not on the guideline's list", conditions_text="Mild asthma")
    add("clean", "annuity buyer at 75 with a small cover", product="smart-annuity-plus", age=75, sum_assured=500_000,
        premium=100_000)
    add("clean", "parent at 35 buying a child plan", product="smart-platina-young-achiever", age=35,
        sum_assured=2_500_000, premium=100_000)

    # 13. Several rules at once.
    add("combined", "BMI 33 and diabetes: two refers", weight_kg=95.4, conditions=["diabetes"])
    add("combined", "army officer with high BP and cover at 26x", occupation="Army officer", hazardous=True,
        conditions=["hypertension"], sum_assured=31_200_000)
    add("combined", "age 66 with cancer: two declines", age=66, conditions=["cancer"])
    add("combined", "everything at once, written in Hindi", lang="hi", conditions=["diabetes", "heart"],
        occupation="Coal mining supervisor", hazardous=True, weight_kg=102, sum_assured=12_000_000, doc_mismatch=True)

    # 14. Added later. Append new cases here so existing ids never change.
    add("cover_multiple", "age 45 at 21x: only the 45-and-over limit should be named, not the 35-44 one", age=45,
        income_typed=400_000, income_doc=400_000, sum_assured=8_400_000, premium=20_000)  # found by a mutation test

    # 15. Fresh wording, written AFTER the engine fixes of 2026-12-11 and never used to tune them. This is a small
    #     held-out check: if the fixes only memorised the earlier cases, it shows here.
    for text, cond, lang in (("Shugar hai, tablet leta hoon", "diabetes", "hinglish"),
                             ("diabities type 2", "diabetes", "en"),
                             ("दिल की बीमारी, 2020 में स्टेंट", "heart", "hi"),
                             ("हाई बीपी की दवा चलती है", "hypertension", "hi"),
                             ("Sugar nahi hai, BP bhi theek hai", None, "hinglish"),
                             ("Blood pressure under control with medicine", "hypertension", "en")):
        add("fresh_wording", f"conditions written as '{text}'", lang=lang, conditions=[cond] if cond else [],
            conditions_text=text)
    for occ, haz in (("CRPF jawan", True), ("BSF constable", True), ("Indian Navy sailor", True),
                     ("Quarry blasting supervisor", True), ("Construction site engineer", False),
                     ("Airline ground staff (check-in)", False)):
        add("fresh_wording", f"occupation '{occ}'", occupation=occ, hazardous=haz)

    # 16. The same conditions typed under "Other" instead of ticked, in every language.
    for lang in NONE_TEXT:
        for cond in ("diabetes", "hypertension", "heart"):
            add("medical_typed", f"{cond} typed in {lang} instead of ticked", lang=lang, conditions=[cond],
                typed_conditions=True)

    # 17. Document recency (G-DOC-3, added 2026-12-12). Assessed on 11 Dec 2026.
    for kind, when, why in (("salary_slip", "2026-11", "last month's salary slip"),
                            ("salary_slip", "2026-09", "September slip: exactly 3 months, still current"),
                            ("salary_slip", "2026-08", "August slip: 4 months old"),
                            ("salary_slip", "2026-03", "March slip: 8 months old"),
                            ("bank_statement", "2026-11-30", "statement ending 30 Nov"),
                            ("bank_statement", "2026-09-30", "statement ending 30 Sep: exactly 3 months"),
                            ("bank_statement", "2026-08-31", "statement ending 31 Aug: 4 months"),
                            ("form16", "2026-27", "Form 16 for AY 2026-27, the latest"),
                            ("form16", "2025-26", "Form 16 for AY 2025-26: a year behind"),
                            ("form16", "2023-24", "ITR for AY 2023-24: three years behind")):
        add("document_recency", why, income_doc_kind=kind, income_doc_date=when)
    add("document_recency", "8-month-old slip that also shows a lower income than typed", income_doc_kind="salary_slip",
        income_doc_date="2026-03", income_typed=1_200_000, income_doc=900_000)
    add("document_recency", "stale slip with a heart condition: the decline still wins", income_doc_kind="salary_slip",
        income_doc_date="2026-03", conditions=["heart"])

    out = []
    for i, (family, why, f) in enumerate(cases, 1):
        outcome, clauses, reasons = expected(f)
        out.append({
            "id": f"U{i:03d}", "family": family, "description": why, "facts": asdict(f),
            "expected": {"outcome": outcome, "clauses": clauses,
                         "rules": sorted({CLAUSE_TO_RULE[c] for c in clauses if c in CLAUSE_TO_RULE}),
                         "reasons": reasons},
            "application": application(f), "as_of": AS_OF.isoformat(),
        })
    return out


def main() -> None:
    cases = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("".join(json.dumps(c, ensure_ascii=False) + "\n" for c in cases), encoding="utf-8")
    from collections import Counter
    print(f"{len(cases)} cases -> {OUT.relative_to(REPO)}")
    print(dict(Counter(c["family"] for c in cases)))
    print(dict(Counter(c["expected"]["outcome"] for c in cases)))


if __name__ == "__main__":
    main()
