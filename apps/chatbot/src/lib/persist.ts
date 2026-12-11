import "server-only";
import { backendEnabled, getState, putState } from "./backend";
import { db, type Customer, type Draft, type Session } from "./store";

// With STORE_MODE=backend the chat server keeps no state of its own between requests: every route loads the
// session (and the customer's saved draft and profile) from the backend before it runs and saves it after.
// That makes the chatbot safe on serverless hosts, where consecutive requests can land on different instances.
// Without the backend, the in-memory store is used as before (single dev server).

type Wire = Omit<Session, "confirmTokens" | "usedTokens"> & { confirmTokens: [string, number][]; usedTokens: string[] };

const toWire = (s: Session): Wire => ({ ...s, toolLog: [], confirmTokens: [...s.confirmTokens], usedTokens: [...s.usedTokens] });
const fromWire = (w: Wire): Session => ({ ...w, toolLog: [], confirmTokens: new Map(w.confirmTokens), usedTokens: new Set(w.usedTokens) });

const mobilesOf = (s: Session | undefined) => [...new Set([s?.mobile, s?.pendingMobile].filter(Boolean) as string[])];

export async function hydrate(sessionId: string): Promise<void> {
  if (!backendEnabled() || !sessionId) return;
  try {
    const w = await getState<Wire>(`session:${sessionId}`);
    if (w) {
      const s = fromWire(w);
      const live = db.sessions.get(sessionId);
      if (live) s.toolLog = live.toolLog;
      db.sessions.set(sessionId, s);
    }
    for (const m of mobilesOf(db.sessions.get(sessionId))) {
      const [d, c] = await Promise.all([getState<Draft>(`draft:${m}`), getState<Customer>(`customer:${m}`)]);
      if (d && !(d as { deleted?: boolean }).deleted) db.drafts.set(m, d);
      else db.drafts.delete(m);
      if (c) db.customers.set(m, c);
    }
  } catch (e) {
    console.warn("hydrate failed; using this instance's memory", e);
  }
}

export async function persist(sessionId: string): Promise<void> {
  if (!backendEnabled() || !sessionId) return;
  const s = db.sessions.get(sessionId);
  if (!s) return;
  try {
    const jobs: Promise<unknown>[] = [putState(`session:${sessionId}`, toWire(s))];
    if (s.mobile) {
      const d = db.drafts.get(s.mobile);
      // An empty draft marks "no saved draft" (it was submitted); hydrate treats it as absent.
      jobs.push(putState(`draft:${s.mobile}`, d ?? { deleted: true }));
      const c = db.customers.get(s.mobile);
      if (c) jobs.push(putState(`customer:${s.mobile}`, c));
    }
    await Promise.all(jobs);
  } catch (e) {
    console.warn("persist failed", e);
  }
}
