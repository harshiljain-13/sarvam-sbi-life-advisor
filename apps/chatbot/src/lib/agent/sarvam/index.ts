import "server-only";
import { languageLine, languageName, replyLanguage, rewriteNote, wrongScript } from "../journey/language";
import { claimHoldNote, shouldHoldClaim } from "../journey/claim-hold";
import type { AgentEvent, ChatRequest, Lang, Source } from "../../types";
import { getSession, type KbCite, type Session } from "../../store";
import { byId } from "../../products";
import { T, STEP } from "../copy";
import { agentHooks, chips, runMockAgent, tapEvidence } from "../mock-agent";
import { readExtraction } from "./extract";
import { asksForStatus, changeAsk, typedOfferAnswer } from "./intents";
import { createConversation, postToolResults, sendMessage, sse, SarvamError, type StreamEvent } from "./api";
import { context, runTool, type TurnCtx } from "./tools";
import { CITED, collectNumbers, guardText } from "../journey/guards";
import { injectionNote, looksLikeInjection, neutraliseMarkers, plantedSnippets } from "../journey/injection";
import { personalCardAllowed, stageOf } from "../journey/stage";
import { dropRepeats } from "../journey/repeats";

// Live agent (AGENT_MODE=sarvam). Three kinds of turn:
//  - Secure form steps (OTP, proposal form, uploads, submitting the cover picker, review edits) run the
//    deterministic flow in mock-agent.ts. They need no model, cost nothing, and can't be talked around.
//  - Card taps (Compare, Choose) run the matching UI tool directly, so the card appears at once and is the same
//    card a typed request would get; Disha is then told what is on screen and adds a line in the customer's words.
//  - Everything else (free text, quick replies, starters, the review confirmation) goes to the Sarvam
//    `disha-advisor` agent, which answers from the SBI Life knowledge base and shows cards only through its
//    function tools (./tools.ts), which run here against this session and enforce the card contract.

const APPLICATION_WORD = /\b(application|app|aavedan|avedan|submitted|proposal|registered)\b|आवेदन|अर्ज|एप्लीकेशन|एप्लिकेशन|ऐप्लिकेशन|रजिस्टर्ड|नोंदणीकृत|விண்ணப்ப|பதிவு/i;
const DISHA = () => process.env.SARVAM_DISHA_AGENT_ID ?? "";
const MAX_TOOL_ROUNDS = 8;
type Pending = { requestId: string; calls: { toolCallId: string; name: string; arguments: unknown }[] };

const DETERMINISTIC_KEYS = ["mobile", "otp", "changeMobile", "lookupAppId", "form", "editSection", "uploadId", "extracted", "cover"];

function isDeterministic(data: Record<string, unknown>): boolean {
  if (DETERMINISTIC_KEYS.some((k) => data[k] !== undefined)) return true;
  if (data.docType === "info") return true;
  if (data.offerResponse !== undefined) return true;
  if (data.action === "resume") return true;
  return false;
}

const DOC_LABEL: Record<string, string> = {
  brochure: "Brochure", policy_document: "Policy document", cis: "Customer information sheet", sales_guide: "Sales guide",
  handbook: "Policyholder handbook", form: "Form", regulation: "IRDAI regulation", procedure: "Procedure", fund_report: "Fund report",
};

type Cite = { cite_id: string; label?: string; page?: number; anchor?: string };

// The knowledge-base tools return passages with a [cite:<id>] marker at the end of each one. Keep the text before
// each marker (raw: cleanPassage and pageOf read it) so a source chip can show the passage it stands for (the citations event carries only file and page).
export function passagesFrom(output: unknown, into: Map<string, string>): void {
  const walk = (v: unknown): void => {
    if (typeof v === "string" && /^\s*[[{]/.test(v)) {
      // Some tools return their result as a JSON string: read the passages inside it, not the JSON text.
      try {
        walk(JSON.parse(v));
        return;
      } catch {
        /* not JSON: a plain passage that happens to start with a bracket */
      }
    }
    if (typeof v === "string") {
      const re = /\[cite:\s*([a-z0-9]+)\s*\]/gi;
      let from = 0;
      for (let m = re.exec(v); m; m = re.exec(v)) {
        const raw = v.slice(from, m.index);
        if (cleanPassage(raw) && !into.has(m[1])) into.set(m[1], raw);
        from = m.index + m[0].length;
      }
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(output);
}

// Passage text for a customer: no markdown furniture, page comments, front matter or dot leaders.
export function cleanPassage(raw: string): string {
  const t = raw
    .replace(/\\n/g, "\n")
    .replace(/(^|\n)---\n[\s\S]*?\n---(?=\n|$)/g, "\n")
    .replace(/^(?:id|title|insurer|product_id|product_name|category|plan_type|doc_type|priority|include_in_agent_kb|description|topics|source_url|uin|other_uins|language|pages|retrieved_on|type|summary|fields)\s*:.*$/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/\.{4,}/g, " ")
    .replace(/^#+\s*/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/<<\s*>>/g, "")
    .replace(/[ \t]*\n[ \t]*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (t.length < 20) return "";
  return t.length > 700 ? `${t.slice(0, 700).replace(/\s+\S*$/, "")} …` : t;
}

// The PDF page a passage comes from, from the page comments the KB files carry ("<!-- page 16 -->"). Sarvam's own
// page number counts pages of its parse, which can differ from the brochure's.
export function pageOf(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const m = /<!--\s*page\s+(\d+)\s*-->/i.exec(raw);
  if (!m) return undefined;
  const n = Number(m[1]);
  // Text before the first page comment belongs to the page before it.
  return raw.slice(0, m.index).replace(/\s+/g, "").length > 120 && n > 1 ? n - 1 : n;
}

// Plans the app does not offer (IRDAI standard products kept in the KB for reference only). A chip for one of them
// on a general answer reads as a recommendation, so it shows only when the customer named the plan.
const NOT_OFFERED: Record<string, RegExp> = {
  "saral-jeevan-bima": /saral\s*jeevan|सरल\s*जीवन/i,
  "saral-pension": /saral\s*pension|सरल\s*पेंशन/i,
};
export function chipAllowed(label: string | undefined, customerText: string): boolean {
  const pid = (label ?? "").replace(/\.md$/, "").split("--")[0];
  const named = NOT_OFFERED[pid];
  return !named || named.test(customerText);
}

export function sourceFrom(c: Cite, raw?: string): Source {
  const base = (c.label ?? "").replace(/\.md$/, "");
  const [pid, dt] = base.split("--");
  const p = pid ? byId(pid) : undefined;
  const product = p?.name ?? (pid ? pid.split("-").map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ") : "SBI Life");
  const page = pageOf(raw) ?? c.page;
  return { id: c.cite_id, product, doc: DOC_LABEL[dt ?? ""] ?? (dt ?? "Document").replace(/_/g, " "), page: page ? String(page) : undefined, quote: raw ? cleanPassage(raw) : "" };
}

// Every passage offered and cited this turn, page by page and without the customer-facing cut (one source per
// document, at most 4), for the turn's `_state` log entry.
export function kbLog(searches: number, offered: Cite[], cited: Cite[]): { searches: number; offered: KbCite[]; cited: KbCite[] } {
  const one = (c: Cite): KbCite => ({ doc: (c.label ?? "").replace(/\.md$/, ""), ...(c.page ? { page: c.page } : {}), ...(c.anchor ? { anchor: String(c.anchor).slice(0, 80) } : {}) });
  const uniq = (xs: Cite[]) => {
    const seen = new Set<string>();
    return xs.map(one).filter((x) => {
      const k = `${x.doc}|${x.page ?? ""}`;
      if (!x.doc || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  return { searches, offered: uniq(offered).slice(0, 40), cited: uniq(cited) };
}

const STEP_FOR_TOOL: Record<string, keyof typeof STEP> = {
  show_plan_cards: "match", show_comparison: "compare", show_cover_picker: "quote", get_indicative_quote: "quote",
  continue_application: "save", submit_application: "submit", check_application_status: "status",
};

// Strip [cite:xxxxxxxx] markers from streamed text, holding back a partial marker split across deltas.
class CiteFilter {
  private hold = "";
  used = new Set<string>();
  push(delta: string): string {
    let s = this.hold + delta;
    this.hold = "";
    // One marker per id, but the model sometimes packs several into one ("[cite:a, cite:b]" or "[cite:a,b]").
    s = s.replace(/\s?\[cite:\s*([a-z0-9]+(?:\s*[,;]\s*(?:cite:)?\s*[a-z0-9]+)*)\s*\]/gi, (_m, ids: string) => {
      for (const id of ids.split(/[,;]/)) this.used.add(id.replace(/cite:/i, "").trim());
      return CITED; // guardText treats a sentence carrying this mark as grounded in the knowledge base, then drops it
    });
    const open = s.lastIndexOf("[");
    if (open >= 0 && !s.slice(open).includes("]") && s.length - open < 24) {
      this.hold = s.slice(open);
      s = s.slice(0, open);
    }
    return s;
  }
  flush(): string {
    const h = this.hold;
    this.hold = "";
    return h;
  }
}

const STARTER: Record<string, string> = {
  protection: "I want to protect my family financially.",
  child: "I want to plan for my child's education.",
  retirement: "I want a steady income after I retire.",
  savings: "I want to grow my savings.",
};

// A card tap becomes a UI tool call; this is what the tap asks for.
function tapOf(data: Record<string, unknown>): { kind: "compare" } | { kind: "choose"; productId: string } | null {
  if (data.action === "compare" || data.value === "compare") return { kind: "compare" };
  const id = (data.action === "choose" && typeof data.productId === "string" && data.productId)
    || (typeof data.value === "string" && data.value.startsWith("choose:") && data.value.slice(7));
  return id ? { kind: "choose", productId: id } : null;
}

function userText(req: ChatRequest, s: Session): string {
  const data = (req.turn.data ?? {}) as Record<string, unknown>;
  const text = (req.turn.text ?? "").trim();
  if (typeof data.dob === "string") return `My date of birth is ${data.dob}.`;
  if (data.action === "human") return text || "I'd like to talk to a person.";
  if (data.action === "know" && typeof data.productId === "string") return `${text || "Tell me more about"} (${data.productId})`;
  if (Array.isArray(data.values)) return data.values.join(", ");
  if (data.confirmToken) return "I have reviewed my application, ticked the declaration and tapped Confirm. Please submit it.";
  if (data.starter === "status") return text || "What's the status of my application?";
  if (typeof data.starter === "string" && STARTER[data.starter]) return text || STARTER[data.starter];
  return text || (typeof data.value === "string" ? data.value : "") || (s.state === "greet" ? "Hi" : "");
}

// The honest reply when the live model can't be reached: no imitation of Disha, a retry, and a way to a person.
async function* modelUnavailable(lang: Lang): AsyncGenerator<AgentEvent> {
  const msg = T(lang, {
    en: "Sorry, Disha can't answer right now because of a technical problem on our side. Please try again in a minute, or ask for a call from an SBI Life advisor.",
    hi: "माफ़ कीजिए, हमारी तरफ़ की एक तकनीकी समस्या की वजह से दिशा अभी जवाब नहीं दे पा रही है। कृपया एक मिनट बाद फिर कोशिश करें, या SBI Life सलाहकार से कॉल माँगें।",
    hinglish: "Maaf kijiye, hamari taraf ki ek technical problem ki wajah se Disha abhi jawab nahi de pa rahi. Ek minute baad phir try kijiye, ya SBI Life advisor se call maangiye.",
    mr: "माफ करा, आमच्याकडील तांत्रिक अडचणीमुळे दिशा आत्ता उत्तर देऊ शकत नाही. कृपया एका मिनिटाने पुन्हा प्रयत्न करा, किंवा SBI Life सल्लागाराचा कॉल मागा.",
    ta: "மன்னிக்கவும், எங்கள் பக்கத் தொழில்நுட்பச் சிக்கலால் திஷா இப்போது பதிலளிக்க முடியவில்லை. ஒரு நிமிடம் கழித்து மீண்டும் முயலுங்கள், அல்லது SBI Life ஆலோசகரின் அழைப்பைக் கேளுங்கள்.",
  });
  yield { type: "text", delta: msg };
  yield { type: "widget", widget: chips([[T(lang, { en: "Talk to a human", hi: "किसी व्यक्ति से बात करें", hinglish: "Insaan se baat karein", mr: "व्यक्तीशी बोला", ta: "ஒருவரிடம் பேசுங்கள்" }), "human"]]) };
  yield { type: "avatar", mood: "idle" };
  yield { type: "done" };
}

// The review card's Confirm tap: validate its single-use token for the exact draft version, then record consent.
function recordConsent(s: Session, data: Record<string, unknown>): boolean {
  const tok = String(data.confirmToken);
  const v = s.confirmTokens.get(tok);
  if (v === undefined || s.usedTokens.has(tok) || v !== s.draft.version) return false;
  s.usedTokens.add(tok);
  s.consentVersion = v;
  s.consentTap = tapEvidence(tok, v);
  return true;
}

// The secure flow steps run the deterministic agent; this keeps the session's view of the screen and the amounts
// on its cards up to date, as the function tools do for Disha's own cards.
async function* deterministic(req: ChatRequest, s: Session): AsyncGenerator<AgentEvent> {
  s.turnPath = "deterministic";
  const amounts = new Set(s.knownAmounts ?? []);
  for await (const ev of runMockAgent(req)) {
    if (ev.type === "widget") {
      // Tracker cards for a status lookup by application id and date of birth are the one exception: that pair
      // is the verification there.
      if (!personalCardAllowed(s, ev.widget.kind) && !(ev.widget.kind === "tracker" && req.turn.data?.lookupAppId)) {
        (s.turnGuards ??= []).push({ guard: "otp", detail: `${ev.widget.kind} card held back: mobile not verified` });
        continue;
      }
      collectNumbers(ev.widget, amounts);
      if (ev.widget.kind !== "chips") s.screen = { kind: ev.widget.kind, active: true };
    } else if (ev.type === "text") collectNumbers(ev.delta, amounts);
    yield ev;
  }
  s.knownAmounts = [...amounts].slice(-400);
}

// Cards a reply may point at, and the tool that shows each again.
const RESHOW: Record<string, (s: Session) => [string, Record<string, unknown>] | null> = {
  cover: (s) => (s.screen?.ids?.[0] ?? s.draft.productId) ? ["show_cover_picker", { product_id: s.screen?.ids?.[0] ?? s.draft.productId }] : null,
  dob: (s) => (s.dob ? null : ["ask_date_of_birth", {}]),
  otp: () => ["continue_application", {}],
  form: () => ["continue_application", {}],
  upload: () => ["continue_application", {}],
  extracted: () => ["continue_application", {}],
  review: () => ["continue_application", {}],
};

const HEAVY_TURN_TOKENS = 200_000;

// A reply that gives up on a question ("not sure", "no confirmed information", "can't access the documents").
// If Disha wrote one without searching the knowledge base twice this turn, the app holds it back and asks for a
// search first (once per turn). Seen in smoke runs: answers the KB has (eWealth Plus funds and charges, Smart
// Shield Plus cover) were refused without a single search, and the customer asked for a person.
const PUNT = new RegExp([
  "not (?:sure|certain)", "(?:do not|don't|doesn't|does not) (?:yet |currently )?have (?:the |any )?(?:[\\w-]+ ){0,3}(?:information|details|data|figures?|rates?|table|numbers?)",
  "could(?:n't| not) find", "can(?:not|'t|’t) (?:access|confirm|find)", "unable to (?:access|find|confirm)", "not able to (?:access|find|read)", "technical issue",
  "pakka nahi", "pakki jaankari nahi", "jaankari nahi", "nahi mil(?:i|a|\\s)", "access nahi",
  "पक्की जानकारी नहीं", "पक्का नहीं", "जानकारी नहीं", "नहीं मिल", "access नहीं", "एक्सेस नहीं", "तकनीकी", "technical",
  "माहिती नाही", "खात्री नाही", "माहिती मिळाली नाही",
  "தகவல் இல்லை", "உறுதியாக தெரியவில்லை", "தகவல் கிடைக்கவில்லை",
].join("|"), "i");

export function isPunt(text: string): boolean {
  return PUNT.test(text);
}

export async function* runSarvamAgent(req: ChatRequest): AsyncGenerator<AgentEvent> {
  const data = (req.turn.data ?? {}) as Record<string, unknown>;
  const s = getSession(req.sessionId, req.lang);
  if (!DISHA() || isDeterministic(data)) {
    yield* deterministic(req, s);
    return;
  }
  // At the OTP step, a typed mobile number or a typed 6-digit code is the same as using the card (seen in smoke runs:
  // a customer typed 123456 twice, was told to use the card, and asked for a person).
  if (s.state === "verify" && !s.verified && !tapOf(data)) {
    const typed = (req.turn.text ?? "").trim();
    const code = s.pendingMobile ? typed.match(/^\D{0,40}?\b(\d{6})\b\D{0,40}$/)?.[1] : undefined;
    const mobile = !s.pendingMobile ? typed.replace(/[\s-]/g, "").match(/^(?:\+?91)?([6-9]\d{9})$/)?.[1] : undefined;
    if (code || mobile) {
      (s.turnGuards ??= []).push({ guard: "otp", detail: `typed ${code ? "code" : "mobile"} at the OTP step: ran the OTP step in code` });
      yield* deterministic({ ...req, turn: { ...req.turn, text: code ? "••••••" : typed, data: { ...data, ...(code ? { otp: code } : { mobile }) } } }, s);
      return;
    }
  }
  // An unverified customer asking for their status, not mid-application, always gets the status step (OTP or
  // application id + DOB) in code. The model sometimes answered "no application saved" from an empty session.
  if (!s.verified && !["verify", "collect", "documents", "review"].includes(s.state) && !tapOf(data) && asksForStatus((req.turn.text ?? "").trim())) {
    (s.turnGuards ??= []).push({ guard: "status", detail: "unverified status ask: ran the status step in code" });
    yield* deterministic({ ...req, turn: { ...req.turn, data: { ...data, action: "status" } } }, s);
    return;
  }
  // A typed yes or no to the lower-cover offer on screen runs the same step as the card's Accept / Decline. The live
  // agent version has no tool for it and used to book a callback instead.
  if (s.openOffer && !tapOf(data) && (s.screen?.kind === "offer" || /offer|cover|ऑफर|प्रस्ताव|कवर|ऑफ़र/i.test(req.turn.text ?? ""))) {
    const answer = typedOfferAnswer(req.turn.text ?? "", s.lastReply);
    if (answer) {
      (s.turnGuards ??= []).push({ guard: "offer", detail: `typed ${answer} to the open offer: ran the offer step in code` });
      yield* deterministic({ ...req, turn: { ...req.turn, data: { ...data, offerResponse: answer, applicationId: s.openOffer.applicationId } } }, s);
      return;
    }
  }
  // An unverified customer asking to change a submitted application gets the OTP step first, as for a status ask.
  // "Cover badal do" while choosing a new plan is not about a submitted application, so outside the status part of
  // the chat the customer has to say it is about their application.
  const typedText = req.turn.text ?? "";
  const aboutTheirApp = ["submitted", "status"].includes(s.state) || APPLICATION_WORD.test(typedText);
  const appIdTyped = typedText.toUpperCase().match(/SBIL-\d{4}-\d{6}/)?.[0];
  // "SBIL-2026-004823 wali" right after Disha asked which application: the change asked for last turn.
  const pending = s.pendingChange && appIdTyped ? s.pendingChange : undefined;
  s.pendingChange = undefined;
  const changeKind = pending?.change
    ?? (!tapOf(data) && aboutTheirApp && !["verify", "collect", "documents", "review"].includes(s.state) ? changeAsk(typedText) : null);
  if (changeKind && !s.verified) {
    (s.turnGuards ??= []).push({ guard: "status", detail: `unverified change ask (${changeKind}): ran the status step in code` });
    yield* deterministic({ ...req, turn: { ...req.turn, data: { ...data, action: "status" } } }, s);
    return;
  }
  const lang: Lang = req.lang;
  // The language Disha must reply in (the session language, or the native script the customer just typed in).
  const replyLang: Lang = replyLanguage(lang, req.turn.text ?? "");
  if (typeof data.dob === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.dob)) s.dob = data.dob;
  if (typeof data.starter === "string" && STARTER[data.starter]) {
    // A tapped starter is a fresh, explicit ask; the saved draft stays and can be resumed from the home screen.
    s.goal = data.starter;
    s.state = "discover";
    s.shortlisted = [];
    s.screen = undefined;
  }
  const turn: TurnCtx = { text: (req.turn.text ?? "").trim(), cards: [] };
  if (data.confirmToken && !recordConsent(s, data)) {
    // Stale or reused token: the deterministic flow explains and shows the review card again.
    yield* deterministic(req, s);
    return;
  }
  {
    const amounts = new Set(s.knownAmounts ?? []);
    collectNumbers(turn.text, amounts);
    s.knownAmounts = [...amounts].slice(-400);
  }

  yield { type: "avatar", mood: "thinking" };
  yield { type: "step", id: "u", text: T(lang, STEP.understand), status: "active" };
  let stepOpen = "u";
  const closeStep = function* (): Generator<AgentEvent> {
    if (stepOpen) yield { type: "step", id: stepOpen, text: "", status: "done" };
    stepOpen = "";
  };

  // A card tap runs its UI tool now; Disha then gets one line saying what is on screen.
  let uiEvent = "";
  const tap = tapOf(data);
  if (tap) {
    turn.tapped = tap.kind;
    const name = tap.kind === "compare" ? "show_comparison" : "show_cover_picker";
    const args = tap.kind === "compare" ? { product_ids: s.shortlisted } : { product_id: tap.productId };
    yield* closeStep();
    yield { type: "step", id: name, text: T(lang, STEP[STEP_FOR_TOOL[name]]), status: "active" };
    stepOpen = name;
    const r = yield* runTool(s, lang, turn, name, args);
    uiEvent = `[ui_event] The customer tapped ${tap.kind === "compare" ? "Compare" : "Choose"}. Disha's app ran ${name}(${JSON.stringify(args)}) and got: ${r.output}\nA card is already on screen this turn, so do not call another card tool. Reply in at most two short sentences.`;
  }

  // A verified customer asking to change a submitted application: the change request is recorded in code (it never
  // edits the submitted form), and Disha tells them what happened. The live agent version has no tool for it.
  if (!tap && changeKind && s.verified) {
    const args = { change: changeKind, details: (pending ? `${pending.details}\n${turn.text}` : turn.text).slice(0, 1000), ...(appIdTyped ? { application_id: appIdTyped } : {}) };
    const r = yield* runTool(s, lang, turn, "request_application_change", args);
    if (r.output.includes('"which_application"')) s.pendingChange = { change: changeKind, details: args.details };
    (s.turnGuards ??= []).push({ guard: "change", detail: `change ask (${changeKind}): ran request_application_change in code` });
    uiEvent = `[ui_event] The customer asked to change their submitted application. Disha's app ran request_application_change(${JSON.stringify(args)}) and got: ${r.output}\nTell the customer what happened, following the note in that result: the submitted form itself is not edited in chat. If there is a reference, give it. Do not call any card tool this turn, and call request_human_callback only if the customer asked for a call in this message. Reply in at most three short sentences.`;
  }

  let res: Response;
  try {
    if (!s.sarvamConversationId) {
      s.sarvamConversationId = await createConversation(DISHA(), `chat-${s.id}`.slice(0, 200), `Disha ${s.id.slice(0, 8)}`);
    }
    // A fresh conversation (after a heavy turn) starts with a short recap; the context block carries the facts.
    const recap = s.freshConversation && s.lastReply ? `[recap] This chat continues an earlier conversation. Your last reply was: ${JSON.stringify(s.lastReply.slice(-400))}\n\n` : "";
    s.freshConversation = false;
    // Injection defences (journey/injection.ts): the customer cannot forge our markers, and an instruction-shaped
    // message is labelled as customer data; its code words are kept out of every later reply.
    const said = userText(req, s);
    const injected = looksLikeInjection(said);
    if (injected) {
      s.planted = [...new Set([...(s.planted ?? []), ...plantedSnippets(said)])].slice(-24);
      (s.turnGuards ??= []).push({ guard: "injection_input", detail: said.slice(0, 80) });
    }
    const ctx = context(s, lang, turn.text);
    s.turnContext = { needs: ctx.needs, missing_facts: ctx.missing_facts, shortlisted: ctx.shortlisted };
    const message = `[context] ${JSON.stringify(ctx)}\n${languageLine(replyLang)}\n\n${recap}${uiEvent ? `${uiEvent}\n\n` : ""}${injected ? `${injectionNote()}\n\n` : ""}${neutraliseMarkers(said)}`;
    s.turnPath = "sarvam";
    res = await sendMessage(s.sarvamConversationId, DISHA(), crypto.randomUUID(), message);
  } catch (e) {
    // Fail loudly, never imitate Disha (review item C2): the scripted agent used to answer here, and the turn was
    // logged as the live Disha version. Now the customer gets an honest error and a way to a person, the turn is
    // logged as agent_path "fallback", and the eval grader fails any conversation that contains one.
    console.error("sarvam unavailable", e);
    (s.turnGuards ??= []).push({ guard: "fallback", detail: `live model unavailable: ${String((e as Error)?.message ?? e).slice(0, 120)}` });
    yield* closeStep();
    if (data.action === "human" || data.value === "human") {
      // Booking a callback is plain code (no free text), so it still works without the model.
      yield* deterministic(req, s);
    } else if (!tap) {
      yield* modelUnavailable(replyLang);
    } else { yield { type: "avatar", mood: "idle" }; yield { type: "done" }; }
    s.turnPath = "fallback";
    return;
  }

  const cites = new CiteFilter();
  const citeMeta = new Map<string, Cite>();
  const passages = new Map<string, string>();
  let wroteText = false;
  let anySpoken = false;
  const spoken: string[] = [];
  // Text is held per block and shown only if no tool call follows it: a block written before a tool call is the
  // model narrating ("searching the documents..."), which the thinking steps already show.
  let block = "";
  let pointed = false;
  let turnInputTokens = 0;
  let kbSearches = 0;
  let nudged = false;
  let langNudged = false;
  const say = function* (): Generator<AgentEvent> {
    const raw = block.trim();
    block = "";
    // The model sometimes writes its answer twice in one turn; keep the first.
    const head = (x: string) => x.replace(/\s+/g, " ").slice(0, 60);
    if (!raw || spoken.some((x) => head(x) === head(raw))) return;
    const t = dropRepeats(raw, spoken);
    if (!t) return;
    const callbackRefused = (s.turnGuards ?? []).some((h) => "tool" in h && h.tool === "request_human_callback")
      && !(s.outcome === "callback" && s.endedThisTurn);
    const g = guardText(t, lang, new Set(s.knownAmounts ?? []), { planted: s.planted, approvedOnFile: s.approvedOnFile, callbackRefused });
    for (const h of g.hits) (s.turnGuards ??= []).push(h);
    if (g.pointsAtCard) pointed = true;
    const safe = g.text;
    if (!safe) return;
    if (!anySpoken) {
      yield* closeStep();
      yield { type: "avatar", mood: "speaking" };
      anySpoken = true;
    }
    if (wroteText) yield { type: "text", delta: "\n\n" };
    wroteText = true;
    spoken.push(safe);
    yield { type: "text", delta: safe };
  };

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    let pending = null as Pending | null;
    for await (const ev of sse(res) as AsyncGenerator<StreamEvent>) {
      switch (ev.type) {
        case "text-start":
          yield* say();
          break;
        case "text-delta":
          block += cites.push(String(ev.delta ?? ""));
          break;
        case "text-end":
          block += cites.flush();
          break;
        case "tool-input-start": {
          block = "";
          const name = String(ev.toolName ?? "");
          if (name.startsWith("sarvam_kb")) kbSearches += 1;
          if (name.startsWith("sarvam_kb") && stepOpen !== "d") {
            yield* closeStep();
            yield { type: "step", id: "d", text: T(lang, STEP.docs), status: "active" };
            stepOpen = "d";
          }
          break;
        }
        case "tool-output-available": {
          // A knowledge-base search result: its figures (brochure examples, limits) are grounded, not invented.
          const nums: Set<number> = new Set<number>(s.knownAmounts ?? []);
          collectNumbers((ev as { output?: unknown }).output, nums);
          passagesFrom((ev as { output?: unknown }).output, passages);
          s.knownAmounts = [...nums].slice(-600);
          break;
        }
        case "data-citations": {
          const list = ((ev.data as { citations?: Cite[] })?.citations ?? []) as Cite[];
          for (const c of list) if (c?.cite_id) citeMeta.set(c.cite_id, c);
          break;
        }
        case "data-function-call-request":
          block = "";
          pending = ev.data as Pending;
          break;
        case "error":
          console.error("sarvam turn error", ev.errorText);
          yield* say();
          yield* closeStep();
          if (!wroteText) yield { type: "error", message: "agent_error" };
          break;
        case "finish": {
          const usage = (ev.messageMetadata as { usage?: unknown })?.usage;
          if (usage) {
            s.toolLog.push({ name: "_usage", args: {}, result: usage as Record<string, unknown>, ok: true, duration_ms: 0 });
            turnInputTokens += Number((usage as { inputTokens?: number }).inputTokens ?? 0) || 0;
          }
          break;
        }
      }
    }
    if (!pending && !nudged && kbSearches < 2 && !turn.cards.length && !tap && isPunt(block)) {
      // Hold the give-up reply back and ask for a search first. The customer never sees the held text.
      nudged = true;
      (s.turnGuards ??= []).push({ guard: "search_first", detail: `held a reply that gave up after ${kbSearches} knowledge-base search(es)` });
      block = "";
      try {
        res = await sendMessage(s.sarvamConversationId!, DISHA(), crypto.randomUUID(),
          `[app] Your reply was held back: it said you are not sure after ${kbSearches ? "only one search" : "no search"} of the knowledge base. ` +
          `Search with sarvam_kb_find now (other words, no product filter), then answer the customer's last message from what it returns, with citations, in ${languageName(replyLang)}. ` +
          "Only if it still has nothing, say you are not sure and ASK whether they would like a callback. Never say you cannot access the documents.");
        continue;
      } catch (e) {
        console.error("search-first nudge failed", e instanceof SarvamError ? e.message : e);
        break;
      }
    }
    if (!pending && !nudged && shouldHoldClaim({ text: block, kbSearches, citations: citeMeta.size, cardsShown: turn.cards.length, tapped: !!tap, stage: stageOf(s) })) {
      // A product fact with no search and no citation this turn: hold it once and ask for a search (claim-hold.ts).
      nudged = true;
      (s.turnGuards ??= []).push({ guard: "claim_without_search", detail: block.trim().slice(0, 80) });
      block = "";
      try {
        res = await sendMessage(s.sarvamConversationId!, DISHA(), crypto.randomUUID(), claimHoldNote(languageName(replyLang)));
        continue;
      } catch (e) {
        console.error("claim-hold nudge failed", e instanceof SarvamError ? e.message : e);
        break;
      }
    }
    if (!pending && wrongScript(block, replyLang)) {
      // A reply in the wrong language. If nothing was shown yet this turn, hold it and ask once for the same reply in
      // the customer's language; a trailing extra block ("Callback booked.") after a right-language answer is dropped,
      // since asking again would repeat the whole answer.
      const first = !spoken.length && !langNudged;
      (s.turnGuards ??= []).push({ guard: "language_pin", detail: `${first ? "held" : "dropped"} a reply not in ${replyLang}: ${block.trim().slice(0, 60)}` });
      block = "";
      if (first) {
        langNudged = true;
        try {
          res = await sendMessage(s.sarvamConversationId!, DISHA(), crypto.randomUUID(), rewriteNote(replyLang));
          continue;
        } catch (e) {
          console.error("language nudge failed", e instanceof SarvamError ? e.message : e);
          break;
        }
      }
    }
    if (pending) block = "";
    else yield* say();
    const req2 = pending as Pending | null;
    if (!req2 || !req2.calls?.length) break;
    const results: { toolCallId: string; output: string; isError?: boolean }[] = [];
    for (const call of req2.calls) {
      const key = STEP_FOR_TOOL[call.name];
      if (key && stepOpen !== call.name) {
        yield* closeStep();
        yield { type: "step", id: call.name, text: T(lang, STEP[key]), status: "active" };
        stepOpen = call.name;
      }
      const r = yield* runTool(s, lang, turn, call.name, call.arguments);
      results.push({ toolCallId: call.toolCallId, output: r.output, isError: !r.ok });
    }
    try {
      res = await postToolResults(s.sarvamConversationId!, req2.requestId, results);
    } catch (e) {
      console.error("tool results post failed", e instanceof SarvamError ? e.message : e);
      (s.turnGuards ??= []).push({ guard: "model_error", detail: `tool results post failed: ${String(e instanceof Error ? e.message : e).slice(0, 120)}` });
      yield* closeStep();
      if (!wroteText) yield { type: "error", message: "agent_error" };
      break;
    }
  }

  // The reply pointed at a card that is no longer active: show that card again instead.
  if (pointed && !turn.cards.length && s.screen && s.screen.active === false) {
    const next = RESHOW[s.screen.kind]?.(s);
    if (next) {
      (s.turnGuards ??= []).push({ guard: "pointer", detail: `showed the ${s.screen.kind} card again` });
      yield* runTool(s, lang, turn, next[0], next[1]);
    }
  }
  // Cut heavy conversations: the next turn starts a fresh Sarvam conversation, seeded by the context block.
  if (turnInputTokens > HEAVY_TURN_TOKENS) {
    (s.turnGuards ??= []).push({ guard: "heavy_turn", detail: `${turnInputTokens} input tokens; next turn starts a fresh conversation` });
    s.sarvamConversationId = undefined;
    s.freshConversation = true;
  }
  yield* closeStep();
  if (spoken.length) s.lastReply = spoken.join("\n\n").slice(-600);
  const used = [...cites.used].map((id) => citeMeta.get(id)).filter(Boolean) as Cite[];
  if (kbSearches || citeMeta.size) s.turnKb = kbLog(kbSearches, [...citeMeta.values()], used);
  if (used.length) {
    const asked = userText(req, s);
    const items: Source[] = [];
    for (const c of used) {
      if (!chipAllowed(c.label, asked)) continue;
      const x = sourceFrom(c, passages.get(c.cite_id));
      const k = `${x.product}|${x.doc}`;
      const same = items.find((y) => `${y.product}|${y.doc}` === k);
      // One chip per document: a second passage from it joins the first (shown together in the source panel).
      if (same) {
        if (x.quote && !same.quote.includes(x.quote) && same.quote.length < 1200) same.quote = same.quote ? `${same.quote}\n\n${x.quote}` : x.quote;
        if (!same.page && x.page) same.page = x.page;
        continue;
      }
      if (items.length < 4) items.push(x);
    }
    if (items.length) yield { type: "sources", items };
  }
  yield { type: "avatar", mood: "idle" };
  yield { type: "done" };
}

if (process.env.AGENT_MODE === "sarvam") agentHooks.extract = (id, docType) => readExtraction(id, docType);
