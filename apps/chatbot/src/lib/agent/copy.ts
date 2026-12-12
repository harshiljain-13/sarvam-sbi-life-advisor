import type { Lang } from "../types";

// Agent copy in the chat's five languages. Hindi/Hinglish use gender-neutral plural "hum" forms for Disha
// (Marathi "आम्ही", Tamil "நாங்கள்"). Every string a customer can see in the live app (the secure flow steps, the
// cards, the thinking steps) carries all five; copy.test.ts fails the build if one of those is missing. Marathi
// and Tamil fall back to English only in the mock-only advice paths used when the Sarvam agent is not configured.
export type Copy = { en: string; hi: string; hinglish: string; mr?: string; ta?: string };

export function T(lang: Lang, c: Copy): string {
  if (lang === "hi") return c.hi;
  if (lang === "hinglish") return c.hinglish;
  if (lang === "mr") return c.mr ?? c.en;
  if (lang === "ta") return c.ta ?? c.en;
  return c.en;
}

export const STEP = {
  understand: { en: "Understanding your question", hi: "आपका सवाल समझ रहे हैं", hinglish: "Aapka sawaal samajh rahe hain", mr: "तुमचा प्रश्न समजून घेत आहोत", ta: "உங்கள் கேள்வியைப் புரிந்துகொள்கிறோம்" },
  docs: { en: "Checking SBI Life documents", hi: "SBI Life के दस्तावेज़ देख रहे हैं", hinglish: "SBI Life ke documents dekh rahe hain", mr: "SBI Life ची कागदपत्रे पाहत आहोत", ta: "SBI Life ஆவணங்களைப் பார்க்கிறோம்" },
  match: { en: "Matching plans to your needs", hi: "आपकी ज़रूरत से प्लान मिला रहे हैं", hinglish: "Aapki zaroorat se plans match kar rahe hain", mr: "तुमच्या गरजेनुसार प्लॅन निवडत आहोत", ta: "உங்கள் தேவைக்கு ஏற்ற திட்டங்களைத் தேர்ந்தெடுக்கிறோம்" },
  compare: { en: "Comparing the plans side by side", hi: "प्लान की तुलना कर रहे हैं", hinglish: "Plans compare kar rahe hain", mr: "प्लॅनची तुलना करत आहोत", ta: "திட்டங்களை ஒப்பிடுகிறோம்" },
  quote: { en: "Working out an indicative premium", hi: "अनुमानित प्रीमियम निकाल रहे हैं", hinglish: "Indicative premium nikaal rahe hain", mr: "अंदाजित प्रीमियम काढत आहोत", ta: "தோராய பிரீமியத்தைக் கணக்கிடுகிறோம்" },
  verify: { en: "Verifying your number", hi: "आपका नंबर सत्यापित कर रहे हैं", hinglish: "Aapka number verify kar rahe hain", mr: "तुमचा नंबर पडताळत आहोत", ta: "உங்கள் எண்ணைச் சரிபார்க்கிறோம்" },
  profile: { en: "Loading your saved details", hi: "आपकी सेव की गई जानकारी ला रहे हैं", hinglish: "Aapki saved details la rahe hain", mr: "तुमची सेव्ह केलेली माहिती आणत आहोत", ta: "சேமித்த உங்கள் விவரங்களை ஏற்றுகிறோம்" },
  save: { en: "Saving your application", hi: "आपका आवेदन सेव कर रहे हैं", hinglish: "Aapki application save kar rahe hain", mr: "तुमचा अर्ज सेव्ह करत आहोत", ta: "உங்கள் விண்ணப்பத்தைச் சேமிக்கிறோம்" },
  read: { en: "Reading your document", hi: "आपका दस्तावेज़ पढ़ रहे हैं", hinglish: "Aapka document padh rahe hain", mr: "तुमचे कागदपत्र वाचत आहोत", ta: "உங்கள் ஆவணத்தைப் படிக்கிறோம்" },
  submit: { en: "Submitting your application securely", hi: "आपका आवेदन सुरक्षित रूप से जमा कर रहे हैं", hinglish: "Aapki application securely submit kar rahe hain", mr: "तुमचा अर्ज सुरक्षितपणे सबमिट करत आहोत", ta: "உங்கள் விண்ணப்பத்தைப் பாதுகாப்பாகச் சமர்ப்பிக்கிறோம்" },
  status: { en: "Looking up your application", hi: "आपका आवेदन देख रहे हैं", hinglish: "Aapki application dekh rahe hain", mr: "तुमचा अर्ज पाहत आहोत", ta: "உங்கள் விண்ணப்பத்தைத் தேடுகிறோம்" },
  slow: { en: "This is taking a little longer…", hi: "थोड़ा समय लग रहा है…", hinglish: "Thoda waqt lag raha hai…", mr: "थोडा जास्त वेळ लागत आहे…", ta: "சற்று அதிக நேரம் ஆகிறது…" },
};
