// Lakh and crore in the card's language. Hindi, Hinglish and English keep "lakh"/"crore", which customers
// already read that way; Marathi and Tamil get their own words.
const UNITS: Partial<Record<string, [string, string]>> = { mr: ["लाख", "कोटी"], ta: ["லட்சம்", "கோடி"] };

export function inr(n: number, lang?: string): string {
  const [lakh, crore] = (lang && UNITS[lang]) || ["lakh", "crore"];
  if (n >= 1e7) {
    const v = n / 1e7;
    return `₹${trim(v)} ${crore}`;
  }
  if (n >= 1e5) {
    const v = n / 1e5;
    return `₹${trim(v)} ${lakh}`;
  }
  return `₹${n.toLocaleString("en-IN")}`;
}

export function inrExact(n: number): string {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

function trim(v: number) {
  return Number.isInteger(v) ? String(v) : v.toFixed(v < 10 ? 2 : 1).replace(/\.?0+$/, "");
}

export function cn(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function ageFrom(dobIso: string, today = new Date()): number {
  const d = new Date(dobIso + "T00:00:00");
  let a = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) a--;
  return a;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_BY_LANG: Partial<Record<string, string[]>> = {
  mr: ["जाने", "फेब्रु", "मार्च", "एप्रि", "मे", "जून", "जुलै", "ऑग", "सप्टें", "ऑक्टो", "नोव्हें", "डिसें"],
  ta: ["ஜன", "பிப்", "மார்", "ஏப்", "மே", "ஜூன்", "ஜூலை", "ஆக", "செப்", "அக்", "நவ", "டிச"],
};

// "2026-12-08" (or a full ISO timestamp) → "8 Dec 2026". Deterministic so server and client agree.
export function fmtDate(iso: string, lang?: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${((lang && MONTHS_BY_LANG[lang]) || MONTHS)[m - 1]} ${y}`;
}

// Hide day and month of a date of birth in transcripts: "••/••/1988".
export function maskDob(iso: string): string {
  return `••/••/${iso.slice(0, 4)}`;
}

// Indian digit grouping for an amount being typed: "1500000" → "15,00,000".
export function groupIN(digits: string): string {
  return digits ? Number(digits).toLocaleString("en-IN") : "";
}

// How an extracted field reads on the confirm card: rupees for amounts, "7 Apr 1990" for dates, "Nov 2026" for
// pay periods. Display only; the raw value is what gets saved and compared.
export function fmtField(key: string, value: string, lang?: string): string {
  const v = (value ?? "").trim();
  if (key === "annualIncome" && /^\d+$/.test(v)) return inrExact(Number(v));
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return fmtDate(v, lang);
  const ym = /^(\d{4})-(\d{2})$/.exec(v);
  if (ym && Number(ym[2]) >= 1 && Number(ym[2]) <= 12) return `${((lang && MONTHS_BY_LANG[lang]) || MONTHS)[Number(ym[2]) - 1]} ${ym[1]}`;
  return v;
}
