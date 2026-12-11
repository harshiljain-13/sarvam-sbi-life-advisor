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
};

export type Widget =
  | { kind: "chips"; id: string; options: { label: string; value: string }[]; multi?: boolean }
  | { kind: "plans"; id: string; plans: PlanCardData[] }
  | { kind: "compare"; id: string; title: string; columns: string[]; rows: { label: string; values: string[]; differs: boolean }[] }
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
      riders: { id: string; label: string }[];
    }
  | { kind: "dob"; id: string }
  | { kind: "otp"; id: string; demoOtp: string; mobile?: string }
  | { kind: "form"; id: string; step: number; total: number; title: string; fields: FormField[] }
  | { kind: "upload"; id: string; docType: "id" | "income"; title: string }
  | { kind: "extracted"; id: string; docLabel: string; fields: { key: string; label: string; value: string; confidence: number; mismatch?: string }[] }
  | { kind: "review"; id: string; draftVersion: number; sections: { id: string; title: string; rows: { label: string; value: string }[] }[]; declaration: string }
  | { kind: "tracker"; id: string; applicationId: string; product: string; stages: { label: string; state: "done" | "current" | "todo" | "rejected"; date?: string }[]; pdfUrl?: string; celebrate?: boolean };

export type FormField = {
  key: string;
  label: string;
  type: "text" | "select" | "number" | "tel";
  placeholder?: string;
  options?: string[];
  pattern?: string;
  hint?: string;
  value?: string;
};

export type AgentEvent =
  | { type: "step"; id: string; text: string; status: "active" | "done" }
  | { type: "text"; delta: string }
  | { type: "sources"; items: Source[] }
  | { type: "widget"; widget: Widget }
  | { type: "avatar"; mood: AvatarMood }
  | { type: "error"; message: string }
  | { type: "done" };

export type AvatarMood = "idle" | "listening" | "thinking" | "speaking" | "happy" | "concerned";

export type UserTurn = { text: string; data?: Record<string, unknown>; widgetId?: string };

export type ChatRequest = { sessionId: string; lang: Lang; turn: UserTurn; resume?: boolean };
