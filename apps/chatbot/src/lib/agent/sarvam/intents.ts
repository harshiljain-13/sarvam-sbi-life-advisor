// What the customer's own turn asks for. UI tools check these before showing a card the customer has to want
// (a comparison table), so a model that reaches for a card on its own is told no and answers in text instead.
// Hindi, Hinglish, English, Marathi and Tamil.

const COMPARE = /\b(compare|comparison|vs\.?|versus|difference|differ|farak|fark|farq|antar|tulna|mukabla|muqabla|side by side)\b|तुलना|फ़र्क|फर्क|अंतर|मुकाबला|तुलना करा|फरक|ஒப்பிடு|ஒப்பீடு|வித்தியாசம்/i;
const YES = /^\s*(yes|yeah|yep|sure|ok(ay)?|haan?|ha+n|ji|ji haan|theek hai|thik hai|zaroor|bilkul|kar(o|iye|ein)|chalo|please|हाँ|हां|जी|ठीक है|ज़रूर|बिल्कुल|करें|करो|होय|हो|சரி|ஆம்)\b/i;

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
  "व्यक्ति से", "इंसान", "सलाहकार से", "एजेंट से", "किसी से बात", "कॉल (?:करें|करो|कीजिए|कर दें|बैक)", "फ़ोन (?:करें|करो|कीजिए)", "फोन (?:करें|करो|कीजिए)",
  "सल्लागाराशी", "व्यक्तीशी", "कॉल करा", "फोन करा",
  "ஒருவரிடம்", "ஆலோசகர(?:ுடன்|ிடம்)", "அழையுங்கள்", "கால் (?:பண்ணுங்க|செய்யுங்கள்)",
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
export function acceptsCallbackOffer(text: string, lastReply: string | undefined): boolean {
  return !!lastReply && OFFERED_CALLBACK.test(lastReply) && /\?/.test(lastReply) && YES.test(text) && text.trim().split(/\s+/).length <= 8;
}
