"""Customer-facing message templates in the five chat languages.

The underwriter can edit the drafted text before sending; these are the defaults and the
fallback when AI assist is off. Internal notes are never put in a customer message.
"""

LANGS = ("en", "hi", "hinglish", "mr", "ta")

REJECT_REASONS: dict[str, dict[str, str]] = {
    "cover_vs_income": {
        "en": "the cover asked for is high compared with the income we could verify",
        "hi": "माँगा गया कवर सत्यापित आय की तुलना में अधिक है",
        "hinglish": "maanga gaya cover verified income ke mukable zyada hai",
        "mr": "मागितलेले कवर पडताळलेल्या उत्पन्नाच्या तुलनेत जास्त आहे",
        "ta": "கேட்ட காப்பீட்டுத் தொகை சரிபார்த்த வருமானத்துடன் ஒப்பிடும்போது அதிகம்",
    },
    "medical_history": {
        "en": "of the medical history shared in the application",
        "hi": "आवेदन में बताई गई स्वास्थ्य जानकारी के कारण",
        "hinglish": "application mein batayi gayi health history ki wajah se",
        "mr": "अर्जात दिलेल्या आरोग्य माहितीमुळे",
        "ta": "விண்ணப்பத்தில் பகிரப்பட்ட மருத்துவ வரலாற்றின் காரணமாக",
    },
    "age_outside_band": {
        "en": "the age is outside what this plan allows",
        "hi": "आयु इस प्लान की सीमा से बाहर है",
        "hinglish": "age is plan ki seema se bahar hai",
        "mr": "वय या प्लॅनच्या मर्यादेबाहेर आहे",
        "ta": "வயது இந்தத் திட்டத்தின் வரம்புக்கு வெளியே உள்ளது",
    },
    "documents": {
        "en": "we could not verify the documents shared",
        "hi": "साझा किए गए दस्तावेज़ सत्यापित नहीं हो सके",
        "hinglish": "share kiye gaye documents verify nahi ho paaye",
        "mr": "दिलेली कागदपत्रे पडताळता आली नाहीत",
        "ta": "பகிரப்பட்ட ஆவணங்களைச் சரிபார்க்க முடியவில்லை",
    },
    "occupation": {
        "en": "of the risk linked to the occupation",
        "hi": "व्यवसाय से जुड़े जोखिम के कारण",
        "hinglish": "occupation se jude risk ki wajah se",
        "mr": "व्यवसायाशी संबंधित जोखमीमुळे",
        "ta": "தொழிலுடன் தொடர்புடைய அபாயத்தின் காரணமாக",
    },
    "other": {
        "en": "it does not meet the underwriting guidelines for this plan",
        "hi": "यह इस प्लान के अंडरराइटिंग दिशानिर्देशों पर खरा नहीं उतरता",
        "hinglish": "yeh is plan ki underwriting guidelines ko meet nahi karta",
        "mr": "हे या प्लॅनच्या अंडररायटिंग नियमांमध्ये बसत नाही",
        "ta": "இது இந்தத் திட்டத்தின் அண்டர்ரைட்டிங் வழிகாட்டுதல்களுக்குப் பொருந்தவில்லை",
    },
}

REJECT_REASON_LABELS = {
    "cover_vs_income": "Cover too high for verified income",
    "medical_history": "Medical history",
    "age_outside_band": "Age outside entry band",
    "documents": "Documents could not be verified",
    "occupation": "Occupation risk",
    "other": "Other guideline",
}

INFO_ITEMS: dict[str, dict[str, str]] = {
    "income_proof": {"en": "a recent income proof (salary slip or ITR)", "hi": "हाल का आय प्रमाण (वेतन पर्ची या ITR)",
                     "hinglish": "recent income proof (salary slip ya ITR)", "mr": "अलीकडील उत्पन्नाचा पुरावा (पगार स्लिप किंवा ITR)",
                     "ta": "சமீபத்திய வருமானச் சான்று (சம்பளச் சீட்டு அல்லது ITR)"},
    "id_proof": {"en": "a clear photo ID", "hi": "साफ़ फ़ोटो ID", "hinglish": "saaf photo ID", "mr": "स्पष्ट फोटो ओळखपत्र",
                 "ta": "தெளிவான புகைப்பட அடையாள அட்டை"},
    "medical_report": {"en": "your latest medical report", "hi": "आपकी नवीनतम मेडिकल रिपोर्ट", "hinglish": "aapki latest medical report",
                       "mr": "तुमचा अलीकडील वैद्यकीय अहवाल", "ta": "உங்கள் சமீபத்திய மருத்துவ அறிக்கை"},
    "clarification": {"en": "a short clarification", "hi": "एक छोटा स्पष्टीकरण", "hinglish": "ek chhota clarification",
                      "mr": "थोडे स्पष्टीकरण", "ta": "ஒரு சிறிய விளக்கம்"},
}
INFO_ITEM_LABELS = {"income_proof": "Income proof", "id_proof": "ID proof", "medical_report": "Medical report",
                    "clarification": "Clarification"}


def _l(lang: str) -> str:
    return lang if lang in LANGS else "en"


def approved(lang: str, app_id: str, product: str, cover: float | None = None) -> str:
    c = f" ({fmt_amount(cover)})" if cover else ""
    return {
        "en": f"Good news! Your application {app_id} for {product}{c} is approved. Next, pay the first premium to start your cover. Your policy document will follow by email.",
        "hi": f"खुशख़बरी! {product}{c} के लिए आपका आवेदन {app_id} स्वीकृत हो गया है। कवर शुरू करने के लिए पहला प्रीमियम भरें। पॉलिसी दस्तावेज़ ईमेल पर आएगा।",
        "hinglish": f"Khushkhabri! {product}{c} ke liye aapki application {app_id} approve ho gayi hai. Cover shuru karne ke liye pehla premium bhariye. Policy document email par aayega.",
        "mr": f"आनंदाची बातमी! {product}{c} साठी तुमचा अर्ज {app_id} मंजूर झाला आहे. कवर सुरू करण्यासाठी पहिला हप्ता भरा. पॉलिसी दस्तऐवज ईमेलवर येईल.",
        "ta": f"நல்ல செய்தி! {product}{c} க்கான உங்கள் விண்ணப்பம் {app_id} அங்கீகரிக்கப்பட்டது. காப்பீட்டைத் தொடங்க முதல் பிரீமியத்தைச் செலுத்துங்கள். பாலிசி ஆவணம் மின்னஞ்சலில் வரும்.",
    }[_l(lang)]


def rejected(lang: str, app_id: str, product: str, reason_code: str) -> str:
    why = REJECT_REASONS.get(reason_code, REJECT_REASONS["other"])[_l(lang)]
    return {
        "en": f"We're sorry. Your application {app_id} for {product} could not be approved because {why}. An advisor can talk you through other options, such as a lower cover.",
        "hi": f"हमें खेद है। {product} के लिए आपका आवेदन {app_id} स्वीकृत नहीं हो सका, क्योंकि {why}। सलाहकार आपको दूसरे विकल्प, जैसे कम कवर, समझा सकते हैं।",
        "hinglish": f"Humein afsos hai. {product} ke liye aapki application {app_id} approve nahi ho payi, kyunki {why}. Advisor aapko doosre options, jaise kam cover, samjha sakte hain.",
        "mr": f"क्षमस्व. {product} साठी तुमचा अर्ज {app_id} मंजूर होऊ शकला नाही, कारण {why}. सल्लागार तुम्हाला इतर पर्याय, जसे कमी कवर, समजावून सांगू शकतात.",
        "ta": f"மன்னிக்கவும். {product} க்கான உங்கள் விண்ணப்பம் {app_id} அங்கீகரிக்கப்படவில்லை, ஏனெனில் {why}. குறைந்த காப்பீடு போன்ற பிற வாய்ப்புகளை ஆலோசகர் விளக்குவார்.",
    }[_l(lang)]


def info_requested(lang: str, app_id: str, items: list[str], ask: str = "") -> str:
    L = _l(lang)
    need = ", ".join(INFO_ITEMS[i][L] for i in items if i in INFO_ITEMS) or INFO_ITEMS["clarification"][L]
    base = {
        "en": f"Your application {app_id} is almost there. Our underwriter needs {need}. You can share it right here in this chat.",
        "hi": f"आपका आवेदन {app_id} लगभग पूरा है। हमारे अंडरराइटर को {need} चाहिए। आप इसे यहीं चैट में भेज सकते हैं।",
        "hinglish": f"Aapki application {app_id} lagbhag ho gayi hai. Hamare underwriter ko {need} chahiye. Aap ise yahin chat mein bhej sakte hain.",
        "mr": f"तुमचा अर्ज {app_id} जवळपास पूर्ण आहे. आमच्या अंडररायटरला {need} हवे आहे. तुम्ही ते इथेच चॅटमध्ये पाठवू शकता.",
        "ta": f"உங்கள் விண்ணப்பம் {app_id} கிட்டத்தட்ட முடிந்தது. எங்கள் அண்டர்ரைட்டருக்கு {need} தேவை. இதை இந்த அரட்டையிலேயே பகிரலாம்.",
    }[L]
    return f"{base} {ask}".strip()


def _grouped(n: float) -> str:
    """Indian digit grouping: 149690 -> 1,49,690."""
    digits = str(int(n))
    head, tail = digits[:-3], digits[-3:]
    while len(head) > 2:
        tail, head = f"{head[-2:]},{tail}", head[:-2]
    return f"{head + ',' if head else ''}{tail}"


def fmt_amount(n: float) -> str:
    return f"₹{n / 1e7:g} crore" if n >= 1e7 else f"₹{n / 1e5:g} lakh" if n >= 1e5 else f"₹{_grouped(n)}"


def counter_offer(lang: str, app_id: str, old_sa: float, sa: float, premium: float) -> str:
    """Offer a lower cover the rules allow. The customer accepts in chat; the underwriter then approves."""
    o, n, p = fmt_amount(old_sa), fmt_amount(sa), f"₹{_grouped(premium)}"
    return {
        "en": f"Your application {app_id} can be approved for a cover of {n} at about {p} a year, instead of {o}. Tap Accept or Decline here, or ask us about it first.",
        "hi": f"आपका आवेदन {app_id} {o} की जगह {n} के कवर पर, लगभग {p} सालाना प्रीमियम के साथ, स्वीकृत हो सकता है। यहीं स्वीकार या अस्वीकार करें, या पहले हमसे इसके बारे में पूछें।",
        "hinglish": f"Aapki application {app_id} {o} ki jagah {n} cover par, lagbhag {p} saalana premium ke saath, approve ho sakti hai. Yahin Accept ya Decline kijiye, ya pehle humse iske baare mein poochiye.",
        "mr": f"तुमचा अर्ज {app_id} {o} ऐवजी {n} कवरसाठी, सुमारे {p} वार्षिक हप्त्याने मंजूर होऊ शकतो. इथेच स्वीकारा किंवा नाकारा, किंवा आधी आम्हाला विचारा.",
        "ta": f"உங்கள் விண்ணப்பம் {app_id}, {o} க்கு பதிலாக {n} காப்பீட்டுக்கு, ஆண்டுக்கு சுமார் {p} பிரீமியத்தில் அங்கீகரிக்கப்படலாம். இங்கேயே ஏற்கவும் அல்லது மறுக்கவும், அல்லது முதலில் எங்களிடம் கேளுங்கள்.",
    }[_l(lang)]


def default_message(action: str, lang: str, app_id: str, product: str, reason_code: str | None, items: list[str],
                    cover: float | None = None) -> str:
    if action == "approve":
        return approved(lang, app_id, product, cover)
    if action == "reject":
        return rejected(lang, app_id, product, reason_code or "other")
    return info_requested(lang, app_id, items)


def sms_preview(text: str, app_id: str) -> str:
    """SMS is short and links back to the chat. Plain SMS has no rupee sign, so it is written Rs."""
    text = text.replace("₹", "Rs ")
    short = text if len(text) <= 140 else text[:137].rsplit(" ", 1)[0] + "..."
    return f"SBI Life: {short} Track: sarvam-sbi-life-advisor.vercel.app/chat?app={app_id}"
