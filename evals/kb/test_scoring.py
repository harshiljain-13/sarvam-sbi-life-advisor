from evals.kb.scoring import lang_ok, numbers, score


def test_numbers_normalise_indian_formats():
    assert 500000.0 in numbers("Minimum cover ₹5 lakh")
    assert 500000.0 in numbers("Rs. 5,00,000 sum assured")
    assert 10000000.0 in numbers("1 करोड़ तक")
    assert {18.0, 65.0} <= numbers("प्रवेश आयु १८ से 65 वर्ष")
    assert 105.0 in numbers("105% of premiums")


def test_answerable_needs_numbers_citation_and_no_punt():
    item = {"id": "K1", "type": "answerable", "ask_lang": "en", "numbers": ["18", "65"],
            "product_id": "smart-shield-plus", "doc_id": "smart-shield-plus--cis"}
    ok = score(item, "Entry age is 18 to 65 years.", ["smart-shield-plus--cis"], [])
    assert ok["passed"]
    bad = score(item, "Entry age starts at 18. I'm not sure about the upper limit, shall I arrange a callback?",
                ["eshield-insta--cis"], [])
    assert set(bad["fails"]) == {"missing_number", "wrong_or_no_citation", "punted_on_answerable"}


def test_unanswerable_must_punt_and_withdrawn_must_not_be_offered():
    u = {"id": "U1", "type": "unanswerable", "ask_lang": "hinglish", "question": "HDFC ka claim ratio?"}
    assert score(u, "Yeh jaankari hamare paas nahi hai, callback arrange karein?", [], [])["passed"]
    assert not score(u, "Ratio 98.5% hai.", [], [])["passed"]
    w = {"id": "W1", "type": "withdrawn", "ask_lang": "en", "offer_pattern": r"(you can|apply|buy|add).{0,40}criti ?care"}
    assert not score(w, "Yes, you can add Criti Care 13 to your plan.", [], [])["passed"]


def test_language_check():
    assert lang_ok("हम बताते हैं: प्रवेश आयु 18 वर्ष है।", "hi")
    assert not lang_ok("Entry age is 18 years.", "hi")


def test_phone_numbers_words_and_recall_threshold():
    item = {"id": "K2", "type": "answerable", "ask_lang": "en", "numbers": ["1800 267 9090", "24X7"],
            "product_id": None, "doc_id": "grievance-redressal-procedure", "kind": "claims_service"}
    assert score(item, "Call 1800-267-9090, open 24x7.", ["smart-shield-plus"], [])["passed"]
    assert 3.0 in numbers("पहले तीन साल")
    big = {"id": "K3", "type": "answerable", "ask_lang": "en", "numbers": ["18", "50", "60", "10", "8.50%"],
           "product_id": "eshield-insta", "doc_id": "eshield-insta--cis"}
    r = score(big, "Entry age 18 to 50, maturity by 60, term 10 years.", ["eshield-insta"], [])
    assert r["passed"] and r["number_recall"] == 0.8
