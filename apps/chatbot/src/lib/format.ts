export function inr(n: number): string {
  if (n >= 1e7) {
    const v = n / 1e7;
    return `₹${trim(v)} crore`;
  }
  if (n >= 1e5) {
    const v = n / 1e5;
    return `₹${trim(v)} lakh`;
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
