"""uw-assistant checks, on recorded (hand-written) agent replies. No Sarvam calls.

The agent writes a case summary and a draft customer note; code keeps only bullets whose source and figures exist
in the case, never lets a summary recommend a decision, and replaces a note that contradicts the underwriter, names
a rule id, or is in the wrong language with the fixed template.
"""
from types import SimpleNamespace

import pytest

from app.config import get_settings
from app.services import assist, sarvam

CASE = {
    "task": "case summary", "customer_language": "hi", "product": "SBI Life Smart Shield Plus",
    "sum_assured": 15000000, "term_years": 30,
    "fields": {"fullName": "Ravi Kumar", "occupation": "Salaried", "annualIncome": 900000, "conditions": "Diabetes"},
    "features": {"age": 41, "annual_income": 900000, "cover_to_income": 16.7, "premium_to_income_pct": 2.4},
    "engine_verdict": "refer",
    "fired_rules": [{"id": "UW-FIN-01B", "outcome": "refer", "reason": "Cover is 16.7x income, above 15x"},
                    {"id": "UW-MED-01", "outcome": "refer", "reason": "Declared diabetes"}],
    "document_mismatches": [{"key": "dob", "label": "Date of birth", "document": "1985-02-05", "customer": "1985-05-02"}],
}
APP = SimpleNamespace(lang="hi", documents=[SimpleNamespace(extracted=[{"key": "dob", "value": "1985-02-05"},
                                                                       {"key": "fullName", "value": "Ravi Kumar"}])])
GOOD_BULLETS = [
    {"text": "Ravi Kumar, 41, salaried, asking for 15000000 Smart Shield Plus over 30 years.", "source": "field:summary"},
    {"text": "Income 900000; cover is 16.7x income, premium 2.4% of income.", "source": "field:annualIncome"},
    {"text": "Cover multiple is above the 15x limit.", "source": "rule:UW-FIN-01B"},
    {"text": "Customer declared diabetes.", "source": "rule:UW-MED-01"},
    {"text": "Date of birth: document says 1985-02-05, customer typed 1985-05-02.", "source": "document:dob"},
]


def test_good_bullets_are_all_kept():
    kept, dropped = assist.check_bullets(CASE, APP, GOOD_BULLETS)
    assert len(kept) == 5 and dropped == []


@pytest.mark.parametrize("bullet, why", [
    ({"text": "BMI is high.", "source": "rule:UW-BMI-01"}, "rule not fired"),
    ({"text": "Smoker.", "source": "field:smoker"}, "field not in this case"),
    ({"text": "PAN matches.", "source": "document:pan_number"}, "document field not in this case"),
    ({"text": "Income looks fine.", "source": ""}, "no source"),
    ({"text": "Income is 12,00,000 per year.", "source": "field:annualIncome"}, "figure not in the case"),
    ({"text": "Cover is fine; I recommend approving this case.", "source": "rule:UW-FIN-01B"}, "recommends"),
    ({"text": "This application should be declined.", "source": "rule:UW-MED-01"}, "recommends"),
])
def test_bad_bullets_are_dropped(bullet, why):
    kept, dropped = assist.check_bullets(CASE, APP, [bullet])
    assert kept == [] and why in dropped[0]["why"]


def test_indian_digit_grouping_counts_as_the_same_figure():
    kept, _ = assist.check_bullets(CASE, APP, [{"text": "Cover 1,50,00,000 on income 9,00,000.", "source": "field:summary"}])
    assert kept


def test_rule_none_only_when_nothing_fired():
    kept, _ = assist.check_bullets(CASE, APP, [{"text": "No rule fired.", "source": "rule:none"}])
    assert kept == []
    kept, _ = assist.check_bullets({**CASE, "fired_rules": []}, APP, [{"text": "No rule fired.", "source": "rule:none"}])
    assert kept


def test_summary_falls_back_when_too_little_survives():
    fallback = {"bullets": [{"text": "template", "source": "field:summary"}], "questions": ["q"], "suggested_action": "request_info"}
    brief = {"summary": [{"text": "Recommend approval.", "source": "rule:UW-MED-01"},
                         {"text": "BMI 41.", "source": "rule:UW-BMI-02"}], "questions": []}
    out, checks = assist.apply_brief(CASE, APP, "summary", {}, brief, fallback)
    assert out is fallback and checks["fallback"] and len(checks["dropped"]) == 2


def test_summary_keeps_checked_bullets_and_logs_drops():
    brief = {"summary": GOOD_BULLETS + [{"text": "Should be approved.", "source": "rule:UW-MED-01"}],
             "questions": ["Since when has the diabetes been treated?", "I recommend we approve, agree?"]}
    out, checks = assist.apply_brief(CASE, APP, "summary", {}, brief, {"bullets": [], "questions": []})
    assert len(out["bullets"]) == 5 and checks["dropped"][0]["why"] == "recommends a decision"
    assert out["questions"] == ["Since when has the diabetes been treated?"]


NOTES = {
    # (lang, action, note) -> expected failure reason fragment, or None for usable
    ("hi", "approve", "आपका आवेदन स्वीकृत हो गया है। पॉलिसी दस्तावेज़ जल्द भेजा जाएगा।"): None,
    ("hi", "request_info", "कृपया अपनी हाल की मेडिकल रिपोर्ट चैट में भेजें।"): None,
    ("hi", "request_info", "आपका आवेदन स्वीकृत हो गया है, बस रिपोर्ट भेजें।"): "announces a decision",
    ("hi", "approve", "Your application is approved."): "not written in the customer's language",
    ("hi", "reject", "आपका आवेदन UW-FIN-01B के कारण स्वीकृत नहीं हो सका।"): "rule id",
    ("hi", "reject", "बधाई हो, आपका आवेदन स्वीकृत हो गया है।"): "says approved",
    ("mr", "approve", "तुमचा अर्ज मंजूर झाला आहे."): None,
    ("mr", "approve", "तुमचा अर्ज फेटाळला आहे."): "says rejected",
    ("ta", "request_info", "தயவுசெய்து உங்கள் சமீபத்திய மருத்துவ அறிக்கையை அனுப்புங்கள்."): None,
    ("ta", "request_info", "உங்கள் விண்ணப்பம் நிராகரிக்கப்பட்டது."): "announces a decision",
    ("hinglish", "request_info", "Kripya apni recent salary slip chat mein bhejein."): None,
    ("hinglish", "request_info", "Aapka application approve ho gaya hai."): "announces a decision",
    ("en", "request_info", "Please send your latest salary slip. Once we have it, we will review your application."): None,
    ("en", "approve", "We're sorry, your application was declined."): "says rejected",
}


@pytest.mark.parametrize("key", list(NOTES), ids=[f"{k[0]}-{k[1]}-{i}" for i, k in enumerate(NOTES)])
def test_note_checks_in_five_languages(key):
    lang, action, note = key
    why = assist.check_note(note, lang, action)
    exp = NOTES[key]
    assert (why is None) if exp is None else (why and exp in why), why


def test_bad_note_uses_the_template_and_good_note_keeps_english():
    app = SimpleNamespace(lang="hi", documents=[])
    fallback = {"text": "टेम्पलेट", "english": "template", "lang": "hi"}
    out, checks = assist.apply_brief(CASE, app, "draft", {"action": "request_info"},
                                     {"customer_note": "आपका आवेदन स्वीकृत हो गया है।", "customer_note_english": "Approved."}, fallback)
    assert out is fallback and "announces" in checks["fallback"]
    out, checks = assist.apply_brief(CASE, app, "draft", {"action": "request_info"},
                                     {"customer_note": "कृपया अपनी मेडिकल रिपोर्ट भेजें।",
                                      "customer_note_english": "Please send your medical report."}, fallback)
    assert out["text"].startswith("कृपया") and out["english"] == "Please send your medical report." and checks == {}


def test_live_mode_runs_checks_and_audits_drops(client, uw, monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "uw_assist_mode", "sarvam")
    monkeypatch.setattr(s, "sarvam_uw_agent_id", "01TESTAGENT00000000UWTEST")
    replies = iter([
        {"summary": [{"text": "Recommend approval right away.", "source": "rule:UW-XYZ-99"}], "questions": [],
         "customer_note": "", "customer_note_english": ""},
        {"summary": [], "questions": [], "customer_note": "Your application is approved.", "customer_note_english": ""},
    ])
    monkeypatch.setattr(sarvam, "run_structured", lambda agent, text, timeout=90.0: next(replies))
    rows = client.get("/v1/staff/queue", headers=uw).json()["rows"]
    app_id = rows[0]["id"]
    s1 = client.post(f"/v1/staff/applications/{app_id}/ai/summary", headers=uw).json()
    assert s1["agent_version"].endswith("-checked-fallback") and s1["output"]["bullets"]
    assert all("Recommend" not in b["text"] for b in s1["output"]["bullets"])
    dn = client.post(f"/v1/staff/applications/{app_id}/ai/draft-note", headers=uw, json={"action": "request_info",
                                                                                      "items": ["medical_report"]}).json()
    assert dn["agent_version"].endswith("-checked-fallback") and "approved" not in dn["output"]["text"].lower()
