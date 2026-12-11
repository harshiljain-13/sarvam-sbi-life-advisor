export function inr(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "-";
  if (n >= 1e7) return `₹${+(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${+(n / 1e5).toFixed(2)} L`;
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}
export function inrExact(n: number | string | null | undefined): string {
  const v = typeof n === "string" ? Number(n) : n;
  if (v == null || Number.isNaN(v)) return "-";
  return `₹${Math.round(v).toLocaleString("en-IN")}`;
}

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "-";
  const s = Math.round((now - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function slaLeft(due: string | null | undefined, now = Date.now()): { text: string; breached: boolean; soon: boolean } {
  if (!due) return { text: "-", breached: false, soon: false };
  const mins = Math.round((Date.parse(due) - now) / 60000);
  const abs = Math.abs(mins);
  const text = abs < 60 ? `${abs}m` : abs < 48 * 60 ? `${Math.floor(abs / 60)}h ${abs % 60}m` : `${Math.round(abs / 1440)}d`;
  return { text: mins < 0 ? `${text} over` : `${text} left`, breached: mins < 0, soon: mins >= 0 && mins < 240 };
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
export function dateOnly(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = iso.length === 10 ? new Date(iso + "T00:00:00") : new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export const LANGS: Record<string, string> = { en: "English", hi: "Hindi", hinglish: "Hinglish", mr: "Marathi", ta: "Tamil" };
export const LANG_SHORT: Record<string, string> = { en: "EN", hi: "हि", hinglish: "Hing", mr: "मरा", ta: "த" };

export const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  confirmed: "Confirmed",
  submitted: "Submitted",
  underwriting_done: "New",
  in_review: "In review",
  awaiting_customer: "Awaiting customer",
  approved: "Approved",
  rejected: "Rejected",
};

export const PRODUCTS: Record<string, string> = {
  "smart-shield-plus": "Smart Shield Plus",
  "eshield-insta": "eShield Insta",
  "smart-platina-plus": "Smart Platina Plus",
  "ewealth-plus": "eWealth Plus",
  "smart-platina-young-achiever": "Smart Platina Young Achiever",
  "smart-scholar-plus": "Smart Scholar Plus",
  "smart-annuity-plus": "Smart Annuity Plus",
  "retire-smart-plus": "Retire Smart Plus",
};

export function ageFrom(dob: string | null | undefined): number | null {
  if (!dob) return null;
  const d = new Date(dob + "T00:00:00");
  const n = new Date();
  return n.getFullYear() - d.getFullYear() - (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate()) ? 1 : 0);
}
