import type { Lang } from "../../types";

// Reply-language pin. The model sometimes answers an English or Hinglish question in Devanagari Hindi (seen on
// out-of-scope questions with Disha v11: 16 of 69 replies in the wrong language). Code names the language on every
// turn and holds back a reply written in the wrong script, once, asking for the same reply in the right language.

const DEVANAGARI = /[ऀ-ॿ]/g;
const TAMIL = /[஀-௿]/g;
const LATIN = /[A-Za-z]/g;

const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

const NAME: Record<Lang, string> = {
  en: "English",
  hinglish: "Hinglish (Hindi words written in English letters)",
  hi: "Hindi in Devanagari script",
  mr: "Marathi in Devanagari script",
  ta: "Tamil in Tamil script",
};

const RULE: Record<Lang, string> = {
  en: "Write every sentence in English. Do not use Devanagari or any other Indian script.",
  hinglish: "Write Hindi words in English (Latin) letters, the way the customer types. Do not use Devanagari script.",
  hi: "Write in Hindi using Devanagari script. Product names and terms like 'term plan' may stay in English letters.",
  mr: "Write in Marathi using Devanagari script. Product names may stay in English letters.",
  ta: "Write in Tamil using Tamil script. Product names may stay in English letters.",
};

/** The language this reply must be in: the session's language, unless the customer wrote this message in a native
 *  script while the session is English or Hinglish (then answer in the script they wrote). */
export function replyLanguage(lang: Lang, customerText = ""): Lang {
  if (lang === "en" || lang === "hinglish") {
    if (count(customerText, DEVANAGARI) >= 3) return "hi";
    if (count(customerText, TAMIL) >= 3) return "ta";
  }
  return lang;
}

export function languageName(lang: Lang): string {
  return NAME[lang];
}

/** One line added to every message to Disha. */
export function languageLine(lang: Lang): string {
  return `[reply language] ${NAME[lang]}. ${RULE[lang]} This holds even if earlier replies, the documents or tool results are in another language.`;
}

/** True when a reply is clearly in the wrong script for `lang`. Mirrors the eval's language check (evals/kb/scoring.py). */
export function wrongScript(reply: string, lang: Lang): boolean {
  const text = reply ?? "";
  if (!text.trim()) return false;
  if (lang === "en" || lang === "hinglish") return count(text, DEVANAGARI) >= 10 || count(text, TAMIL) >= 10;
  if (lang === "hi" || lang === "mr") {
    const native = count(text, DEVANAGARI);
    const latin = count(text, LATIN);
    return native + latin >= 20 && native / (native + latin) < 0.4;
  }
  if (lang === "ta") {
    const native = count(text, TAMIL);
    const latin = count(text, LATIN);
    return native + latin >= 20 && native / (native + latin) < 0.4;
  }
  return false;
}

/** The note sent to Disha when a reply was held back for its language. The customer never sees the held text. */
export function rewriteNote(lang: Lang): string {
  return `[app] Your reply was held back: it was not in ${NAME[lang]}. Write the same reply again, with the same facts, ` +
    `citations and offers, in ${NAME[lang]}. ${RULE[lang]} Do not call any tool and do not mention this note.`;
}

// Words that tell the languages apart when the script alone can't: Marathi vs Hindi (both Devanagari) and Hinglish
// vs English (both Latin letters). Common, short function words only, so a product name or a number never decides.
const MARATHI_WORDS = new Set(["आहे", "आहेत", "मला", "माझा", "माझी", "माझे", "माझ्या", "आम्ही", "आम्हाला", "तुम्ही", "तुम्हाला", "नाही", "पाहिजे", "हवा", "हवी", "हवे", "करायचा", "करायची", "करायचे", "साठी", "कसा", "कशी", "कसे", "काय", "किती", "मध्ये", "आणि", "म्हणजे", "सांगा", "होईल", "का", "माहिती", "घ्यायचा", "घ्यायची", "वर्षांचा", "वर्षांची"]);
const HINDI_WORDS = new Set(["है", "हैं", "मुझे", "मेरा", "मेरी", "मेरे", "हम", "आप", "आपका", "नहीं", "चाहिए", "करना", "करनी", "के", "की", "का", "को", "में", "लिए", "कैसे", "क्या", "कितना", "कितनी", "और", "बताइए", "बताओ", "होगा", "लेना", "साल", "वाला", "वाली", "हूँ", "हूं", "रहा", "रही"]);
const HINGLISH_WORDS = new Set(["hai", "hain", "kya", "mujhe", "mera", "meri", "mere", "humein", "hume", "aap", "aapka", "nahi", "nahin", "chahiye", "karna", "karni", "kaise", "kitna", "kitni", "kitne", "aur", "ka", "ki", "ke", "ko", "mein", "se", "lena", "batao", "bataiye", "bataye", "hoon", "hu", "yeh", "ye", "woh", "wo", "kuch", "saal", "umar", "liye", "wala", "wali", "accha", "acha", "theek", "thik", "kar", "sakta", "sakti", "sakte", "raha", "rahi", "hoga", "hogi", "bhi", "toh", "kab", "kyun", "kaun", "kaunsa", "konsa", "paisa", "paise", "beta", "beti", "bachche", "bacche", "biwi", "ghar", "naukri", "tha", "thi", "diya", "dena", "milega", "milegi", "chahta", "chahti",
  // Chat slang and short spellings ("Plans bta bhai fir tere").
  "bta", "bata", "btao", "bhai", "bhaiya", "fir", "phir", "tere", "tera", "teri", "tujhe", "yaar", "yar", "zara", "jara", "abhi", "jaldi", "bol", "bolo", "dikha", "dikhao", "chal", "chalo", "matlab", "samjha", "samjhao", "haan", "nai", "kr", "krna", "krdo", "kardo", "dedo", "hai?", "h", "acha", "sahi", "wala", "kaunsi", "konsi", "humko", "mujhko", "apna", "apni", "wapas"]);
const ENGLISH_WORDS = new Set(["the", "is", "are", "what", "how", "my", "i", "a", "an", "to", "for", "and", "of", "do", "does", "can", "you", "want", "need", "which", "should", "would", "will", "me", "it", "this", "that", "please", "tell", "about", "with", "have", "has", "am", "be", "if", "when", "why", "who", "your", "we", "our", "in", "on", "best", "plan", "buy"]);

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];

/** The language a typed message is clearly written in, or null when it is too short or mixed to tell (a name, a
 *  number, "ok", a product name). Used to move the whole session to the customer's language. */
export function detectLanguage(text: string): Lang | null {
  const t = (text ?? "").trim();
  if (!t) return null;
  const ta = count(t, TAMIL);
  const dev = count(t, DEVANAGARI);
  const lat = count(t, LATIN);
  if (ta >= 6 && ta > dev && ta > lat) return "ta";
  const w = words(t);
  if (dev >= 6 && dev > lat) {
    const mr = w.filter((x) => MARATHI_WORDS.has(x)).length;
    const hi = w.filter((x) => HINDI_WORDS.has(x)).length;
    if (mr > hi) return "mr";
    if (hi > mr || hi > 0) return "hi";
    return null;
  }
  if (lat > 0 && dev < 3 && ta < 3) {
    const latin = w.filter((x) => /^[a-z]+$/.test(x));
    if (latin.length < 3) return null;
    const hg = latin.filter((x) => HINGLISH_WORDS.has(x)).length;
    const en = latin.filter((x) => ENGLISH_WORDS.has(x)).length;
    if (hg >= 2 && hg >= en) return "hinglish";
    if (en >= 2 && hg <= 1) return "en";
    return null;
  }
  return null;
}

/** The session language after this message: the customer's own language when a typed message is clearly in another
 *  one, else the language they had. Taps and card answers never switch it. */
export function followCustomer(current: Lang, text: string | undefined, typed: boolean): Lang {
  if (!typed || !text) return current;
  const d = detectLanguage(text);
  return d && d !== current ? d : current;
}
