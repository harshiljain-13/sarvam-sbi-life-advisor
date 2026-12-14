import { productsNamed } from "./product-facts";

// "Claim without a search" hold (13 Dec review of the pass^5 failures: gate on what the model did, not on what it
// said). The prompt tells Disha to search the knowledge base before stating any product fact, but nothing enforced
// it: in J45-02 she answered "can the cover be raised later?" with no search and no citation, vaguely and wrongly.
// This checks what she DID this turn: a reply that states a product fact while the turn ran no knowledge-base search
// and carries no citation is held once and she is asked to search and cite. It does not judge whether a citation
// was needed from the wording alone; it only requires that a product fact comes after a search.
//
// Switched on with KB_CLAIM_HOLD=1, so live Disha is unchanged until the candidate run shows it helps.

// Words that make a sentence a product fact: features, limits, benefits, exclusions, charges, rules. English,
// Hinglish, Hindi/Marathi (Devanagari) and Tamil.
const FACT_WORDS = new RegExp([
  "sum assured", "\\bcover(?:age)?\\b", "benefit", "maturity", "surrender", "lock-?in", "free[- ]?look", "grace period",
  "exclusion", "suicide", "waiting period", "rider", "entry age", "maximum age", "minimum (?:age|premium|cover)",
  "policy term", "premium pay", "charges?\\b", "annuity", "guaranteed", "tax", "80c", "10\\(10d\\)", "nominee",
  "revival", "loan against", "claim", "return of premium", "increasing cover", "fund",
  "कवर", "बीमा राशि", "लाभ", "मैच्योरिटी", "परिपक्वता", "सरेंडर", "लॉक-?इन", "फ्री[- ]?लुक", "ग्रेस", "बहिष्कार",
  "आत्महत्या", "राइडर", "प्रवेश आयु", "पॉलिसी अवधि", "शुल्क", "चार्ज", "गारंटी", "टैक्स", "कर लाभ", "दावा", "क्लेम",
  "फंड", "वार्षिकी", "पेंशन",
  "காப்பீடு", "நன்மை", "முதிர்வு", "சரண்டர்", "ரைடர்", "கட்டணம்", "உத்தரவாத", "வரி", "கோரிக்கை", "ஓய்வூதிய",
].join("|"), "i");

/** A reply that states something about a plan: names a catalogue plan or uses a product-fact word, at some length. */
export function statesProductFact(text: string): boolean {
  const t = text.trim();
  if (t.length < 120) return false;        // short replies are questions, acknowledgements, chips
  return FACT_WORDS.test(t) || productsNamed(t).length > 0 && /\d/.test(t);
}

export function claimHoldOn(): boolean {
  return process.env.KB_CLAIM_HOLD === "1";
}

/** Hold when the reply states a product fact and the turn had no search and no citation (application steps aside). */
export function shouldHoldClaim(o: { text: string; kbSearches: number; citations: number; cardsShown: number; tapped: boolean; stage: string }): boolean {
  if (!claimHoldOn()) return false;
  if (o.kbSearches > 0 || o.citations > 0 || o.cardsShown > 0 || o.tapped) return false;
  // Inside the application (OTP, form, uploads, review) and status, replies are about the steps, not plan facts.
  if (["H1", "H2", "H3", "H4", "H5", "I", "X"].includes(o.stage)) return false;
  return statesProductFact(o.text);
}

export function claimHoldNote(languageName: string): string {
  return "[app] Your reply was held back: it states facts about a plan, but you ran no knowledge-base search this turn " +
    "and cited nothing. Search with sarvam_kb_find now (one focused query per fact, filtered by product_id for the plan " +
    "under discussion; for policy rules such as free look, grace period, exclusions or surrender also search that " +
    "plan's policy document or CIS), then answer the customer's last message from what it returns, with citations, " +
    `in ${languageName}. If the documents do not say, say so plainly; do not guess.`;
}
