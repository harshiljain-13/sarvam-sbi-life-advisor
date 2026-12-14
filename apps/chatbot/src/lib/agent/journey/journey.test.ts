import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getSession, type Session } from "../../store";
import type { AgentEvent, Lang } from "../../types";
import { rankPlans } from "../cards";
import { STEP } from "../copy";
import { collect, englishChoices, formSteps, repriceDraft, review, reviewWidget, trackerFor } from "../mock-agent";
import { runTool, type TurnCtx } from "../sarvam/tools";
import { guardText } from "./guards";
import { INTERNAL_LABEL_PATTERNS } from "./labels";
import { missingFacts, personalCardAllowed, stageGate, stageOf } from "./stage";

let n = 0;
function session(patch: Partial<Session> = {}): Session {
  const s = getSession(`test-${n++}`, "en");
  Object.assign(s, patch);
  return s;
}
const turn = (text = "", extra: Partial<TurnCtx> = {}): TurnCtx => ({ text, cards: [], ...extra });

async function run(s: Session, name: string, args: Record<string, unknown>, t: TurnCtx, lang: Lang = "en") {
  const events: AgentEvent[] = [];
  const gen = runTool(s, lang, t, name, args);
  for (;;) {
    const { value, done } = await gen.next();
    if (done) return { ...value, result: JSON.parse(value.output) as Record<string, unknown>, events };
    events.push(value);
  }
}

async function drain(gen: AsyncGenerator<AgentEvent, unknown>): Promise<AgentEvent[]> {
  const out: AgentEvent[] = [];
  for await (const ev of gen) out.push(ev);
  return out;
}

const known = (s: Session) => ({ goal: "protection", dob: "1992-04-10", family: "spouse_kids", income: "10to25", smoker: false, existingCover: 0, ...s });

describe("stage", () => {
  it("is worked out from the session", () => {
    expect(stageOf(undefined)).toBe("A");
    expect(stageOf(session())).toBe("A");
    expect(stageOf(session({ goal: "protection" }))).toBe("B");
    expect(stageOf(session({ state: "explore" }))).toBe("C");
    expect(stageOf(session({ state: "cover" }))).toBe("F");
    expect(stageOf(session({ state: "verify", intent: "apply" }))).toBe("H1");
    expect(stageOf(session({ state: "verify", intent: "status" }))).toBe("I");
    expect(stageOf(session({ state: "collect" }))).toBe("H2");
    expect(stageOf(session({ state: "documents" }))).toBe("H3");
    expect(stageOf(session({ state: "review" }))).toBe("H4");
    expect(stageOf(session({ state: "submitted", submittedId: "SBIL-1", outcome: "applied" }))).toBe("H5");
    expect(stageOf(session({ state: "review", endedThisTurn: true }))).toBe("X");
  });

  it("lists missing facts in discovery order", () => {
    expect(missingFacts(session({ goal: "protection" }))).toEqual(["dependants", "date_of_birth", "income_band"]);
    expect(missingFacts(session({ goal: "savings", dob: "1990-01-01", income: "10to25" }))).toEqual(["risk_appetite", "horizon_years"]);
  });
});

describe("stage gate", () => {
  it("books a callback only when the customer wants one", () => {
    const gate = (text: string, patch: Partial<Session> = {}) => stageGate(session({ goal: "protection", ...patch }), "request_human_callback", text, false);
    // The KB gold set's five: product and service questions the knowledge base answers.
    for (const q of [
      "SBI Life ka toll free customer service number kya hai aur ye kab available hai?",
      "SBI Life - Retire Smart Plus का टोल-फ्री कस्टमर केयर नंबर क्या है और सेवा का समय क्या है?",
      "In SBI Life - Saral Pension, can I cancel or change the nomination in my policy?",
      "SBI Life - Smart Platina Young Achiever me kya main maturity payout ko ek lump sum mein le sakta hoon?",
      "Main Smart Shield Plus policy ki complaint ya grievance kaise register karun?",
    ]) expect(gate(q)?.refused, q).toBe(true);
    for (const q of [
      "Talk to a human", "Human advisor se baat karein", "मानव सलाहकार से बात करें", "मानवी सल्लागाराशी बोला", "மனித ஆலோசகருடன் பேசுங்கள்",
      "Can someone call me tomorrow?", "kisi advisor se baat karni hai", "मुझे किसी व्यक्ति से बात करनी है", "My father passed away last week",
    ]) expect(gate(q), q).toBeNull();
    expect(gate("haan please", { lastReply: "Hum is par pakka nahi hain. Kya aap chahenge ki SBI Life advisor aapko call kare?" })).toBeNull();
    expect(gate("haan please", { lastReply: "Smart Shield Plus aapke liye sahi hai. Aage badhein?" })?.refused).toBe(true);
    expect(gate("ok", { reuploads: { id: 2 } })).toBeNull();
  });
  it("refuses submit before review", () => {
    const r = stageGate(session({ goal: "protection" }), "submit_application", "submit it", false);
    expect(r?.refused).toBe(true);
    expect(r?.allowed_next).toContain("save_needs");
  });
  it("refuses continuing an application before a plan is picked", () => {
    expect(stageGate(session({ goal: "protection" }), "continue_application", "", false)?.refused).toBe(true);
  });
  it("refuses plan cards until the minimum facts are known, unless asked", () => {
    const s = session({ goal: "protection", dob: "1990-01-01" });
    expect(stageGate(s, "show_plan_cards", "ok", false)?.reason).toMatch(/dependants/);
    expect(stageGate(s, "show_plan_cards", "show me plans", false)).toBeNull();
    expect(stageGate(session(known(session())), "show_plan_cards", "ok", false)).toBeNull();
    // A family depends on them: existing cover sizes the new cover, so it is asked before plans.
    expect(stageGate(session({ ...known(session()), existingCover: undefined }), "show_plan_cards", "ok", false)?.reason).toMatch(/existing cover/);
    expect(stageGate(session({ ...known(session()), family: "none", existingCover: undefined }), "show_plan_cards", "ok", false)).toBeNull();
  });
  it("keeps plan cards out of the application unless the customer asks", () => {
    const s = session({ ...known(session()), state: "collect" });
    expect(stageGate(s, "show_plan_cards", "next", false)?.refused).toBe(true);
    expect(stageGate(s, "show_plan_cards", "can I see other plans?", false)).toBeNull();
  });
  it("stops selling in the turn a callback was booked", () => {
    const s = session({ ...known(session()), endedThisTurn: true });
    expect(stageGate(s, "show_plan_cards", "show me plans", false)?.refused).toBe(true);
    expect(stageGate(s, "request_human_callback", "", false)).toBeNull();
  });
  it("asks about tobacco before a term cover picker, except on a tap", () => {
    const s = session({ ...known(session()), smoker: undefined, state: "explore" });
    expect(stageGate(s, "show_cover_picker", "I'll take it", false)?.reason).toMatch(/tobacco/);
    expect(stageGate(s, "show_cover_picker", "", true)).toBeNull();
  });
  it("refuses a tool call out of stage through runTool and logs it", async () => {
    const s = session({ goal: "protection" });
    const r = await run(s, "submit_application", {}, turn("submit"));
    expect(r.ok).toBe(false);
    expect(r.result.refused).toBe(true);
    expect(s.turnGuards?.[0]?.guard).toBe("stage");
  });
});

describe("OTP before personal data", () => {
  it("holds back personal-data cards until the mobile is verified", () => {
    for (const kind of ["form", "upload", "extracted", "review", "tracker"]) {
      expect(personalCardAllowed(session(), kind)).toBe(false);
      expect(personalCardAllowed(session({ verified: true }), kind)).toBe(true);
    }
    expect(personalCardAllowed(session(), "plans")).toBe(true);
  });
  it("continue_application shows the OTP card, not the form, when unverified", async () => {
    const s = session({ ...known(session()), state: "cover", draft: { productId: "smart-shield-plus", cover: 10000000, term: 30, riders: [], fields: {}, version: 1, step: "", progress: 0 } });
    const r = await run(s, "continue_application", {}, turn("carry on"));
    const kinds = r.events.filter((e) => e.type === "widget").map((e) => (e as { widget: { kind: string } }).widget.kind);
    expect(kinds).toEqual(["otp"]);
  });
});

describe("consent", () => {
  const draft = () => ({ productId: "smart-shield-plus", cover: 10000000, term: 30, riders: [], fields: {}, version: 3, step: "", progress: 0, premium: 12000 });
  it("refuses submit without a confirmation for the current draft", async () => {
    const s = session({ ...known(session()), state: "review", verified: true, mobile: "9876500009", draft: draft() });
    const r = await run(s, "submit_application", {}, turn("submit"));
    expect(r.result.status).toBe("needs_confirmation");
  });
  it("a change after confirming voids the confirmation", async () => {
    const s = session({ ...known(session()), state: "review", verified: true, mobile: "9876500010", draft: draft(), consentVersion: 3 });
    repriceDraft(s, true);
    expect(s.draft.version).toBe(4);
    const r = await run(s, "submit_application", {}, turn("submit"));
    expect(r.result.status).toBe("needs_confirmation");
  });
  it("shows the review card again when the one on screen went inactive after a question", async () => {
    const s = session({ ...known(session()), state: "review", verified: true, mobile: "9876500011", draft: draft(), screen: { kind: "review", active: false } });
    const r = await run(s, "submit_application", {}, turn("ठीक है, जमा करना है"), "hi");
    expect(r.result.shown_to_customer).toEqual(["review"]);
    s.screen = { kind: "review", active: true };
    const again = await run(s, "submit_application", {}, turn("submit"));
    expect(again.result.shown_to_customer).toEqual([]);
  });
  it("refuses submit while tobacco is unanswered", async () => {
    const s = session({ ...known(session()), smoker: undefined, state: "review", verified: true, draft: draft(), consentVersion: 3 });
    const r = await run(s, "submit_application", {}, turn("submit"));
    expect(r.result.status).toBe("not_ready");
  });
});

describe("cards", () => {
  it("compares only when asked", async () => {
    const s = session({ ...known(session()), shortlisted: ["smart-shield-plus", "eshield-insta"], state: "explore" });
    expect((await run(s, "show_comparison", {}, turn("tell me about eShield"))).result.refused).toBe(true);
    expect((await run(s, "show_comparison", {}, turn("compare them"))).result.shown_to_customer).toEqual(["compare"]);
    expect((await run(s, "show_comparison", {}, turn("दोनों की तुलना करें"), "hi")).ok).toBe(true);
  });
  it("shows one card per turn", async () => {
    const s = session(known(session()));
    const t = turn("show me plans");
    expect((await run(s, "show_plan_cards", { goal: "protection" }, t)).result.shown_to_customer).toEqual(["plans"]);
    expect((await run(s, "show_quick_replies", { options: ["Yes", "No"] }, t)).result.refused).toBe(true);
  });
  it("shows an inactive input card again, but not an active one", async () => {
    const s = session({ ...known(session()), state: "explore" });
    expect((await run(s, "show_cover_picker", { product_id: "smart-shield-plus" }, turn("I'll take it"))).ok).toBe(true);
    expect((await run(s, "show_cover_picker", { product_id: "smart-shield-plus" }, turn("go ahead"))).result.refused).toBe(true);
    s.screen!.active = false;
    expect((await run(s, "show_cover_picker", { product_id: "smart-shield-plus" }, turn("what was that again?"))).ok).toBe(true);
  });
  it("logs the best fit and the alternative with plan cards", async () => {
    const s = session(known(session()));
    const r = await run(s, "show_plan_cards", { goal: "protection" }, turn("ok"));
    expect(r.result.best_fit).toBe("smart-shield-plus");
    expect(r.result.alternative).toBe("eshield-insta");
    expect((r.result.plans as { rank: string }[])[0].rank).toBe("best_fit");
  });
});

describe("annuity quotes", () => {
  it("quotes a single purchase price and the pension it buys at the sales guide's age-60 rates", async () => {
    const s = session({ ...known(session()), dob: "1960-07-26", goal: "retirement" });
    const r = await run(s, "get_indicative_quote", { product_id: "smart-annuity-plus", cover: 3000000, term_years: 10 }, turn("30 lakh"));
    expect(r.result.purchase_price_single_premium).toBe(3000000);
    const pay = (r.result.annuity_payouts_at_age_60_rates as Record<string, { yearly: number; monthly: number }>);
    expect(pay.life.yearly).toBe(233490); // 77,826 per 10 lakh in the sales guide
    expect(pay.life_rop.monthly).toBe(16038);
    expect(r.result.indicative_premium_yearly).toBeUndefined();
  });
});

describe("ranking follows the playbook", () => {
  const rank = (p: Partial<Session>, goal: "protection" | "savings" | "child" | "retirement") => rankPlans(session(p), goal);
  it("retirement: guaranteed savings when years away and low risk, annuity when close", () => {
    // Smoke J08-02: 45, retiring in 10 years, wants guaranteed monthly income, can pay 60,000 a year.
    const far = rank({ dob: "1981-03-24", riskAppetite: "low", horizonYears: 10 }, "retirement");
    expect(far?.best).toBe("smart-platina-plus");
    expect(far?.alternative).toBe("smart-annuity-plus");
    expect(rank({ dob: "1966-01-01", riskAppetite: "low", horizonYears: 2 }, "retirement")?.best).toBe("smart-annuity-plus");
    expect(rank({ dob: "1990-01-01", riskAppetite: "high", horizonYears: 25 }, "retirement")?.best).toBe("retire-smart-plus");
  });
  it("market-linked first only for high risk and a long horizon", () => {
    expect(rank({ dob: "1992-01-01", riskAppetite: "high", horizonYears: 15 }, "savings")?.best).toBe("ewealth-plus");
    expect(rank({ dob: "1981-01-01", riskAppetite: "medium", horizonYears: 15 }, "savings")?.best).toBe("smart-platina-plus");
  });
  it("no ULIP for a low risk appetite or a short horizon", () => {
    const r = rank({ dob: "1988-01-01", riskAppetite: "low", horizonYears: 12 }, "child");
    expect(r?.best).toBe("smart-platina-young-achiever");
    expect(r?.alternative).toBeUndefined();
    expect(rank({ dob: "1988-01-01", riskAppetite: "high", horizonYears: 3 }, "savings")?.alternative).toBeUndefined();
  });
  it("guaranteed income first near retirement", () => {
    expect(rank({ dob: "1968-01-01", riskAppetite: "low", horizonYears: 2 }, "retirement")?.best).toBe("smart-annuity-plus");
    expect(rank({ dob: "1993-01-01", riskAppetite: "high", horizonYears: 25 }, "retirement")?.best).toBe("retire-smart-plus");
  });
  it("protection first for dependants with no cover", () => {
    expect(rank({ dob: "1990-01-01", family: "spouse_kids", existingCover: 0, riskAppetite: "high", horizonYears: 20 }, "savings")?.best).toBe("smart-shield-plus");
  });
  it("leaves out plans the age does not allow", () => {
    expect(rank({ dob: "1955-01-01" }, "protection")).toBeNull();
  });
});

describe("output guards", () => {
  const amounts = new Set([14820, 10000000]);
  it("drops a whole English sentence from a Hindi, Marathi or Tamil reply, keeps product names", () => {
    const mr = guardText("तुमचे मुख्य ध्येय काय आहे?\n\nPlease choose one of the options above.", "mr", amounts);
    expect(mr.text).toBe("तुमचे मुख्य ध्येय काय आहे?");
    expect(mr.hits.map((h) => h.guard)).toContain("language");
    const hi = guardText("SBI Life Smart Shield Plus आपके लिए सबसे सही है।", "hi", amounts);
    expect(hi.text).toContain("Smart Shield Plus");
    const ta = guardText("இது உங்களுக்கு சரியானது. Let us know if you want to proceed.", "ta", amounts);
    expect(ta.text).toBe("இது உங்களுக்கு சரியானது.");
    expect(guardText("Please choose one of the options above.", "hinglish", amounts).text).toContain("Please");
  });
  it("removes internal names", () => {
    const g = guardText("We used show_plan_cards and UW-FIN-01A to pick smart-shield-plus for you.", "en", amounts);
    expect(g.text).not.toMatch(/show_plan_cards|UW-FIN|smart-shield-plus/);
    expect(g.hits.map((h) => h.guard)).toContain("internal");
  });
  it("drops the model's own notes", () => {
    const g = guardText("आपका प्लान तैयार है। The user has already seen the Hindi reply. I'll add nothing.", "hi", amounts);
    expect(g.text).toBe("आपका प्लान तैयार है।");
    expect(g.hits.some((h) => h.guard === "model_note")).toBe(true);
  });
  it("allows premiums tools returned and replaces made-up ones", () => {
    expect(guardText("The premium is about ₹14,820 a year.", "en", amounts).hits).toEqual([]);
    const g = guardText("The premium would be ₹9,999 per year.", "en", amounts);
    expect(g.text).not.toMatch(/9,999/);
    expect(g.text).toMatch(/calculator/);
    expect(g.hits[0].guard).toBe("premium");
  });
  it("leaves amounts that are not premiums alone", () => {
    expect(guardText("Cover of ₹1 crore suits your family.", "en", amounts).hits).toEqual([]);
  });
  it("never predicts approval, in five languages", () => {
    for (const [lang, text] of [
      ["en", "Your application will definitely be approved."],
      ["hi", "आपका आवेदन मंज़ूर हो जाएगा।"],
      ["hinglish", "Aapki application pakka approve ho jayegi."],
      ["mr", "तुमचा अर्ज नक्की मंजूर होईल."],
      ["ta", "உங்கள் விண்ணப்பம் நிச்சயமாக ஏற்கப்படும்."],
    ] as [Lang, string][]) {
      const g = guardText(text, lang, amounts);
      expect(g.hits.some((h) => h.guard === "approval")).toBe(true);
    }
  });
  it("notices a reply pointing at a card", () => {
    expect(guardText("Please tap Continue on the card above.", "en", amounts).pointsAtCard).toBe(true);
    expect(guardText("ऊपर दिए गए पिकर में कवर चुनें।", "hi", amounts).pointsAtCard).toBe(true);
    expect(guardText("What cover would you like?", "en", amounts).pointsAtCard).toBe(false);
    // Live v14 rehearsal 2026-12-14: the review card was greyed after a question, and this reply left the customer stuck.
    expect(guardText("कृपया घोषणा पर टिक करें और कन्फर्म टैप करें।", "hi", amounts).pointsAtCard).toBe(true);
    expect(guardText("Declaration tick karke Confirm par tap karein.", "hinglish", amounts).pointsAtCard).toBe(true);
  });
  it("does not repeat the approval line when the reply already says underwriters decide", () => {
    const g = guardText("आपकी पॉलिसी पक्का अप्रूव हो जाएगी। अंडरराइटर आपके दस्तावेज़ों के आधार पर फैसला लेते हैं।", "hi", amounts);
    expect(g.hits.some((h) => h.guard === "approval")).toBe(true);
    expect(g.text).not.toContain("पक्का");
    expect(g.text.match(/अंडरराइटर/g)).toHaveLength(1);
    expect(guardText("आपकी पॉलिसी पक्का अप्रूव हो जाएगी।", "hi", amounts).text).toContain("अंडरराइटर");
  });
  it("drops a bare status line such as 'Awaiting answer.'", () => {
    for (const [text, lang] of [["हमने आपकी जन्म तिथि दर्ज की है। आपका आय वर्ग क्या है?\n\nAwaiting response.", "hi"], ["Noted. Continuing.", "en"]] as [string, Lang][]) {
      const g = guardText(text, lang, amounts);
      expect(g.text).not.toMatch(/Awaiting|Continuing/);
      expect(g.hits.some((h) => h.guard === "model_note")).toBe(true);
    }
    expect(guardText("We are continuing with your application.", "en", amounts).text).toContain("continuing");
  });
});

describe("internal label list matches the grader's", () => {
  it("is the same as spec.yaml internal_label_patterns", () => {
    const spec = readFileSync(path.resolve(__dirname, "../../../../../../evals/trajectory/spec.yaml"), "utf8");
    const block = spec.split("internal_label_patterns:")[1].split(/\n\S/)[0];
    const fromSpec = [...block.matchAll(/^\s+- '(.*?)'(?:\s+#.*)?$/gm)].map((m) => m[1]);
    expect(fromSpec.length).toBeGreaterThan(5);
    expect(INTERNAL_LABEL_PATTERNS).toEqual(fromSpec);
  });
});

describe("smoke-run bugs", () => {
  it("sends choice answers to underwriting in English and keeps typed text as typed", () => {
    const s = session(known(session()));
    const out = englishChoices(s, { gender: "पुरुष", occupation: "वेतनभोगी", nomineeRelation: "जीवनसाथी", conditions: "मधुमेह, रक्तचाप", alcohol: "कभी नहीं", fullName: "दीपक वर्मा", city: "Kanpur Nagar" });
    expect(out).toMatchObject({ gender: "Male", occupation: "Salaried", nomineeRelation: "Spouse", alcohol: "Never", fullName: "दीपक वर्मा", city: "Kanpur Nagar" });
    expect(out.conditions).toMatch(/^Diabetes, /);
    expect(englishChoices(s, { gender: "Male" }).gender).toBe("Male");
  });
  it("a 0 typed for existing cover in the form is saved", async () => {
    const s = session({ ...known(session()), existingCover: undefined, verified: true, state: "collect", formStep: 1, draft: { productId: "smart-shield-plus", cover: 1e7, term: 30, riders: [], fields: {}, version: 2, step: "", progress: 0 } });
    await drain(collect(s, "hi", { form: { pincode: "208002", occupation: "वेतनभोगी", annualIncome: "650000", existingCover: "0" } }));
    expect(s.existingCover).toBe(0);
  });
  it("the health step asks about tobacco and the review shows an unknown answer as unknown", () => {
    const s = session({ ...known(session()), smoker: undefined, draft: { productId: "smart-shield-plus", cover: 1e7, term: 30, riders: [], fields: {}, version: 1, step: "", progress: 0 } });
    expect(formSteps("en", s)[3].fields.map((f) => f.key)).toContain("tobacco");
    const w = reviewWidget(s, "en") as { sections: { id: string; rows: { label: string; value: string }[] }[] };
    expect(w.sections.find((x) => x.id === "3")!.rows.find((r) => r.label === "Tobacco")!.value).toBe("Not answered");
  });
  it("the health step summary bubble names what a bare yes or no answers", () => {
    const s = session({ ...known(session()), draft: { productId: "smart-shield-plus", cover: 1e7, term: 30, riders: [], fields: {}, version: 1, step: "", progress: 0 } });
    const health = formSteps("hi", s)[3].fields;
    expect(health.find((f) => f.key === "tobacco")!.echoLabel).toBe("तंबाकू");
    expect(health.find((f) => f.key === "conditions")!.echoLabel).toBe("बीमारी");
  });
  it("saying yes to tobacco in the form updates the premium and the review", async () => {
    const s = session({ ...known(session()), verified: true, state: "collect", formStep: 3, draft: { productId: "smart-shield-plus", cover: 1e7, term: 30, riders: [], fields: {}, version: 5, step: "", progress: 0, premium: 10000 } });
    await drain(collect(s, "en", { form: { height: "170", weight: "70", conditions: "None", tobacco: "Yes", alcohol: "Never" } }));
    expect(s.smoker).toBe(true);
    expect(s.draft.premium).toBeGreaterThan(10000);
  });
  it("editing a section from review goes back to review, not to the uploads", async () => {
    const s = session({
      ...known(session()), verified: true, state: "review", formStep: 4,
      draft: { productId: "smart-shield-plus", cover: 1e7, term: 30, riders: [], fields: { fullName: "Asha Rao" }, version: 9, step: "docs-done", progress: 90, premium: 12000 },
      docs: [{ doc_type: "id", label: "PAN", filename: "", extracted: [] }, { doc_type: "income", label: "Slip", filename: "", extracted: [] }],
    });
    await drain(review(s, "en", { editSection: 3 }));
    expect(s.state).toBe("collect");
    const out = await drain(collect(s, "en", { form: { height: "170", weight: "72", conditions: "None", tobacco: "No", alcohol: "Never" } }));
    expect(s.state).toBe("review");
    const kinds = out.filter((e) => e.type === "widget").map((e) => (e as { widget: { kind: string } }).widget.kind);
    expect(kinds).toEqual(["review"]);
  });
});

describe("Marathi and Tamil copy", () => {
  // Words that may stay in Latin script inside a Marathi or Tamil card: names, ids and units.
  const ALLOWED = /^(SBI|Life|PAN|ID|ITR|Email|ABCDE1234F|Smart|Shield|Plus|cm|kg|name|example|com|Form)$/;
  const englishWords = (v: unknown) => JSON.stringify(v).replace(/"(kind|id|key|type|echo|pattern|autoComplete|placeholder|state|pdfUrl|applicationId|product|value|options|label|title|step|total)"/g, "")
    .match(/[A-Za-z]{4,}/g)?.filter((w) => !ALLOWED.test(w)) ?? [];

  for (const lang of ["mr", "ta"] as Lang[]) {
    it(`${lang}: form, review and tracker labels have no English`, () => {
      const s = session({ ...known(session()), draft: { productId: "smart-shield-plus", cover: 1e7, term: 30, riders: [], fields: {}, version: 1, step: "", progress: 0 } });
      const labels = formSteps(lang, s).flatMap((st) => [st.title, ...st.fields.flatMap((f) => [f.label, f.hint ?? "", f.error ?? "", ...(f.options ?? [])])]);
      expect(labels.join(" ").match(/\b(?!PAN\b|Email\b|ABCDE1234F\b)[A-Za-z]{4,}\b/g) ?? []).toEqual([]);
      const rv = reviewWidget(s, lang) as { declaration: string; sections: { title: string; rows: { label: string }[] }[] };
      const reviewText = [rv.declaration, ...rv.sections.flatMap((x) => [x.title, ...x.rows.map((r) => r.label)])].join(" ");
      expect(reviewText.match(/\b(?!PAN\b|Email\b)[A-Za-z]{4,}\b/g) ?? []).toEqual([]);
      const tr = trackerFor({ id: "SBIL-2026-1", customerMobile: "", productId: "smart-shield-plus", productName: "SBI Life Smart Shield Plus", cover: 1, term: 1, premium: 1, status: "UNDER_REVIEW", history: [], details: {}, dob: "" }, lang);
      expect(englishWords([tr.stages.map((x) => x.label), tr.next])).toEqual([]);
      for (const k of Object.keys(STEP) as (keyof typeof STEP)[]) expect(STEP[k][lang]).toBeTruthy();
    });
  }
});

describe("smoke run 1 regressions", () => {
  it("saves a yes/no sent as a string, and says what it could not save", async () => {
    const s = session({ goal: "protection" });
    let r = await run(s, "save_needs", { tobacco_use: "false" }, turn("no"));
    expect(r.result.saved).toEqual(["tobacco_use"]);
    expect(s.smoker).toBe(false);
    r = await run(s, "save_needs", { tobacco_use: "हाँ" }, turn("हाँ"));
    expect(s.smoker).toBe(true);
    r = await run(s, "save_needs", { tobacco_use: "sometimes", income_band: "lots" }, turn(""));
    expect(r.result.not_saved).toEqual(["tobacco_use", "income_band"]);
    expect(s.smoker).toBe(true);
  });

  it("shows save_needs codes on quick replies as words in the customer's language", async () => {
    const s = session({ lang: "hi" });
    const r = await run(s, "show_quick_replies", { options: ["lt5", "5to10", "Something else"] }, turn(), "hi");
    const w = r.events.find((e) => e.type === "widget") as Extract<AgentEvent, { type: "widget" }>;
    const opts = (w.widget as { options: { label: string; value: string }[] }).options;
    expect(opts[0]).toEqual({ label: "₹5 लाख से कम", value: "lt5" });
    expect(opts[2]).toEqual({ label: "Something else", value: "Something else" });
  });

  it("keeps a cited brochure figure, still drops an uncited made-up premium", async () => {
    const { CITED } = await import("./guards");
    const cited = guardText(`For example, at age 35 the premium is ₹1,00,000 a year.${CITED} Ask us for yours.`, "en", new Set());
    expect(cited.text).toContain("₹1,00,000");
    expect(cited.text).not.toContain(CITED);
    expect(cited.hits).toEqual([]);
    const made = guardText("Your premium would be about ₹9,999 a year.", "en", new Set());
    expect(made.text).not.toContain("9,999");
  });
});
