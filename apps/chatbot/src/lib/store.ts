import { randomUUID } from "crypto";
import type { Lang } from "./types";
import type { ExtractedDoc, ToolLog } from "./backend";

// In-memory demo store (STORE_MODE=memory, the default). With STORE_MODE=backend, applications live in
// the FastAPI backend and this store only keeps conversation state for the mock agent.

// A knowledge-base passage as the Sarvam citation event names it: document file label, page, anchor.
export type KbCite = { doc: string; page?: number; anchor?: string };

export type AppStatus = "SUBMITTED" | "UNDER_REVIEW" | "NEEDS_INFO" | "APPROVED" | "REJECTED";

export type Application = {
  id: string;
  customerMobile: string;
  productId: string;
  productName: string;
  cover: number;
  term: number;
  premium: number;
  status: AppStatus;
  history: { status: AppStatus; at: string }[];
  customerReason?: string;
  infoRequest?: InfoRequest | null;
  // The language the customer applied in. Staff messages are written in it, so its cards use it too.
  lang?: string;
  changeRequests?: { kind: string; status: string }[];
  lastMessage?: string | null;
  details: Record<string, string>;
  dob: string;
};

// What the underwriter asked for: documents (kind "info") or an answer to a lower-cover offer ("counter_offer").
export type InfoRequest = {
  items: string[];
  message: string;
  kind?: "info" | "counter_offer";
  offer?: { sumAssured: number; premium: number; previousCover: number } | null;
};

export type Customer = { mobile: string; name: string; dob: string; city?: string; lang?: Lang };

export type Draft = {
  productId?: string;
  cover?: number;
  term?: number;
  riders: string[];
  premium?: number;
  fields: Record<string, string>;
  version: number;
  step: string;
  progress: number;
};

export type Session = {
  id: string;
  lang: Lang;
  state: string;
  goal?: string;
  dob?: string;
  family?: string;
  income?: string;
  smoker?: boolean;
  shortlisted: string[];
  mobile?: string;
  pendingMobile?: string;
  otpAttempts: number;
  verified: boolean;
  intent?: "apply" | "status";
  draft: Draft;
  formStep: number;
  uploads: string[];
  confirmTokens: Map<string, number>;
  usedTokens: Set<string>;
  submittedId?: string;
  docs: ExtractedDoc[];
  toolLog: ToolLog[];
  outcome?: string;
  fails: number;
  lastActive: number;
  // Live agent (AGENT_MODE=sarvam): the Sarvam conversation for this chat, and the draft version the customer
  // confirmed on the review card. submit_application only runs when it equals the current draft version.
  sarvamConversationId?: string;
  consentVersion?: number;
  // The Confirm tap itself (review item H6): when, for which draft version, and a hash of the single-use token.
  // Sent to the backend with the confirm so the audit log holds the customer's action, not our claim of it.
  consentTap?: { version: number; at: string; tokenHash: string };
  // Live agent only: the last card shown (kind + the plans it was about) and Disha's last reply, so UI tools can
  // refuse a card the customer didn't ask for or that is already on screen.
  // `active` turns false once the customer types instead of using the card, so Disha shows it again rather than
  // pointing at it.
  screen?: { kind: string; ids?: string[]; active?: boolean };
  lastReply?: string;
  // Journey contract (docs/architecture/journey-contract.md): facts beyond the original four, what has happened,
  // and this turn's guard decisions for the `_state` log entry.
  riskAppetite?: "low" | "medium" | "high";
  horizonYears?: number;
  existingCover?: number;
  // The income the customer stated, in rupees, when they gave a figure (the form is pre-filled only from this,
  // never from the band's midpoint).
  annualIncome?: number;
  plansShown?: boolean;
  endedThisTurn?: boolean;
  // Rupee amounts tools and cards produced, plus the customer's own numbers: the premium guard allows only these.
  knownAmounts?: number[];
  turnGuards?: { guard: string; detail: string; tool?: string }[];
  // Which path answered this turn (review item C2/H3): the live model, the deterministic flow code (OTP, form,
  // uploads, review), or "fallback" when the Sarvam call failed and code sent an honest error reply instead.
  turnPath?: "sarvam" | "deterministic" | "fallback";
  // This turn's knowledge-base use, for the `_state` log entry (evals): how many searches Disha ran, every passage
  // the searches offered for citation, and every one the reply cited. The customer sees at most 4 sources, one per
  // document; this keeps them all, page by page, so the grader can tell "searched, cited the wrong page" from
  // "never searched".
  turnKb?: { searches: number; offered: KbCite[]; cited: KbCite[] };
  // The facts Disha was given this turn (the [context] block's needs, missing facts and shortlist), for the `_state`
  // log entry: a best-fit miss can then be traced to what was saved, not guessed at (Pragalbh's brief, 13 Dec).
  turnContext?: { needs: Record<string, unknown>; missing_facts: string[]; shortlisted: string[] };
  // Failed uploads per document slot; after 2, Disha offers a callback instead of a third try.
  reuploads?: Record<string, number>;
  // Set when a heavy turn forced a fresh Sarvam conversation: the next message carries a short recap.
  freshConversation?: boolean;
  // Application ID + date of birth lookups: wrong tries in this chat, and when the pause ends (3 tries, 15 minutes).
  lookupFails?: number;
  lookupLockedUntil?: number;
  // A section edited from the review card goes straight back to review once saved.
  returnToReview?: boolean;
  // A lower-cover offer shown in this chat and not answered yet (from the backend's offer, never the model).
  // Live Langfuse trace bookkeeping (src/lib/langfuse.ts): turns traced so far, when the first one started, and the
  // first customer message (the trace's input). One trace per chat session, like one portal conversation.
  trace?: { turns: number; start: number; input?: string };
  // A change ask waiting for the customer to say which application (request_application_change said which_application).
  pendingChange?: { change: string; details: string };
  openOffer?: { applicationId: string; offeredCover: number; premium: number; previousCover: number };
  // The verified customer's submitted applications as the last status lookup returned them (plan, cover, term,
  // indicative premium, status), so Disha answers "how much is my first premium?" from the record, not a new quote.
  knownApps?: { id: string; product: string; cover: number; term: number; premium: number; status: string }[];
  // The cover picker was reopened mid-application (change cover, term or riders): its Continue returns to the step
  // the customer was on instead of restarting the form.
  coverEditFrom?: string;
  // Code words and quoted text a prompt-injection message planted; no later reply may repeat them.
  planted?: string[];
  // The verified owner's application on file is approved (set by the status step), so saying so is true.
  approvedOnFile?: boolean;
};

type DB = {
  sessions: Map<string, Session>;
  customers: Map<string, Customer>;
  applications: Map<string, Application>;
  drafts: Map<string, Draft>;
  seq: number;
};

const g = globalThis as unknown as { __dishaDb?: DB };

function seed(): DB {
  const db: DB = { sessions: new Map(), customers: new Map(), applications: new Map(), drafts: new Map(), seq: 4820 };
  const ramesh: Customer = { mobile: "9876500001", name: "Ramesh Kumar", dob: "1988-06-14", city: "Lucknow" };
  const priya: Customer = { mobile: "9876500002", name: "Priya Sharma", dob: "1993-02-03", city: "Pune" };
  db.customers.set(ramesh.mobile, ramesh);
  db.customers.set(priya.mobile, priya);
  db.applications.set("SBIL-2026-004812", {
    id: "SBIL-2026-004812", customerMobile: ramesh.mobile, productId: "smart-shield-plus", productName: "SBI Life Smart Shield Plus",
    cover: 10000000, term: 30, premium: 14820, status: "UNDER_REVIEW", dob: ramesh.dob,
    history: [{ status: "SUBMITTED", at: "2026-12-08" }, { status: "UNDER_REVIEW", at: "2026-12-08" }], details: {},
  });
  db.applications.set("SBIL-2026-004779", {
    id: "SBIL-2026-004779", customerMobile: priya.mobile, productId: "smart-platina-plus", productName: "SBI Life Smart Platina Plus",
    cover: 2500000, term: 15, premium: 120000, status: "APPROVED", dob: priya.dob,
    history: [{ status: "SUBMITTED", at: "2026-12-02" }, { status: "UNDER_REVIEW", at: "2026-12-02" }, { status: "APPROVED", at: "2026-12-05" }], details: {},
  });
  db.drafts.set(priya.mobile, {
    productId: "smart-scholar-plus", cover: 1500000, term: 15, riders: [], premium: 108000, fields: { fullName: "Priya Sharma" }, version: 1, step: "collect", progress: 60,
  });
  return db;
}

export const db: DB = g.__dishaDb ?? (g.__dishaDb = seed());

function freshSession(id: string, lang: Lang): Session {
  return {
    id, lang, state: "greet", shortlisted: [], otpAttempts: 0, verified: false,
    draft: { riders: [], fields: {}, version: 0, step: "", progress: 0 }, formStep: 0, uploads: [],
    confirmTokens: new Map(), usedTokens: new Set(), docs: [], toolLog: [], fails: 0, lastActive: Date.now(),
  };
}

export function getSession(id: string, lang: Lang): Session {
  let s = db.sessions.get(id);
  if (!s) {
    s = freshSession(id, lang);
    db.sessions.set(id, s);
  }
  s.lang = lang;
  s.lastActive = Date.now();
  return s;
}

// OTP before personal data, across visits. The chat screen does not restore an old transcript, so a session that
// outlives its screen (a new tab, a reload, a shared computer) must not carry the earlier chat into the new one:
// a turn sent from an empty screen starts a new conversation that keeps only the mobile number (so a saved draft
// can be resumed after a fresh OTP) and forgets every answer, the OTP verification and the Sarvam conversation.
export const OTP_TTL_MS = 30 * 60 * 1000;

export function startNewConversation(s: Session): void {
  const keep = { id: s.id, lang: s.lang, mobile: s.mobile };
  for (const k of Object.keys(s) as (keyof Session)[]) delete (s as Partial<Session>)[k];
  Object.assign(s, freshSession(keep.id, keep.lang), keep.mobile ? { mobile: keep.mobile } : {});
}

// A verification older than OTP_TTL_MS of inactivity lapses: the next personal step asks for a new OTP.
export function expireVerification(s: Session, now = Date.now()): boolean {
  if (!s.verified || now - (s.lastActive ?? 0) <= OTP_TTL_MS) return false;
  s.verified = false;
  s.pendingMobile = undefined;
  s.otpAttempts = 0;
  return true;
}

export function isVerified(s: Session | undefined, now = Date.now()): boolean {
  return !!s?.verified && now - (s.lastActive ?? 0) <= OTP_TTL_MS;
}

export function issueConfirmToken(sessionId: string, version: number): string | null {
  const s = db.sessions.get(sessionId);
  if (!s || s.draft.version !== version) return null;
  const tok = randomUUID();
  s.confirmTokens.set(tok, version);
  return tok;
}

export function nextAppId(): string {
  db.seq += 1;
  return `SBIL-2026-00${db.seq}`;
}

export function appsFor(mobile: string) {
  return [...db.applications.values()].filter((a) => a.customerMobile === mobile);
}
