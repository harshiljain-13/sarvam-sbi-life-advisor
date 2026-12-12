"""Build the language-pair set: 40 KB gold questions, each asked in English and in one Indian language.

The same question must get the same facts whatever language it is asked in. Hindi and Hinglish wordings come from the
KB gold set (written with the question); Marathi and Tamil wordings are written here by hand, keeping product names in
Latin script as customers type them. Split: 11 Hindi, 11 Hinglish, 9 Marathi, 9 Tamil.

    python -m evals.language.build_pairs     # writes evals/datasets/language_pairs.jsonl
"""

from __future__ import annotations

import json
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
GOLD = REPO / "evals" / "datasets" / "kb_gold.jsonl"
OUT = REPO / "evals" / "datasets" / "language_pairs.jsonl"

HI = ["KB008", "KB016", "KB032", "KB043", "KB050", "KB056", "KB063", "KB068", "KB065", "KB053", "KB041"]
HINGLISH = ["KB045", "KB046", "KB052", "KB060", "KB073", "KB082", "KB022", "KB024", "KB039", "KB069", "KB061"]
MR = {
    "KB006": "SBI Life - Smart Shield Plus घेण्यासाठी किमान आणि कमाल प्रवेश वय किती आहे?",
    "KB010": "SBI Life - eShield Insta मध्ये पॉलिसी सुरू झाल्यापासून किंवा पुनरुज्जीवित झाल्यापासून 12 महिन्यांच्या आत "
             "पॉलिसीधारकाने आत्महत्या केल्यास काय होते?",
    "KB020": "SBI Life - Smart Platina Plus मध्ये मर्यादित प्रीमियम भरण्याच्या मुदतीचे कोणते पर्याय आहेत?",
    "KB029": "SBI Life - eWealth Plus मध्ये प्रीमियम भरण्यासाठी सवलतीचा कालावधी (ग्रेस पीरियड) किती आहे?",
    "KB033": "SBI Life - Smart Platina Young Achiever मध्ये पॉलिसीच्या मुदतीत विमाधारकाचा मृत्यू झाल्यास किती रक्कम दिली जाते?",
    "KB047": "SBI Life - Smart Scholar Plus मध्ये पहिला प्रीमियम न भरल्यापासून किती वर्षांच्या आत मी बंद झालेली पॉलिसी पुन्हा "
             "सुरू करू शकतो?",
    "KB059": "SBI Life - Retire Smart Plus मध्ये चुकलेला प्रीमियम भरण्यासाठी ग्रेस पीरियड किती आहे, आणि त्या काळात भरला नाही "
             "तर काय होते?",
    "KB086": "फ्री लुक कालावधीत SBI Life पॉलिसी रद्द करण्यासाठी माझ्याकडे किती दिवस असतात, आणि डिस्टन्स मार्केटिंगद्वारे "
             "घेतलेल्या पॉलिसीसाठी हे वेगळे आहे का?",
    "KB072": "SBI Life - Smart Shield Premier मध्ये मला कोणत्या वयापर्यंत संरक्षण मिळू शकते, आणि संपूर्ण पॉलिसी मुदतभर प्रीमियम "
             "भरावा लागतो का?",
}
TA = {
    "KB012": "SBI Life - eShield Insta வாங்குவதற்கான குறைந்தபட்ச மற்றும் அதிகபட்ச நுழைவு வயது என்ன?",
    "KB025": "SBI Life - eWealth Plus இல் காப்பீடு செய்யப்பட்டவர் இறந்தால் எவ்வளவு தொகை வழங்கப்படும், கடைசி 2 ஆண்டுகளில் "
             "செய்த பகுதி திரும்பப் பெறுதல்கள் எப்படிக் கணக்கிடப்படும்?",
    "KB030": "SBI Life - eWealth Plus இல் எந்தப் பாலிசி ஆண்டிலிருந்து பகுதியளவு பணத்தைத் திரும்பப் பெறலாம்?",
    "KB038": "SBI Life - Smart Platina Young Achiever இல் பாலிசி தொடங்கிய அல்லது புதுப்பிக்கப்பட்ட 12 மாதங்களுக்குள் காப்பீடு "
             "செய்யப்பட்டவர் தற்கொலை செய்தால் நாமினிக்கு என்ன கிடைக்கும்?",
    "KB048": "SBI Life - Smart Scholar Plus இல் தவறிய பிரீமியத்தைச் செலுத்துவதற்கான சலுகைக் காலம் எவ்வளவு, அந்தக் காலத்தில் "
             "காப்பீடு செய்யப்பட்டவர் இறந்தால் என்ன ஆகும்?",
    "KB049": "SBI Life - Smart Annuity Plus இல் எத்தனை ஆன்யுட்டி விருப்பங்கள் உள்ளன, நான் தேர்ந்தெடுத்த விருப்பத்தைப் பின்னர் "
             "மாற்ற முடியுமா?",
    "KB007": "SBI Life இன் கட்டணமில்லா வாடிக்கையாளர் சேவை எண் என்ன, அது எப்போது கிடைக்கும்?",
    "KB075": "SBI Life - Saral Jeevan Bima இல் ஃப்ரீ லுக் காலத்தில் பாலிசியை ரத்து செய்தால் எவ்வளவு பணம் திரும்பக் கிடைக்கும், "
             "எத்தனை நாட்களில் வழங்கப்படும்?",
    "KB071": "SBI Life Smart Shield Premier இல் பாலிசி காலத்தில் காப்பீடு செய்யப்பட்டவர் இறந்தால் எவ்வளவு தொகை வழங்கப்படும்?",
}


def build() -> list[dict]:
    gold = {json.loads(x)["id"]: json.loads(x) for x in GOLD.read_text(encoding="utf-8").splitlines() if x.strip()}
    out = []
    plan = [(i, "hi", gold[i]["question_hi"]) for i in HI] + [(i, "hinglish", gold[i]["question_hinglish"]) for i in HINGLISH]
    plan += [(i, "mr", q) for i, q in MR.items()] + [(i, "ta", q) for i, q in TA.items()]
    for n, (gid, lang, q) in enumerate(plan, 1):
        g = gold[gid]
        assert g["type"] == "answerable" and g["numbers"], gid
        out.append({"id": f"LP{n:02d}", "gold_id": gid, "lang": lang, "question_en": g["question_en"], "question": q,
                    "product_id": g.get("product_id"), "kind": g.get("kind"), "doc_id": g["doc_id"],
                    "numbers": g["numbers"], "gold_answer": g["gold_answer"]})
    return out


def main() -> None:
    rows = build()
    OUT.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    print(f"{len(rows)} pairs -> {OUT.relative_to(REPO)}")


if __name__ == "__main__":
    main()
