// Browser client for the FastAPI staff API. The portal holds only a signed staff token, never a Sarvam key.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

const TOKEN_KEY = "uw_token";
const USER_KEY = "uw_user";

export type StaffUser = { id: number; name: string; email: string; role: "underwriter" | "admin"; title: string; active: boolean };

export class ApiError extends Error {
  constructor(public status: number, public detail: unknown) {
    super(typeof detail === "string" ? detail : status === 422 ? "Please check the form" : `Request failed (${status})`);
  }
}

export function getToken() {
  return typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY);
}
export function getStoredUser(): StaffUser | null {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? "null");
  } catch {
    return null;
  }
}
export function storeSession(token: string, user: StaffUser) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}
export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  const tok = getToken();
  if (tok) headers.Authorization = `Bearer ${tok}`;
  let body = init.body;
  if (init.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.json);
  }
  const res = await fetch(`${API_URL}${path}`, { ...init, headers, body, cache: "no-store" });
  if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/v1/staff/session")) {
    clearSession();
    // Outside React here; a full reload to the sign-in page also clears stale state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/login");
  }
  if (!res.ok) {
    let detail: unknown = res.statusText;
    try {
      detail = (await res.json()).detail;
    } catch {}
    throw new ApiError(res.status, detail);
  }
  const ct = res.headers.get("content-type") ?? "";
  return (ct.includes("application/json") ? res.json() : res.blob()) as Promise<T>;
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    const d = e.detail as { problems?: string[] } | string | { msg: string }[] | undefined;
    if (typeof d === "string") return d;
    if (d && !Array.isArray(d) && "problems" in d && d.problems) return d.problems.join("; ");
    if (Array.isArray(d)) return d.map((x) => x.msg).join("; ");
    return e.message;
  }
  return e instanceof Error ? e.message : "Something went wrong";
}
