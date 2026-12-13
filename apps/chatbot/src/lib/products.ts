import type { Lang, Source } from "./types";

// First-cut product catalogue. Names and one-line descriptions follow the KB source list
// (knowledge-base thread). Detailed facts come from the Sarvam knowledge base once it is wired;
// until then source excerpts are marked as mock.
export type Goal = "protection" | "child" | "retirement" | "savings";

export type Product = {
  id: string;
  name: string;
  goal: Goal;
  kind: "term" | "term-rop" | "ulip" | "savings" | "annuity" | "child" | "child-ulip" | "pension";
  category: Record<Lang, string>;
  tagline: Record<Lang, string>;
  highlights: Record<Lang, string[]>;
  compare: Record<string, Record<Lang, string>>;
  doc: string;
  minCover: number;
  maxCover: number;
  minTerm: number;
  maxTerm: number;
  minAge: number;
  maxAge: number;
};

// Optional riders each plan's own SBI documents list (brochure / sales guide / CIS), 13 December 2026.
// Smart Shield Plus: Accident Benefit Rider only. Smart Platina Plus: Accident Benefit + Waiver of Premium.
// eWealth Plus: the "-Linked" versions of both. Smart Platina Young Achiever and Smart Scholar Plus have the waiver
// (and, for Scholar, accident cover) built in, not as riders. eShield Insta, Smart Annuity Plus and Retire Smart Plus
// list no riders. The same list is in backend/app/catalog.py and evals/trajectory/product_facts.yaml.
export const ALLOWED_RIDERS: Record<string, string[]> = {
  "smart-shield-plus": ["adb"],
  "smart-platina-plus": ["adb", "wop"],
  "ewealth-plus": ["adb", "wop"],
};

export function ridersFor(productId: string): string[] {
  return ALLOWED_RIDERS[productId] ?? [];
}

/** Keep only the riders the plan offers. */
export function allowedRiders(productId: string, riders: readonly string[] | undefined): string[] {
  const ok = ridersFor(productId);
  return (riders ?? []).filter((r) => ok.includes(r));
}

const L = (en: string, hi: string, hinglish: string, mr: string, ta: string): Record<Lang, string> => ({ en, hi, hinglish, mr, ta });

export const PRODUCTS: Product[] = [
  {
    id: "smart-shield-plus",
    name: "SBI Life Smart Shield Plus",
    goal: "protection",
    kind: "term",
    category: L("Term protection", "टर्म सुरक्षा", "Term protection", "टर्म संरक्षण", "டேர்ம் பாதுகாப்பு"),
    tagline: L("Pure term cover with 3 plan options", "3 प्लान विकल्पों के साथ शुद्ध टर्म कवर", "3 plan options ke saath pure term cover", "3 प्लॅन पर्यायांसह शुद्ध टर्म कव्हर", "3 திட்டத் தேர்வுகளுடன் தூய டேர்ம் காப்பீடு"),
    highlights: {
      en: ["Large life cover for a low premium", "3 plan options to match your needs", "Add riders for extra protection"],
      hi: ["कम प्रीमियम में बड़ा जीवन कवर", "ज़रूरत के हिसाब से 3 प्लान विकल्प", "अतिरिक्त सुरक्षा के लिए राइडर"],
      hinglish: ["Kam premium mein bada life cover", "Zaroorat ke hisaab se 3 plan options", "Extra suraksha ke liye riders"],
      mr: ["कमी प्रीमियममध्ये मोठे जीवन कव्हर", "गरजेनुसार 3 प्लॅन पर्याय", "जास्त संरक्षणासाठी रायडर जोडा"],
      ta: ["குறைந்த பிரீமியத்தில் பெரிய ஆயுள் காப்பீடு", "உங்கள் தேவைக்கு ஏற்ற 3 திட்டத் தேர்வுகள்", "கூடுதல் பாதுகாப்புக்கு ரைடர்களைச் சேர்க்கலாம்"],
    },
    compare: {
      type: L("Pure term", "शुद्ध टर्म", "Pure term", "शुद्ध टर्म", "தூய டேர்ம்"),
      returns: L("No maturity benefit", "कोई मैच्योरिटी लाभ नहीं", "Koi maturity benefit nahi", "मॅच्युरिटी लाभ नाही", "முதிர்வுப் பலன் இல்லை"),
      premium: L("Lowest", "सबसे कम", "Sabse kam", "सर्वात कमी", "மிகக் குறைவு"),
      risk: L("None", "कोई नहीं", "Koi nahi", "नाही", "இல்லை"),
      best: L("Maximum cover for the family", "परिवार के लिए अधिकतम कवर", "Family ke liye maximum cover", "कुटुंबासाठी जास्तीत जास्त कव्हर", "குடும்பத்துக்கு அதிகபட்சக் காப்பீடு"),
    },
    doc: "Brochure",
    minCover: 2500000, maxCover: 50000000, minTerm: 10, maxTerm: 40, minAge: 18, maxAge: 65,
  },
  {
    id: "eshield-insta",
    name: "SBI Life eShield Insta",
    goal: "protection",
    kind: "term-rop",
    category: L("Term protection", "टर्म सुरक्षा", "Term protection", "टर्म संरक्षण", "டேர்ம் பாதுகாப்பு"),
    tagline: L("Digital term plan with a Return of Premium option", "रिटर्न ऑफ़ प्रीमियम विकल्प वाला डिजिटल टर्म प्लान", "Return of Premium option wala digital term plan", "रिटर्न ऑफ प्रीमियम पर्यायासह डिजिटल टर्म प्लॅन", "ரிட்டர்ன் ஆஃப் பிரீமியம் தேர்வுடன் டிஜிட்டல் டேர்ம் திட்டம்"),
    highlights: {
      en: ["Buy fully online", "Return of Premium option", "Simple, quick journey"],
      hi: ["पूरी तरह ऑनलाइन खरीदें", "रिटर्न ऑफ़ प्रीमियम विकल्प", "आसान और तेज़ प्रक्रिया"],
      hinglish: ["Poori tarah online khareedein", "Return of Premium option", "Aasaan aur tez process"],
      mr: ["पूर्णपणे ऑनलाइन खरेदी करा", "रिटर्न ऑफ प्रीमियम पर्याय", "सोपी, जलद प्रक्रिया"],
      ta: ["முழுவதும் ஆன்லைனில் வாங்கலாம்", "ரிட்டர்ன் ஆஃப் பிரீமியம் தேர்வு", "எளிய, விரைவான செயல்முறை"],
    },
    compare: {
      type: L("Term with Return of Premium", "रिटर्न ऑफ़ प्रीमियम के साथ टर्म", "Term + Return of Premium", "रिटर्न ऑफ प्रीमियमसह टर्म", "ரிட்டர்ன் ஆஃப் பிரீமியத்துடன் டேர்ம்"),
      returns: L("Premiums back at maturity (ROP option)", "मैच्योरिटी पर प्रीमियम वापस (ROP)", "Maturity par premium wapas (ROP)", "मॅच्युरिटीला प्रीमियम परत (ROP पर्याय)", "முதிர்வில் பிரீமியம் திரும்ப (ROP தேர்வு)"),
      premium: L("Higher than pure term", "शुद्ध टर्म से अधिक", "Pure term se zyada", "शुद्ध टर्मपेक्षा जास्त", "தூய டேர்மை விட அதிகம்"),
      risk: L("None", "कोई नहीं", "Koi nahi", "नाही", "இல்லை"),
      best: L("Cover plus money back", "कवर के साथ पैसा वापस", "Cover ke saath paisa wapas", "कव्हरसोबत पैसे परत", "காப்பீட்டுடன் பணம் திரும்ப"),
    },
    doc: "Brochure",
    minCover: 2500000, maxCover: 30000000, minTerm: 10, maxTerm: 35, minAge: 18, maxAge: 50,  // sales guide: "Age at Entry Minimum: 18 Years Maximum: 50 Years" (60 is the maturity age)
  },
  {
    id: "smart-platina-plus",
    name: "SBI Life Smart Platina Plus",
    goal: "savings",
    kind: "savings",
    category: L("Guaranteed savings", "गारंटीड बचत", "Guaranteed savings", "हमखास बचत", "உறுதியான சேமிப்பு"),
    tagline: L("Guaranteed income savings plan", "गारंटीड आय वाला बचत प्लान", "Guaranteed income wala savings plan", "हमखास उत्पन्न देणारा बचत प्लॅन", "உறுதியான வருமானம் தரும் சேமிப்புத் திட்டம்"),
    highlights: {
      en: ["Guaranteed regular income", "Life cover through the term", "No market risk"],
      hi: ["गारंटीड नियमित आय", "पूरी अवधि में जीवन कवर", "कोई बाज़ार जोखिम नहीं"],
      hinglish: ["Guaranteed regular income", "Poore term mein life cover", "Koi market risk nahi"],
      mr: ["हमखास नियमित उत्पन्न", "संपूर्ण मुदतीत जीवन कव्हर", "बाजार जोखीम नाही"],
      ta: ["உறுதியான வழக்கமான வருமானம்", "காலம் முழுவதும் ஆயுள் காப்பீடு", "சந்தை அபாயம் இல்லை"],
    },
    compare: {
      type: L("Traditional savings", "पारंपरिक बचत", "Traditional savings", "पारंपरिक बचत", "பாரம்பரியச் சேமிப்பு"),
      returns: L("Guaranteed income", "गारंटीड आय", "Guaranteed income", "हमखास उत्पन्न", "உறுதியான வருமானம்"),
      premium: L("Moderate to high", "मध्यम से अधिक", "Moderate se zyada", "मध्यम ते जास्त", "மிதமானது முதல் அதிகம்"),
      risk: L("None", "कोई नहीं", "Koi nahi", "नाही", "இல்லை"),
      best: L("Predictable income goals", "तय आय के लक्ष्य", "Fixed income goals", "ठरलेल्या उत्पन्नाची उद्दिष्टे", "நிலையான வருமான இலக்குகள்"),
    },
    doc: "Brochure",
    minCover: 500000, maxCover: 10000000, minTerm: 10, maxTerm: 20, minAge: 18, maxAge: 60,
  },
  {
    id: "ewealth-plus",
    name: "SBI Life eWealth Plus",
    goal: "savings",
    kind: "ulip",
    category: L("ULIP", "यूलिप", "ULIP", "युलिप", "ULIP"),
    tagline: L("Simple online ULIP with two investment strategies", "दो निवेश रणनीतियों वाला आसान ऑनलाइन यूलिप", "Do investment strategies wala simple online ULIP", "दोन गुंतवणूक धोरणांसह सोपा ऑनलाइन युलिप", "இரண்டு முதலீட்டு உத்திகளுடன் எளிய ஆன்லைன் ULIP"),
    highlights: {
      en: ["Market-linked growth", "Two ready investment strategies", "Life cover plus wealth"],
      hi: ["बाज़ार से जुड़ी बढ़त", "दो तैयार निवेश रणनीतियाँ", "जीवन कवर के साथ संपत्ति"],
      hinglish: ["Market-linked growth", "Do ready investment strategies", "Life cover ke saath wealth"],
      mr: ["बाजाराशी जोडलेली वाढ", "दोन तयार गुंतवणूक धोरणे", "जीवन कव्हरसोबत संपत्ती"],
      ta: ["சந்தை இணைந்த வளர்ச்சி", "இரண்டு தயார் முதலீட்டு உத்திகள்", "ஆயுள் காப்பீட்டுடன் செல்வம்"],
    },
    compare: {
      type: L("Unit-linked (ULIP)", "यूनिट-लिंक्ड (यूलिप)", "Unit-linked (ULIP)", "युनिट-लिंक्ड (युलिप)", "யூனிட்-லிங்க்டு (ULIP)"),
      returns: L("Market-linked, not guaranteed", "बाज़ार से जुड़ा, गारंटीड नहीं", "Market-linked, guaranteed nahi", "बाजाराशी जोडलेले, हमखास नाही", "சந்தையுடன் இணைந்தது, உறுதியில்லை"),
      premium: L("Flexible", "लचीला", "Flexible", "लवचीक", "நெகிழ்வானது"),
      risk: L("Investment risk is borne by you", "निवेश जोखिम आपका", "Investment risk aapka", "गुंतवणुकीची जोखीम तुमची", "முதலீட்டு அபாயம் உங்களுடையது"),
      best: L("Long-term wealth building", "लंबी अवधि में संपत्ति", "Long-term wealth", "दीर्घकालीन संपत्ती निर्माण", "நீண்டகாலச் செல்வம் சேர்த்தல்"),
    },
    doc: "Brochure",
    minCover: 500000, maxCover: 10000000, minTerm: 10, maxTerm: 30, minAge: 18, maxAge: 50,  // sales guide: "Age at Entry Minimum: 5 Years Maximum: 50 years"
  },
  {
    id: "smart-platina-young-achiever",
    name: "SBI Life Smart Platina Young Achiever",
    goal: "child",
    kind: "child",
    category: L("Child plan", "चाइल्ड प्लान", "Child plan", "चाइल्ड प्लॅन", "குழந்தைத் திட்டம்"),
    tagline: L("Guaranteed funds for your child's milestones", "बच्चे के अहम पड़ावों के लिए गारंटीड फ़ंड", "Bachche ke milestones ke liye guaranteed fund", "मुलाच्या महत्त्वाच्या टप्प्यांसाठी हमखास निधी", "உங்கள் குழந்தையின் முக்கிய கட்டங்களுக்கு உறுதியான நிதி"),
    highlights: {
      en: ["Guaranteed payouts for education", "Future premiums waived if the parent dies", "No market risk"],
      hi: ["पढ़ाई के लिए गारंटीड भुगतान", "अभिभावक के न रहने पर आगे के प्रीमियम माफ़", "कोई बाज़ार जोखिम नहीं"],
      hinglish: ["Padhai ke liye guaranteed payouts", "Parent ke na rehne par aage ke premium maaf", "Koi market risk nahi"],
      mr: ["शिक्षणासाठी हमखास रक्कम", "पालकाच्या मृत्यूनंतर पुढील प्रीमियम माफ", "बाजार जोखीम नाही"],
      ta: ["கல்விக்கு உறுதியான தொகைகள்", "பெற்றோர் இறந்தால் எதிர்கால பிரீமியம் தள்ளுபடி", "சந்தை அபாயம் இல்லை"],
    },
    compare: {
      type: L("Traditional child plan", "पारंपरिक चाइल्ड प्लान", "Traditional child plan", "पारंपरिक चाइल्ड प्लॅन", "பாரம்பரியக் குழந்தைத் திட்டம்"),
      returns: L("Guaranteed", "गारंटीड", "Guaranteed", "हमखास", "உறுதியானது"),
      premium: L("Moderate", "मध्यम", "Moderate", "मध्यम", "மிதமானது"),
      risk: L("None", "कोई नहीं", "Koi nahi", "नाही", "இல்லை"),
      best: L("Fixed education costs", "तय शिक्षा खर्च", "Fixed education kharcha", "ठरलेला शिक्षण खर्च", "நிலையான கல்விச் செலவுகள்"),
    },
    doc: "Brochure",
    minCover: 500000, maxCover: 10000000, minTerm: 10, maxTerm: 25, minAge: 21, maxAge: 50,
  },
  {
    id: "smart-scholar-plus",
    name: "SBI Life Smart Scholar Plus",
    goal: "child",
    kind: "child-ulip",
    category: L("Child plan (ULIP)", "चाइल्ड प्लान (यूलिप)", "Child plan (ULIP)", "चाइल्ड प्लॅन (युलिप)", "குழந்தைத் திட்டம் (ULIP)"),
    tagline: L("Market-linked plan for your child's future", "बच्चे के भविष्य के लिए बाज़ार से जुड़ा प्लान", "Bachche ke future ke liye market-linked plan", "मुलाच्या भविष्यासाठी बाजाराशी जोडलेला प्लॅन", "உங்கள் குழந்தையின் எதிர்காலத்துக்குச் சந்தை இணைந்த திட்டம்"),
    highlights: {
      en: ["Market-linked growth", "Premium waiver on parent's death", "Fund choice"],
      hi: ["बाज़ार से जुड़ी बढ़त", "अभिभावक के न रहने पर प्रीमियम माफ़", "फ़ंड का चुनाव"],
      hinglish: ["Market-linked growth", "Parent ke na rehne par premium waiver", "Fund choice"],
      mr: ["बाजाराशी जोडलेली वाढ", "पालकाच्या मृत्यूनंतर प्रीमियम माफी", "फंडाची निवड"],
      ta: ["சந்தை இணைந்த வளர்ச்சி", "பெற்றோர் இறப்பில் பிரீமியம் தள்ளுபடி", "நிதித் தேர்வு"],
    },
    compare: {
      type: L("Unit-linked child plan", "यूनिट-लिंक्ड चाइल्ड प्लान", "Unit-linked child plan", "युनिट-लिंक्ड चाइल्ड प्लॅन", "யூனிட்-லிங்க்டு குழந்தைத் திட்டம்"),
      returns: L("Market-linked, not guaranteed", "बाज़ार से जुड़ा, गारंटीड नहीं", "Market-linked, guaranteed nahi", "बाजाराशी जोडलेले, हमखास नाही", "சந்தையுடன் இணைந்தது, உறுதியில்லை"),
      premium: L("Flexible", "लचीला", "Flexible", "लवचीक", "நெகிழ்வானது"),
      risk: L("Investment risk is borne by you", "निवेश जोखिम आपका", "Investment risk aapka", "गुंतवणुकीची जोखीम तुमची", "முதலீட்டு அபாயம் உங்களுடையது"),
      best: L("Higher growth over 10+ years", "10+ साल में अधिक बढ़त", "10+ saal mein zyada growth", "10+ वर्षांत जास्त वाढ", "10+ ஆண்டுகளில் அதிக வளர்ச்சி"),
    },
    doc: "Brochure",
    minCover: 500000, maxCover: 10000000, minTerm: 10, maxTerm: 25, minAge: 21, maxAge: 50,
  },
  {
    id: "smart-annuity-plus",
    name: "SBI Life Smart Annuity Plus",
    goal: "retirement",
    kind: "annuity",
    category: L("Pension / annuity", "पेंशन / वार्षिकी", "Pension / annuity", "पेन्शन / ॲन्युइटी", "ஓய்வூதியம் / ஆனுயிட்டி"),
    tagline: L("Immediate and deferred annuity options", "तुरंत और स्थगित वार्षिकी विकल्प", "Immediate aur deferred annuity options", "तात्काळ आणि स्थगित ॲन्युइटी पर्याय", "உடனடி மற்றும் ஒத்திவைக்கப்பட்ட ஆனுயிட்டி தேர்வுகள்"),
    highlights: {
      en: ["Guaranteed income for life", "Start now or later", "Joint-life options"],
      hi: ["जीवन भर गारंटीड आय", "अभी या बाद में शुरू करें", "संयुक्त जीवन विकल्प"],
      hinglish: ["Zindagi bhar guaranteed income", "Abhi ya baad mein shuru karein", "Joint-life options"],
      mr: ["आयुष्यभर हमखास उत्पन्न", "आत्ता किंवा नंतर सुरू करा", "संयुक्त जीवन पर्याय"],
      ta: ["வாழ்நாள் முழுவதும் உறுதியான வருமானம்", "இப்போது அல்லது பின்னர் தொடங்கலாம்", "கூட்டு ஆயுள் தேர்வுகள்"],
    },
    compare: {
      type: L("Annuity", "वार्षिकी", "Annuity", "ॲन्युइटी", "ஆனுயிட்டி"),
      returns: L("Guaranteed lifelong income", "आजीवन गारंटीड आय", "Lifelong guaranteed income", "आयुष्यभर हमखास उत्पन्न", "வாழ்நாள் முழுவதும் உறுதியான வருமானம்"),
      premium: L("Single or limited pay", "एकल या सीमित भुगतान", "Single ya limited pay", "एकरकमी किंवा मर्यादित भरणा", "ஒற்றை அல்லது வரம்புக்குட்பட்ட செலுத்துதல்"),
      risk: L("None", "कोई नहीं", "Koi nahi", "नाही", "இல்லை"),
      best: L("Income after retirement", "रिटायरमेंट के बाद आय", "Retirement ke baad income", "निवृत्तीनंतरचे उत्पन्न", "ஓய்வுக்குப் பிந்தைய வருமானம்"),
    },
    doc: "Brochure",
    minCover: 500000, maxCover: 20000000, minTerm: 1, maxTerm: 10, minAge: 30, maxAge: 80,
  },
  {
    id: "retire-smart-plus",
    name: "SBI Life Retire Smart Plus",
    goal: "retirement",
    kind: "pension",
    category: L("Pension (ULIP)", "पेंशन (यूलिप)", "Pension (ULIP)", "पेन्शन (युलिप)", "ஓய்வூதியம் (ULIP)"),
    tagline: L("Build a retirement corpus with market-linked growth", "बाज़ार से जुड़ी बढ़त के साथ रिटायरमेंट फ़ंड", "Market-linked growth ke saath retirement corpus", "बाजाराशी जोडलेल्या वाढीसह निवृत्ती निधी उभारा", "சந்தை இணைந்த வளர்ச்சியுடன் ஓய்வுக்கால நிதியை உருவாக்குங்கள்"),
    highlights: {
      en: ["Grow a retirement corpus", "Market-linked funds", "Convert to annuity at vesting"],
      hi: ["रिटायरमेंट फ़ंड बनाएँ", "बाज़ार से जुड़े फ़ंड", "वेस्टिंग पर वार्षिकी में बदलें"],
      hinglish: ["Retirement corpus banaayein", "Market-linked funds", "Vesting par annuity mein badlein"],
      mr: ["निवृत्ती निधी वाढवा", "बाजाराशी जोडलेले फंड", "व्हेस्टिंगला ॲन्युइटीमध्ये बदला"],
      ta: ["ஓய்வுக்கால நிதியை வளர்க்கலாம்", "சந்தை இணைந்த நிதிகள்", "முதிர்வில் ஆனுயிட்டியாக மாற்றலாம்"],
    },
    compare: {
      type: L("Unit-linked pension", "यूनिट-लिंक्ड पेंशन", "Unit-linked pension", "युनिट-लिंक्ड पेन्शन", "யூனிட்-லிங்க்டு ஓய்வூதியம்"),
      returns: L("Market-linked, not guaranteed", "बाज़ार से जुड़ा, गारंटीड नहीं", "Market-linked, guaranteed nahi", "बाजाराशी जोडलेले, हमखास नाही", "சந்தையுடன் இணைந்தது, உறுதியில்லை"),
      premium: L("Regular or limited pay", "नियमित या सीमित भुगतान", "Regular ya limited pay", "नियमित किंवा मर्यादित भरणा", "வழக்கமான அல்லது வரம்புக்குட்பட்ட செலுத்துதல்"),
      risk: L("Investment risk is borne by you", "निवेश जोखिम आपका", "Investment risk aapka", "गुंतवणुकीची जोखीम तुमची", "முதலீட்டு அபாயம் உங்களுடையது"),
      best: L("10+ years to retirement", "रिटायरमेंट में 10+ साल", "Retirement mein 10+ saal", "निवृत्तीला 10+ वर्षे", "ஓய்வுக்கு 10+ ஆண்டுகள்"),
    },
    doc: "Brochure",
    minCover: 500000, maxCover: 20000000, minTerm: 10, maxTerm: 35, minAge: 20, maxAge: 60,  // sales guide: "Age at Entry Minimum: 20 years Maximum: 60 years"
  },
];

export const RIDERS = [
  {
    id: "wop",
    label: { en: "Waiver of Premium (incl. critical illness)", hi: "वेवर ऑफ़ प्रीमियम (गंभीर बीमारी सहित)", hinglish: "Waiver of Premium (critical illness sahit)", mr: "वेव्हर ऑफ प्रीमियम (गंभीर आजारासह)", ta: "பிரீமியம் தள்ளுபடி (தீவிர நோய் உட்பட)" },
    desc: { en: "Future premiums are waived if you are diagnosed with a covered critical illness; your cover continues.", hi: "किसी शामिल गंभीर बीमारी का पता चलने पर आगे के प्रीमियम माफ़; कवर जारी रहता है।", hinglish: "Covered critical illness diagnose hone par aage ke premium maaf; cover chalta rehta hai.", mr: "समाविष्ट गंभीर आजाराचे निदान झाल्यास पुढील प्रीमियम माफ होतात; तुमचे कव्हर सुरू राहते.", ta: "காப்பீட்டில் உள்ள தீவிர நோய் கண்டறியப்பட்டால் எதிர்கால பிரீமியம் தள்ளுபடி; உங்கள் காப்பீடு தொடரும்." },
  },
  {
    id: "adb",
    label: { en: "Accident Benefit", hi: "दुर्घटना लाभ", hinglish: "Accident Benefit", mr: "अपघात लाभ", ta: "விபத்துப் பலன்" },
    desc: { en: "Pays an extra amount if death or disability is caused by an accident.", hi: "दुर्घटना से मृत्यु या विकलांगता पर अतिरिक्त राशि मिलती है।", hinglish: "Accident se death ya disability par extra amount milta hai.", mr: "अपघातामुळे मृत्यू किंवा अपंगत्व आल्यास जादा रक्कम मिळते.", ta: "விபத்தால் மரணம் அல்லது ஊனம் ஏற்பட்டால் கூடுதல் தொகை கிடைக்கும்." },
  },
];

// Cover slider stops shared by the agent (defaults) and the cover widget.
export const COVER_STEPS = [500000, 1000000, 1500000, 2500000, 5000000, 7500000, 10000000, 15000000, 20000000, 30000000, 50000000];

// Midpoint of each discovery income band, used to suggest cover and prefill the form.
export const BAND_MID: Record<string, number> = { lt5: 400000, "5to10": 750000, "10to25": 1500000, gt25: 3000000 };

export const COMPARE_ROWS: { key: string; label: Record<Lang, string> }[] = [
  { key: "type", label: L("Plan type", "प्लान प्रकार", "Plan type", "प्लॅनचा प्रकार", "திட்ட வகை") },
  { key: "returns", label: L("What you get back", "आपको क्या मिलता है", "Aapko kya milta hai", "तुम्हाला परत काय मिळते", "உங்களுக்குத் திரும்பக் கிடைப்பது") },
  { key: "premium", label: L("Premium level", "प्रीमियम स्तर", "Premium level", "प्रीमियमची पातळी", "பிரீமியம் அளவு") },
  { key: "risk", label: L("Market risk", "बाज़ार जोखिम", "Market risk", "बाजार जोखीम", "சந்தை அபாயம்") },
  { key: "best", label: L("Best for", "किसके लिए बेहतर", "Kiske liye best", "कोणासाठी उत्तम", "யாருக்குச் சிறந்தது") },
];

export function byId(id: string) {
  return PRODUCTS.find((p) => p.id === id);
}

export function forGoal(goal: Goal) {
  return PRODUCTS.filter((p) => p.goal === goal);
}

/** Key into a product's per-language copy. Every language has its own copy (products.test.ts checks it). */
export function lk(lang: Lang): Lang {
  return lang;
}

export function sourceFor(p: Product, section: string): Source {
  return {
    id: `${p.id}-${section}`,
    product: p.name.replace("SBI Life ", ""),
    doc: p.doc,
    page: section,
    quote: "Mock excerpt for the first cut. With the Sarvam knowledge base connected, this shows the exact passage the answer was drawn from.",
  };
}

// Synthetic rate table. Not SBI Life's real pricing.
// Smart Annuity Plus is bought with one single premium (the purchase price) and pays an annuity for life. The
// sales guide publishes one sample: annual annuity as a share of the purchase price at age 60 (Sample Immediate
// Annuity Benefits Illustration, knowledge-base/processed/docs/smart-annuity-plus--sales_guide.md). Those are the
// only rates we have, so payouts are shown at them and labelled "at age 60"; the real rate depends on age and on
// the rates on the purchase date.
export const ANNUITY_RATES_AGE_60: Record<string, { label: string; rate: number }> = {
  life: { label: "Life Annuity", rate: 0.07783 },
  life_rop: { label: "Life Annuity with Return of Purchase Price", rate: 0.06415 },
  life_robp: { label: "Life Annuity with Return of Balance Purchase Price", rate: 0.07559 },
  simple_3: { label: "Life Annuity with Annual Simple Increase of 3% p.a.", rate: 0.05952 },
  simple_5: { label: "Life Annuity with Annual Simple Increase of 5% p.a.", rate: 0.05147 },
  certain_10: { label: "Life Annuity with Certain Period of 10 years", rate: 0.07691 },
  certain_20: { label: "Life Annuity with Certain Period of 20 years", rate: 0.07469 },
  compound_3: { label: "Life Annuity with Annual Compound Increase of 3% p.a.", rate: 0.05510 },
  compound_5: { label: "Life Annuity with Annual Compound Increase of 5% p.a.", rate: 0.04178 },
  joint_100: { label: "Life & Last Survivor 100% Annuity (both the same age)", rate: 0.07070 },
  joint_100_rop: { label: "Life & Last Survivor 100% Annuity with Return of Purchase Price (both the same age)", rate: 0.06388 },
};

export const isAnnuity = (productId: string) => byId(productId)?.kind === "annuity";

/** Indicative annuity payouts for a purchase price, per option, at the sales guide's age-60 rates. */
export function annuityPayouts(purchasePrice: number) {
  return Object.fromEntries(Object.entries(ANNUITY_RATES_AGE_60).map(([k, v]) => {
    const yearly = Math.round(purchasePrice * v.rate);
    return [k, { option: v.label, yearly, monthly: Math.round(yearly / 12) }];
  }));
}

export function indicativePremium(opts: { productId: string; age: number; cover: number; term: number; smoker: boolean; riders: string[] }): number {
  const p = byId(opts.productId);
  if (!p) return 0;
  // A single premium: the purchase price itself (individual life policies are GST-exempt since 22 Sep 2025).
  if (p.kind === "annuity") return Math.round(opts.cover);
  const ageFactor = 0.45 + Math.max(0, opts.age - 18) * 0.065;
  const termFactor = 0.85 + opts.term / 100;
  let perLakh: number;
  switch (p.kind) {
    case "term": perLakh = 75 * ageFactor * termFactor; break;
    case "term-rop": perLakh = 170 * ageFactor * termFactor; break;
    default: perLakh = (100000 / Math.max(opts.term, 5)) * 0.012 * 100; break;
  }
  let premium = (opts.cover / 1e5) * perLakh;
  if (p.kind !== "term" && p.kind !== "term-rop") premium = opts.cover / Math.max(opts.term, 5) * 1.08;
  if (opts.smoker) premium *= p.kind.startsWith("term") ? 1.6 : 1.05;
  const riders = allowedRiders(opts.productId, opts.riders);
  if (riders.includes("wop")) premium *= 1.06;
  if (riders.includes("adb")) premium += (opts.cover / 1e5) * 0.6;
  return Math.round((premium * 1.18) / 10) * 10; // incl. GST, rounded to ₹10
}

// Same synthetic table, split so the customer sees what each rider adds.
export function premiumBreakdown(opts: Parameters<typeof indicativePremium>[0]) {
  const base = indicativePremium({ ...opts, riders: [] });
  const riders = Object.fromEntries(RIDERS.filter((r) => ridersFor(opts.productId).includes(r.id))
    .map((r) => [r.id, indicativePremium({ ...opts, riders: [r.id] }) - base]));
  return { total: indicativePremium(opts), base, riders };
}
