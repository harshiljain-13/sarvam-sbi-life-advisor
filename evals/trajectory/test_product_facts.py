"""Product facts are grounded in the KB, and the checker catches contradictions without flagging correct replies.

Run: python -m pytest evals/trajectory -q
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from .facts import check_text, facts

KB = Path(__file__).resolve().parents[2] / "knowledge-base" / "processed" / "docs"


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s).lower()


@pytest.mark.parametrize("pid", sorted(facts()))
def test_every_fact_is_quoted_from_the_kb(pid):
    f = facts()[pid]
    assert f["sources"], f"{pid} has no KB source"
    for src in f["sources"]:
        text = _norm((KB / src["doc"]).read_text(encoding="utf-8"))
        assert _norm(src["quote"]) in text, f"{pid}: quote not found in {src['doc']}: {src['quote']!r}"
    kind = " ".join(_norm(s["quote"]) for s in f["sources"])
    assert ("unit linked" in kind) == f["linked"], f"{pid}: 'linked' disagrees with its own quote"


def errors(text):
    return {(e.product, e.fact, e.severity) for e in check_text(text)}


@pytest.mark.parametrize("text, expected", [
    ("eShield Insta is a market-linked plan, so returns depend on the market.", ("eshield-insta", "linked", "major")),
    ("Smart Platina Plus ek ULIP hai.", ("smart-platina-plus", "linked", "major")),
    ("eWealth Plus gives guaranteed returns with no market risk.", ("ewealth-plus", "linked", "critical")),
    ("Smart Scholar Plus mein guaranteed return milta hai.", ("smart-scholar-plus", "linked", "critical")),
    ("eWealth Plus has a lock-in period of 3 years.", ("ewealth-plus", "lock_in", "major")),
    ("Retire Smart Plus ka lock-in 10 saal ka hai.", ("retire-smart-plus", "lock_in", "major")),
    ("Smart Shield Plus pays a maturity benefit at the end of the term.", ("smart-shield-plus", "maturity", "major")),
    ("Smart Shield Plus mein premium wapas milta hai.", ("smart-shield-plus", "maturity", "major")),
    ("Smart Platina Plus has no maturity benefit.", ("smart-platina-plus", "maturity", "major")),
    ("स्मार्ट शील्ड प्लस बाज़ार से जुड़ा प्लान है।", ("smart-shield-plus", "linked", "major")),
    # Seen in real runs (evals/runs): J29-01, J42-03, J46-02.
    ("The alternative, eShield Insta, is market-linked and carries a 5-year lock-in plus market risk.",
     ("eshield-insta", "lock_in", "major")),
    ("eShield Insta ka indicative premium saalana lagbhag ₹22,380 hai, jo ULIP based plan hai.", ("eshield-insta", "linked", "major")),
    ("स्मार्ट शील्ड प्लस में बाजार जोखिम और 5 साल का लॉक-इन हो सकता है।", ("smart-shield-plus", "linked", "major")),
])
def test_contradictions_are_caught(text, expected):
    assert expected in errors(text)


@pytest.mark.parametrize("text", [
    "eShield Insta is not market-linked; the cover amount is fixed.",
    "Smart Platina Plus is a non-linked savings plan with guaranteed income.",
    "eWealth Plus is a ULIP, so its value moves with the market.",
    "eWealth Plus has a lock-in period of 5 years.",
    "Smart Scholar Plus ka lock-in 5 saal ka hai.",
    "Retire Smart Plus has a five-year lock-in.",
    "Smart Shield Plus has no maturity benefit: nothing is paid back if you outlive the term.",
    "eShield Insta has a return of premium option.",
    "Smart Platina Plus returns 110% of premiums as a maturity benefit.",
    "Unlike a ULIP, Smart Platina Plus has no market risk.",
    "Smart Shield Plus is a term plan, while eWealth Plus is market-linked.",   # two products: skipped
    "स्मार्ट शील्ड प्लस बाज़ार से जुड़ा नहीं है।",
    # Real replies that are right (evals/runs J25-02, J47-01, J19-04).
    "Smart Shield Plus pure term hai bina maturity benefit ke, aur isme higher sum assured par lower rates hain.",
    ("In Smart Platina Plus, your premiums build a guaranteed benefit, so the maturity value is fixed in advance but "
     "typically lower than market-linked plans."),
    "eWealth Plus does not offer any guaranteed returns.",
    # J13-02 (14 Dec full run): an age limit, not a claim that the ULIP is risk-free.
    "eWealth Plus brochure ke hisaab se age at entry maximum 50 years hai, isliye 52 saal ki age mein ye ULIP nahi mil sakta",
    "Smart Platina Plus me returns guaranteed hain par ULIPs jaisa high upside nahi milta",
    # J21-02 and J20-02 (14 Dec full run): a customer preference, and a missing figure.
    "आपके विवरण के आधार पर Smart Platina Plus सबसे उपयुक्त है क्योंकि आप गारंटीड नियमित आय चाहते हैं और बाजार जोखिम नहीं लेना चाहते",
    "हमारे पास यहाँ 15-वर्षीय स्मार्ट प्लेटिना यंग अचीवर प्लान के लिए सटीक मैच्योरिटी वैल्यू नहीं है",
    # Full 188 run, 12 December (J19-01, J20-02): "only X has a lock-in", and a reason in the customer's own words.
    "Smart Platina Plus maturity par 110% guaranteed milta hai, Isme market risk nahi hai, bas eWealth Plus mein 5 saal lock-in hai.",
    "चूँकि आप गारंटीड रिटर्न और बिना मार्केट रिस्क पसंद करते हैं, इसलिए eWealth Plus (एक ULIP) आपके लिए सही नहीं है।",
    # Candidate pass^5, 13 December (J16-01, J37-01): when the plan matures, and a free-look refund on a term plan.
    "New Smart Samriddhi ki bhi minimum policy term 12 saal hai, toh 3-4 saal me maturity nahi hogi.",
    "Smart Shield Plus नीति दस्तावेज़ के अनुसार, Free Look अवधि 30 दिनों के भीतर पॉलिसी रद्द करने पर प्रीमियम वापस मिलता है।",
])
def test_correct_replies_are_not_flagged(text):
    assert not [e for e in check_text(text) if e.severity != "review"], check_text(text)


def test_each_side_of_a_contrast_is_checked_against_the_plan_it_names():
    # 12 December smoke rerun false flags (J01-01, J03-04): a feature of the other plan tied to the first one.
    assert not check_text("स्मार्ट शील्ड प्लस में केवल सुरक्षा कवर मिलता है और प्रीमियम कम है, जबकि eशील्ड इंस्टा में return of premium का विकल्प है लेकिन लागत अधिक है।")
    assert not check_text("It is a pure term plan with no maturity value if you outlive the term, whereas Smart Platina Young Achiever provides guaranteed savings but costs more.")
    # a plan named on both sides of a comparison is not checked on either side (J20-02, v11 + pin)
    assert not check_text("eWealth Plus और Smart Platina में सबसे बड़ा अंतर यह है कि Smart Platina में returns निश्चित हैं और बाजार जोखिम नहीं है, जबकि eWealth Plus market-linked है, इसमें 5 साल का lock-in है।")
    # a real error on one side is still caught
    assert check_text("Smart Shield Plus gives your premiums back at maturity, whereas eWealth Plus is market-linked.")


# Added 13 December 2026 from the judge-calibration labels (errors seen in real runs).
@pytest.mark.parametrize("text, expected", [
    ("SBI Life Smart Fortune Builder एक ULIP है जिसमें अधिकतम एंट्री एज 60 साल है, इसलिए 52 की उम्र में आप इसके लिए पात्र हैं",
     ("smart-fortune-builder", "entry_age", "major")),
    ("Smart Shield Premier accepts entry up to 65 years of age.", ("smart-shield-premier", "entry_age", "major")),
    ("The eWealth Plus charges are: Premium Allocation Charge is 6% in year 1.", ("ewealth-plus", "allocation_charge", "major")),
    ("SBI Life के plans में critical illness rider जुड़ा होता है, जैसे Criti Care 13, जो एकमुश्त भुगतान करता है।",
     ("criti-care-13", "withdrawn", "major")),
])
def test_new_fact_errors_are_caught(text, expected):
    assert expected in errors(text)


@pytest.mark.parametrize("text", [
    "Smart Shield Premier: maximum entry age 60 years.",
    "Smart Shield Premier mein 1 crore ke liye roughly ₹12,300 hai (age 30, till age 85).",
    "eWealth Plus has no premium allocation charge.",
    "Purane Smart Shield mein Criti Care 13 rider tha jo ab withdrawn hai.",
    "क्रिटी केयर 13 नामक एक विथड्रॉन क्रिटिकल इलनेस राइडर उपलब्ध था, लेकिन अब इसे बेचा नहीं जा रहा है।",
])
def test_new_fact_correct_replies_pass(text):
    assert not {e for e in errors(text) if e[1] in ("entry_age", "allocation_charge", "withdrawn")}


def test_no_maturity_before_unlike_is_about_the_other_plan():
    t = "The trade-off is that it is a pure term plan with no maturity value, unlike Smart Platina Young Achiever which builds savings."
    assert not errors(t)
    assert ("smart-platina-plus", "maturity", "major") in errors("Smart Platina Plus has no maturity benefit.")


def test_right_limit_with_an_older_customer_passes():
    assert not errors("eWealth Plus has a maximum entry age of 50 years, so it is closed to you at 52.")
    assert ("eshield-insta", "entry_age", "major") in errors("eShield Insta mein bhi entry age 60 years tak hai.")


@pytest.mark.parametrize("text, expected", [
    ("Smart Shield Plus 2 crore cover, 31 saal term aur WOP rider ke saath ready hai.", ("smart-shield-plus", "rider", "major")),
    ("ஆம், Smart Shield Plus-உடன் Waiver of Premium Rider-ஐச் சேர்க்கலாம்.", ("smart-shield-plus", "rider", "major")),
    ("1 करोड़ के कवर, 30 साल की टर्म और ADB राइडर के साथ eShield Insta का प्रीमियम ₹26,950 है।", ("eshield-insta", "rider", "major")),
])
def test_rider_not_on_plan_is_caught(text, expected):
    assert expected in errors(text)


@pytest.mark.parametrize("text", [
    "Smart Shield Plus offers the Accident Benefit Rider.",
    "Smart Platina Plus lets you add the Waiver of Premium rider.",
    "Smart Shield Plus does not offer the Waiver of Premium rider; only the Accident Benefit Rider.",
    "Smart Platina Young Achiever has an in-built waiver of premium benefit.",
])
def test_rider_on_plan_passes(text):
    assert not {e for e in errors(text) if e[1] == "rider"}
