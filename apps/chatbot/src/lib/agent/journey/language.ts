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
