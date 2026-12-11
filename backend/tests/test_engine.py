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
