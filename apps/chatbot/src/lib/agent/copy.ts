import type { Lang } from "../types";

type Tri = { en: string; hi: string; hinglish: string };

// Agent copy. Hindi/Hinglish use gender-neutral plural "hum" forms for Disha.
// Marathi and Tamil fall back to English in the mock agent; the live Sarvam agent handles them natively.
export function T(lang: Lang, c: Tri): string {
  if (lang === "hi") return c.hi;
  if (lang === "hinglish") return c.hinglish;
  return c.en;
}

export const STEP = {
  understand: { en: "Understanding your question", hi: "आपका सवाल समझ रहे हैं", hinglish: "Aapka sawaal samajh rahe hain" },
  docs: { en: "Checking SBI Life documents", hi: "SBI Life के दस्तावेज़ देख रहे हैं", hinglish: "SBI Life ke documents dekh rahe hain" },
  match: { en: "Matching plans to your needs", hi: "आपकी ज़रूरत से प्लान मिला रहे हैं", hinglish: "Aapki zaroorat se plans match kar rahe hain" },
  compare: { en: "Comparing the plans side by side", hi: "प्लान की तुलना कर रहे हैं", hinglish: "Plans compare kar rahe hain" },
  quote: { en: "Working out an indicative premium", hi: "अनुमानित प्रीमियम निकाल रहे हैं", hinglish: "Indicative premium nikaal rahe hain" },
  verify: { en: "Verifying your number", hi: "आपका नंबर सत्यापित कर रहे हैं", hinglish: "Aapka number verify kar rahe hain" },
  profile: { en: "Loading your saved details", hi: "आपकी सेव की गई जानकारी ला रहे हैं", hinglish: "Aapki saved details la rahe hain" },
  save: { en: "Saving your application", hi: "आपका आवेदन सेव कर रहे हैं", hinglish: "Aapki application save kar rahe hain" },
  read: { en: "Reading your document", hi: "आपका दस्तावेज़ पढ़ रहे हैं", hinglish: "Aapka document padh rahe hain" },
  submit: { en: "Submitting your application securely", hi: "आपका आवेदन सुरक्षित रूप से जमा कर रहे हैं", hinglish: "Aapki application securely submit kar rahe hain" },
  status: { en: "Looking up your application", hi: "आपका आवेदन देख रहे हैं", hinglish: "Aapki application dekh rahe hain" },
  slow: { en: "This is taking a little longer…", hi: "थोड़ा समय लग रहा है…", hinglish: "Thoda waqt lag raha hai…" },
};
