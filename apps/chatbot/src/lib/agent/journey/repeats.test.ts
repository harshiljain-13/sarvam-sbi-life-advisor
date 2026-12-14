import { describe, expect, it } from "vitest";
import { dropRepeats } from "./repeats";

describe("dropRepeats", () => {
  const first = "धन्यवाद। हमने ध्यान दिया है कि आप तंबाकू का सेवन नहीं करते हैं। क्या आपके पास पहले से कोई जीवन कवर या बीमा है? कृपया हमें बताएं।";
  it("drops sentences already said this turn and keeps new facts", () => {
    const second = "हम ध्यान देते हैं कि आप तंबाकू का सेवन नहीं करते हैं। स्मार्ट शील्ड प्लस एक शुद्ध टर्म प्लान है। क्या आपके पास कोई मौजूदा जीवन कवर या बीमा है?";
    const out = dropRepeats(second, [first]);
    expect(out).toBe("स्मार्ट शील्ड प्लस एक शुद्ध टर्म प्लान है।");
  });
  it("leaves a first block and unrelated text alone", () => {
    expect(dropRepeats(first, [])).toBe(first);
    expect(dropRepeats("Smart Shield Plus covers you up to age 100 on the Whole Life option.", [first])).toMatch(/Whole Life/);
  });
});
