from datetime import date

import pytest

from app.underwriting import engine


@pytest.fixture(scope="module")
def rules():
    return engine.load_rules(engine.default_rules_text())


def app(**kw):
    fields = {"dob": "1992-04-10", "annualIncome": "1200000", "height": "170", "weight": "68", "conditions": "None",
              "occupation": "Salaried"}
    fields.update(kw.pop("fields", {}))
    docs = kw.pop("documents", [{"doc_type": "income", "extracted": [
        {"key": "annualIncome", "label": "Annual income", "value": fields["annualIncome"], "confidence": 0.9}]}])
    return {"product_id": "smart-shield-plus", "sum_assured": 5000000, "premium": 9000, "fields": fields,
            "documents": docs, **kw}


def fired(a):
    return {t["id"] for t in a.fired}


def test_clean_case_approves(rules):
    a = engine.assess(app(), rules)
    assert a.verdict == "approve" and not a.fired


@pytest.mark.parametrize("overrides,rule,verdict", [
    ({"sum_assured": 40000000}, "UW-FIN-01A", "refer"),
    ({"premium": 400000}, "UW-FIN-02", "refer"),
    ({"fields": {"conditions": "Diabetes"}}, "UW-MED-01", "refer"),
    ({"fields": {"conditions": "मधुमेह"}}, "UW-MED-01", "refer"),
    ({"fields": {"conditions": "Heart condition"}}, "UW-MED-02", "decline"),
    ({"fields": {"weight": "96"}}, "UW-BMI-01", "refer"),
    ({"fields": {"weight": "110"}}, "UW-BMI-02", "decline"),
    ({"fields": {"occupation": "Other", "occupationOther": "Coal mining supervisor"}}, "UW-OCC-01", "refer"),
    ({"sum_assured": 12000000, "fields": {"annualIncome": "3000000"}}, "UW-NML-01", "refer"),
    ({"documents": []}, "UW-DOC-02", "refer"),
    ({"product_id": "ewealth-plus", "fields": {"dob": "1960-01-01"}}, "UW-AGE-01", "decline"),
])
def test_each_rule_fires(rules, overrides, rule, verdict):
    a = engine.assess(app(**overrides), rules)
    assert rule in fired(a)
    assert a.verdict == verdict


def test_document_mismatch_refers(rules):
    docs = [{"doc_type": "income", "extracted": [{"key": "annualIncome", "label": "Annual income", "value": "800000",
                                                  "confidence": 0.9, "customer_value": "1200000"}]}]
    a = engine.assess(app(documents=docs), rules)
    assert "UW-DOC-01" in fired(a)
    # Document income wins over what was typed.
    assert a.features["annual_income"] == 800000


@pytest.mark.parametrize("key,typed,read,fires", [
    ("annualIncome", "2500000", "2499600", False),   # live run 12 Dec: round 25 lakh vs 12 x 2,08,300
    ("annualIncome", "1000000", "910000", False),    # 9% apart
    ("annualIncome", "1000000", "880000", True),     # 12% apart
    ("fullName", "Imran Sheikh", "IMRAN SHEIKH", False),
    ("fullName", "Ravi Kumar", "Ravi Kumaar", True),
])
def test_document_mismatch_tolerance(rules, key, typed, read, fires):
    docs = [{"doc_type": "income", "extracted": [{"key": key, "label": key, "value": read, "confidence": 0.9,
                                                  "customer_value": typed}]}]
    assert ("UW-DOC-01" in fired(engine.assess(app(documents=docs), rules))) is fires


def test_worst_outcome_wins_and_is_first(rules):
    a = engine.assess(app(fields={"conditions": "Diabetes, Heart condition"}), rules)
    assert a.verdict == "decline"
    assert a.trace[0]["id"] == "UW-MED-02"


def test_reason_is_filled_in(rules):
    a = engine.assess(app(sum_assured=40000000), rules)
    t = next(t for t in a.fired if t["id"] == "UW-FIN-01A")
    assert "33.3x" in t["reason"] and t["reason_hi"]


def test_disabled_rule_is_skipped(rules):
    import copy
    r = copy.deepcopy(rules)
    for x in r["rules"]:
        if x["id"] == "UW-MED-01":
            x["enabled"] = False
    assert engine.assess(app(fields={"conditions": "Diabetes"}), r).verdict == "approve"


def test_validation_reports_problems():
    with pytest.raises(engine.RuleSetError) as e:
        engine.load_rules("rules:\n  - id: X\n    outcome: maybe\n    conditions: [{field: nope, op: '>', value: 1}]\n")
    text = " ".join(e.value.problems)
    assert "outcome" in text and "unknown field" in text and "reason" in text


# Fixes found by the underwriting eval (evals/underwriting, 2026-12-11).

def test_limits_compare_exact_values_not_rounded(rules):
    # 12.001x income at 50: rounds to 12.0 for display but is over the 12x limit.
    a = engine.assess(app(sum_assured=9_601_000, fields={"dob": "1975-06-01", "annualIncome": "800000"},
                          documents=[{"doc_type": "income", "extracted": [
                              {"key": "annualIncome", "label": "Annual income", "value": "800000", "confidence": 0.9}]}]),
                      rules)
    assert "UW-FIN-01C" in fired(a)
    assert a.features["cover_to_income"] == 12.0  # display value unchanged


@pytest.mark.parametrize("text", ["நீரிழிவு நோய்", "डायबिटीज", "Sugar ki bimari"])
def test_diabetes_in_other_languages(rules, text):
    assert "UW-MED-01" in fired(engine.assess(app(fields={"conditions": "Other", "conditionsOther": text}), rules))


@pytest.mark.parametrize("text", ["BP normal hai", "No diabetes, no BP", "sugar nahi hai"])
def test_denials_are_not_disclosures(rules, text):
    a = engine.assess(app(fields={"conditions": "Other", "conditionsOther": text}), rules)
    assert "UW-MED-01" not in fired(a)
    assert "UW-MED-03" in fired(a)  # still typed text, so a person reads it


@pytest.mark.parametrize("occ, rule", [("भारतीय सेना में जवान", "UW-OCC-01"), ("खाण कामगार", "UW-OCC-01"),
                                       ("இராணுவ வீரர்", "UW-OCC-01"), ("Fauj mein havaldar", "UW-OCC-01"),
                                       ("Shop owner, sells navy blue uniforms", "UW-OCC-02"),
                                       ("Pilot project manager in IT", "UW-OCC-02")])
def test_typed_occupations(rules, occ, rule):
    a = engine.assess(app(fields={"occupation": "Other", "occupationOther": occ}), rules)
    assert fired(a) == {rule}


@pytest.mark.parametrize("fields", [{"dob": ""}, {"height": ""}, {"weight": ""}])
def test_missing_data_never_approves(rules, fields):
    a = engine.assess(app(fields=fields), rules)
    assert "UW-MISS-01" in fired(a) and a.verdict == "refer"


def test_ticked_options_need_no_human_read(rules):
    a = engine.assess(app(fields={"conditions": "None", "occupation": "Salaried"}), rules)
    assert a.verdict == "approve" and not fired(a)


def _income_doc(extra):
    return [{"doc_type": "income", "extracted": [
        {"key": "annualIncome", "label": "Annual income", "value": "1200000", "confidence": 0.9}, *extra]}]


@pytest.mark.parametrize("key,value,on,fires", [
    ("documentPeriod", "2026-11", date(2026, 12, 11), False),     # last month's slip
    ("documentPeriod", "2026-09", date(2026, 12, 11), False),     # exactly 3 months: still current
    ("documentPeriod", "2026-08", date(2026, 12, 11), True),      # 4 months
    ("documentPeriod", "2026-03-31", date(2026, 12, 11), True),   # statement ending in March
    ("documentPeriod", "garbled", date(2026, 12, 11), False),     # unreadable date never fires the rule
    ("assessmentYear", "2026-27", date(2026, 12, 11), False),
    ("assessmentYear", "2025-26", date(2026, 12, 11), True),
    ("assessmentYear", "2025-26", date(2026, 6, 14), False),     # before 15 June the 2026-27 Form 16 isn't out yet
    ("assessmentYear", "2025-26", date(2026, 6, 15), True),
])
def test_out_of_date_income_proof_refers(rules, key, value, on, fires):
    a = engine.assess(app(documents=_income_doc([{"key": key, "label": key, "value": value, "confidence": 0.9}])),
                      rules, on)
    assert ("UW-DOC-03" in fired(a)) is fires
    assert a.verdict == ("refer" if fires else "approve")
    if fires:
        t = next(t for t in a.fired if t["id"] == "UW-DOC-03")
        assert "out of date" in t["reason"] and "-" not in t["reason"].split("(")[1][:3]
