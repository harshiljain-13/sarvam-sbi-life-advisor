// What the customer's own turn asks for. UI tools check these before showing a card the customer has to want
// (a comparison table), so a model that reaches for a card on its own is told no and answers in text instead.
// Hindi, Hinglish, English, Marathi and Tamil.

const COMPARE = /\b(compare|comparison|vs\.?|versus|difference|differ|farak|fark|farq|antar|tulna|mukabla|muqabla|side by side)\b|तुलना|फ़र्क|फर्क|अंतर|मुकाबला|तुलना करा|फरक|ஒப்பிடு|ஒப்பீடு|வித்தியாசம்/i;
// JavaScript's \b only knows Latin letters, so the Indic words end at a space, punctuation or the end instead.
const YES = /^\s*(?:(?:yes|yeah|yep|sure|ok(?:ay)?|haan?|ha+n|ji|ji haan|theek hai|thik hai|zaroor|bilkul|kar(?:o|iye|ein)|chalo|please)\b|(?:हाँ|हां|जी|ठीक है|ज़रूर|जरूर|बिल्कुल|करें|करो|होय|हो|சரி|ஆம்|ஆமா)(?=$|[\s,.!?।]))/i;

// The customer's own words say yes or no to a lower-cover offer. A mixed turn ("ok but no...") is neither, so
// Disha asks again instead of answering for them. Hindi, Hinglish, English, Marathi and Tamil.
const OFFER_YES = /\b(yes|yeah|yep|sure|ok(ay)?|accept(ed)?|agree[ds]?|go ahead|fine|haan?|ha+n|ji haan|theek|thik|chalega|chalo|manzoor|manjoor|kar do|kardo|kar dijiye)\b|हाँ|हां|स्वीकार|ठीक|चलेगा|मंज़ूर|मंजूर|होय|चालेल|मान्य|ஆம்|சரி|ஒப்புக்கொள்/i;
const OFFER_NO = /\b(no|nope|nah|decline[ds]?|reject|refuse|don'?t want|do not want|not interested|nahi+|nahin|mat)\b|नहीं|नही|मना|अस्वीकार|नाही|नको|வேண்டாம்|இல்லை|மறு/i;

// "No problem" / "koi dikkat nahi" are a yes, not a no. "अस्वीकार" and "अमान्य" contain the yes words, so they are
// read as a no first.
const NOT_A_NO = /\bno (problem|issues?|worries)\b|\bkoi (baat|dikkat|problem|pareshani) (nahi+|nahin)\b|कोई (बात|दिक्कत|परेशानी) नहीं/gi;
const NEGATED_YES = /अस्वीकार|अमान्य/;

export function acceptsOffer(text: string): boolean {
  const t = text.replace(NOT_A_NO, " ok ");
  return !NEGATED_YES.test(t) && OFFER_YES.test(t) && !OFFER_NO.test(t);
}

export function declinesOffer(text: string): boolean {
  const t = text.replace(NOT_A_NO, " ok ");
  const negated = t.replace(new RegExp(NEGATED_YES.source, "g"), " no ");
  return OFFER_NO.test(negated) && !OFFER_YES.test(negated.replace(/\b(ok(ay)?|ji)\b/gi, ""));
}

// The customer asks where their own application stands. A short "status batao" counts; a longer sentence needs a
// word about their application, so "claim settlement status" or a product question doesn't.
const STATUS_WORDS = /\b(status|track|tracking|kahan tak|kahaan tak|kya hua|update|approve hua|approved hua)\b|स्टेटस|स्थिति|स्थिती|क्या हुआ|कहाँ तक|நிலை|நிலவரம்/i;
const MY_APP = /\b(application|app|aavedan|avedan|aavedan|arj|meri|mera|my|mine|policy ka)\b|आवेदन|अर्ज|मेरा|मेरी|माझा|माझी|விண்ணப்ப|என்/i;
const NOT_MY_STATUS = /\b(claim|settlement|ratio|nav|fund|kyc)\b|क्लेम|दावा/i;

export function asksForStatus(text: string): boolean {
  const t = text.trim();
  if (!t || NOT_MY_STATUS.test(t) || !STATUS_WORDS.test(t)) return false;
  return MY_APP.test(t) || t.split(/\s+/).length <= 4;
}

export function asksToCompare(text: string): boolean {
  return COMPARE.test(text);
}

// "Shall we compare them?" followed by "haan": the customer accepted Disha's offer to compare.
export function acceptsCompareOffer(text: string, lastReply: string | undefined): boolean {
  return !!lastReply && COMPARE.test(lastReply) && /\?\s*$|\?/.test(lastReply) && YES.test(text) && text.trim().split(/\s+/).length <= 6;
}

// The customer asks for a person or a call (en, hinglish, hi, mr, ta). "Toll-free number", "customer care" and
// "complaint" are questions the knowledge base answers, not requests for a callback.
const PERSON = new RegExp([
  "\\b(?:human|real person|a person|someone|somebody|an? (?:agent|advisor|adviser|executive|expert)|representative|call ?back)\\b",
  "\\b(?:call|ring|phone) me\\b", "\\b(?:talk|speak|connect)(?:ing)? (?:to|with)\\b(?! (?:you|disha))",
  "\\b(?:insaan|insan|asli advisor|kisi se|koi (?:banda|insaan|advisor|agent))\\b",
  "\\b(?:advisor|adviser|agent|expert|insaan|kisi) (?:se|ko) (?:baat|call|milna|connect)", "\\bcall (?:karo|kar do|karein|kijiye|karwa)",
  "\\bphone (?:karo|kar do|karein|kijiye)",
  "व्यक्ति से", "इंसान", "बात करवा", "baat karwa", "(?:सलाहकार|advisor) (?:से )?(?:फोन|फ़ोन|कॉल)", "सलाहकार से", "एजेंट से", "किसी से बात", "कॉल (?:करें|करो|कीजिए|कर दें|बैक)", "फ़ोन (?:करें|करो|कीजिए)", "फोन (?:करें|करो|कीजिए)",
  "सल्लागाराशी", "व्यक्तीशी", "कॉल करा", "फोन करा",
  "ஒருவரிடம்", "ஆலோசகர(?:ுடன்|ிடம்)", "அழையுங்கள்", "கால் (?:பண்ணுங்க|செய்யுங்கள்)",
  // J11-04: "மனித ஆலோசகர் கூப்பிட்டு பேசுற மாதிரி ஏற்பாடு பண்ண முடியுமா?" (can you arrange a human adviser to call?)
  "மனித ஆலோசகர்", "ஆலோசகர் (?:கூப்பிட|அழைக்க|பேச|கால்)", "கூப்பிட்டு பேச", "திரும்ப அழை", "கால் பண்ண",
].join("|"), "i");

// A death in the family, panic or harm: a callback is the right move even without being asked.
const DISTRESS = /\b(?:died|passed away|death in|suicid|kill myself|end my life|panic|guzar ga|nahi rahe|mar ga)\w*|गुज़र गए|गुजर गए|नहीं रहे|मृत्यु हो|आत्महत्या|निधन|वारले|மரண|இறந்து|தற்கொலை/i;

const OFFERED_CALLBACK = /call ?back|callback|advisor|adviser|कॉल|सलाहकार|सल्लागार|अझैप|அழைப்பு|ஆலோசகர்|call/i;

export function asksForPerson(text: string): boolean {
  return PERSON.test(text);
}

export function distressed(text: string): boolean {
  return DISTRESS.test(text);
}

// "Shall we arrange a callback?" followed by "haan": the customer accepted Disha's offer.
// A longer turn that opens with a yes counts when it also talks about the call ("हां, ठीक है। कोई सलाहकार फोन करके
// बता दे"); one that opens with a yes and then asks something else does not.
export function acceptsCallbackOffer(text: string, lastReply: string | undefined): boolean {
  if (!lastReply || !OFFERED_CALLBACK.test(lastReply) || !/\?/.test(lastReply) || !YES.test(text)) return false;
  return text.trim().split(/\s+/).length <= 8 || OFFERED_CALLBACK.test(text) || /फोन|फ़ोन|phone|number|नंबर/i.test(text);
}

// ---- Typed answers the live agent has no tool for --------------------------------------------------------------
// The live Disha version predates respond_to_offer / request_application_change, so these two asks are routed in
// code (sarvam/index.ts), the same way an unverified "status batao" is.

// A typed yes or no to the lower-cover offer on screen. Only a short, clear answer counts: a question, a mixed turn,
// or a yes to Disha's callback question goes to Disha instead.
export function typedOfferAnswer(text: string, lastReply: string | undefined): "accept" | "decline" | null {
  const t = text.trim();
  if (!t || t.includes("?") || t.split(/\s+/).length > 12) return null;
  if (acceptsCallbackOffer(t, lastReply) || asksForPerson(t)) return null;
  if (/\b(but|lekin|magar|par|however)\b|लेकिन|मगर|पण|ஆனால்/i.test(t)) return null;
  const yes = acceptsOffer(t), no = declinesOffer(t);
  if (yes === no) return null;
  return yes ? "accept" : "decline";
}

const CHANGE_VERB = /\b(change|changed|update|correct|correction|modify|edit|replace|wrong|increase|decrease|reduce|raise|lower|galat|badal\w*|badlo|badha\w*|ghata\w*|kam kar\w*|sudhar\w*|theek kar\w*|thik kar\w*)\b|बदल|सुधार|गलत|ग़लत|अपडेट|ठीक कर|चेंज|दुरुस्त|बढ़ा|बढा|घटा|कम कर|மாற்ற|திருத்த|தவறு|அதிகரி|குறை/i;
const WITHDRAW = /\b(withdraw|cancel|wapas le\w*|radd kar\w*)\b|वापस ले|रद्द|मागे घे|திரும்பப் பெற|ரத்து/i;
// A question about how or when something can be changed is a product question, not a request.
const HOW_OR_WHEN = /\b(how|kaise|kab|when|later|baad mein|after the policy|in future)\b|कैसे|कब|बाद में|कसे|எப்படி|எப்போது/i;
// ...unless the customer also says they want it done ("mujhe cover badhana hai, kaise karun?").
const WANTS_IT = /\b(karna hai|karni hai|karwana hai|chahta|chahti|chahiye|want to|need to|i'?d like|please)\b|करना है|करनी है|करवाना है|चाहता|चाहती|चाहिए|करायचा|करायची|வேண்டும்/i;
const CHANGE_KINDS: [string, RegExp][] = [
  ["registered_mobile", /\b(mobile|phone)( ?(number|no\.?))?\b|मोबाइल|फ़ोन नंबर|फोन नंबर|மொபைல்|கைபேசி/i],
  ["nominee", /\bnomin\w*|नॉमिनी|नामिनी|नामांकित|வாரிசு|நாமினி/i],
  ["address_or_email", /\b(address|e-?mail|pata)\b|पता|पते|ईमेल|पत्ता|முகவரி|மின்னஞ்சல்/i],
  ["income", /\b(income|salary|aay|aamdani|kamai)\b|आय|आमदनी|सैलरी|वेतन|उत्पन्न|வருமான|சம்பள/i],
  ["occupation", /\b(occupation|job|naukri|profession|employer|designation)\b|नौकरी|पेशा|व्यवसाय|नोकरी|வேலை|தொழில்/i],
  ["health", /\b(health|smok\w*|tobacco|disease|bimari|beemari|sehat|diabet\w*|bp|sugar)\b|स्वास्थ्य|बीमारी|धूम्रपान|तंबाकू|सिगरेट|आरोग्य|உடல்நல|புகை/i],
  ["cover_or_term", /\b(cover|sum assured|term|duration|premium|tenure)\b|कवर|अवधि|बीमा राशि|प्रीमियम|காப்பீட்டுத் தொகை|கால அளவு/i],
];

// The customer asks to change (or withdraw) an application they already submitted. Returns the change kind
// request_application_change takes, or null when the turn is not such a request.
export function changeAsk(text: string): string | null {
  const t = text.trim();
  if (!t || (HOW_OR_WHEN.test(t) && !WANTS_IT.test(t))) return null;
  if (WITHDRAW.test(t) && /\b(application|app|aavedan|avedan|proposal)\b|आवेदन|अर्ज|एप्लीकेशन|एप्लिकेशन|விண்ணப்ப/i.test(t)) return "withdraw";
  // "Cover 1 crore hai, mujhe 1.5 crore karna hai" names the field and says they want it, with no verb for "change".
  const kind = CHANGE_KINDS.find(([, re]) => re.test(t))?.[0];
  if (!CHANGE_VERB.test(t)) return kind && WANTS_IT.test(t) && /\d/.test(t) ? kind : null;
  if (kind) return kind;
  return /\b(application|app|aavedan|avedan|form|details?)\b|आवेदन|अर्ज|एप्लीकेशन|एप्लिकेशन|ऐप्लिकेशन|फ़ॉर्म|फॉर्म|विवरण|जानकारी|விண்ணப்ப|படிவ/i.test(t) ? "other" : null;
}
