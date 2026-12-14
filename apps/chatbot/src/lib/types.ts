export type Lang = "en" | "hi" | "hinglish" | "mr" | "ta";

export type Source = { id: string; product: string; doc: string; page?: string; quote: string };

export type PlanCardData = {
  id: string;
  name: string;
  category: string;
  tagline: string;
  why: string;
  highlights: string[];
  source: Source;
  price?: string;
  priceNote?: string;
};

export type Widget =
  | { kind: "chips"; id: string; options: { label: string; value: string }[]; multi?: boolean }
  | { kind: "plans"; id: string; plans: PlanCardData[] }
  | { kind: "compare"; id: string; title: string; columns: string[]; productIds?: string[]; rows: { label: string; values: string[]; differs: boolean }[] }
  | {
      kind: "cover";
      id: string;
      productId: string;
      productName: string;
      cover: number;
      term: number;
      minCover: number;
      maxCover: number;
      minTerm: number;
      maxTerm: number;
      age?: number;
      isTerm?: boolean;
      // Smart Annuity Plus: the slider is the one-time purchase price and the big number is the pension it buys.
      annuity?: boolean;
      suggested?: [number, number];
      riders: { id: string; label: string; desc?: string }[];
      // Riders already on the draft when the picker is reopened mid-application.
      selectedRiders?: string[];
    }
  | { kind: "dob"; id: string }
  | { kind: "otp"; id: string; demoOtp: string; mobile?: string; purpose?: "apply" | "status" }
  | { kind: "form"; id: string; step: number; total: number; title: string; fields: FormField[] }
  | { kind: "upload"; id: string; docType: "id" | "income" | "info"; title: string; applicationId?: string }
  | { kind: "extracted"; id: string; docLabel: string; fields: { key: string; label: string; value: string; confidence: number; mismatch?: string; entered?: string }[] }
  // entered: what the customer typed, when the document says something else; the customer must pick one of the two
  | { kind: "review"; id: string; draftVersion: number; sections: { id: string; title: string; rows: { label: string; value: string }[] }[]; declaration: string }
  // A lower cover the underwriter can approve. Numbers come from the backend's offer, never from the model.
  | { kind: "offer"; id: string; applicationId: string; product: string; previousCover: number; offeredCover: number; premium: number; lang?: Lang }
  | {
      kind: "tracker";
      id: string;
      // The application's language; the card's own labels use it (else the UI language).
      lang?: Lang;
      applicationId: string;
      product: string;
      stages: { label: string; state: "done" | "current" | "todo" | "rejected"; date?: string }[];
      pdfUrl?: string;
      celebrate?: boolean;
      next?: string;
      // SMS / WhatsApp copies of a staff decision. Previews only: nothing is sent outside the chat.
      notices?: { channel: "sms" | "whatsapp"; text: string }[];
    };

export type FormField = {
  key: string;
  label: string;
  // pincode: 6 digits, looks up city/state/localities · locality: dropdown of post offices for that pincode
  // money: Indian digit grouping · date: DD/MM/YYYY · height: cm or ft+in · multi: several chips
  type: "text" | "select" | "multi" | "number" | "tel" | "email" | "money" | "pincode" | "locality" | "date" | "height";
  placeholder?: string;
  options?: string[];
  exclusive?: string; // multi: the option that clears the others ("None")
  pattern?: string;
  hint?: string;
  value?: string;
  autoComplete?: string;
  maxLength?: number;
  min?: number; // number/money/height value, or age in years for date
  max?: number;
  upper?: boolean;
  optional?: boolean;
  error?: string; // shown when the value fails validation
  echo?: "plain" | "mask"; // include in the one-line summary bubble after Continue
  echoLabel?: string; // short label shown before the value in that bubble ("Tobacco: No"), for answers that mean nothing alone
  showIf?: { key: string; minor?: boolean; includes?: string };
};

export type AgentEvent =
  | { type: "step"; id: string; text: string; status: "active" | "done" }
  | { type: "text"; delta: string }
  | { type: "sources"; items: Source[] }
  | { type: "widget"; widget: Widget }
  | { type: "avatar"; mood: AvatarMood }
  | { type: "error"; message: string }
  // The customer wrote in another language: the session (switcher, cards, replies) moves to it from this turn.
  | { type: "lang"; lang: Lang }
  | { type: "done" };

export type AvatarMood = "idle" | "listening" | "thinking" | "speaking" | "happy" | "concerned";

export type UserTurn = { text: string; data?: Record<string, unknown>; widgetId?: string };

// `fresh`: the customer's screen shows no earlier messages (a new tab, a reload or New chat), so this turn starts
// a new conversation on the server.
export type ChatRequest = { sessionId: string; lang: Lang; turn: UserTurn; resume?: boolean; fresh?: boolean };
