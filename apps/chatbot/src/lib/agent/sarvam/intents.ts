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
