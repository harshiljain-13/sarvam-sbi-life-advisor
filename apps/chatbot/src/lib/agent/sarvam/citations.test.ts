import { describe, expect, it } from "vitest";
import { chipAllowed, cleanPassage, pageOf, passagesFrom, sourceFrom } from "./index";
import { CITED, guardText, tidyCiteMarks } from "../journey/guards";

const show = (s: string) => guardText(s, "en", new Set()).text;

describe("citation markers", () => {
  it("leaves no commas behind when several markers follow a sentence (the '.,,,' bug)", () => {
    expect(show(`You may get tax benefits under Indian tax laws.${CITED},${CITED},${CITED},`)).toBe("You may get tax benefits under Indian tax laws.");
    expect(show(`Savings plans give guaranteed additions.${CITED}, Before buying, review your goal.`)).toBe("Savings plans give guaranteed additions. Before buying, review your goal.");
    expect(show(`The waiting period is 12 months ${CITED},${CITED}. After that it pays.`)).toBe("The waiting period is 12 months. After that it pays.");
  });
  it("keeps a real comma in the middle of a sentence", () => {
    expect(tidyCiteMarks(`cover${CITED}, and the term`).split(CITED).join("")).toBe("cover, and the term");
  });
  it("keeps list lines intact", () => {
    expect(show(`Check:\n- your age${CITED}\n- your cover${CITED},${CITED}\n`)).toBe("Check:\n- your age\n- your cover");
  });
});

describe("citation passages", () => {
  const out = { results_by_query: [{ results: [
    { content: "## Policy Document\n<!-- page 24 -->\n11. Suicide Exclusion: In case of death due to suicide within 12 months ... 80% of the total premiums paid. [cite:ab12cd34]" },
    { content: "Some earlier page text that runs on for a while and is clearly long enough to count as a passage on its own here, with a second clause so it is plainly most of the passage.\n<!-- page 9 -->\nMore text. [cite:ef56]" },
  ] }] };
  it("keeps the text before each marker as that citation's passage", () => {
    const m = new Map<string, string>();
    passagesFrom(out, m);
    expect(cleanPassage(m.get("ab12cd34")!)).toBe("Policy Document 11. Suicide Exclusion: In case of death due to suicide within 12 months ... 80% of the total premiums paid.");
    expect(pageOf(m.get("ab12cd34"))).toBe(24);
    expect(pageOf(m.get("ef56"))).toBe(8);
    const src = sourceFrom({ cite_id: "ab12cd34", label: "smart-shield-plus--policy_document.md", page: 1 }, m.get("ab12cd34"));
    expect(src).toMatchObject({ doc: "Policy document", page: "24" });
    expect(src.quote).toContain("Suicide Exclusion");
  });
  it("hides plans the app does not offer unless the customer named them", () => {
    expect(chipAllowed("saral-jeevan-bima--sales_guide.md", "why should I buy insurance?")).toBe(false);
    expect(chipAllowed("saral-jeevan-bima--sales_guide.md", "Tell me about Saral Jeevan Bima")).toBe(true);
    expect(chipAllowed("smart-shield-plus--sales_guide.md", "anything")).toBe(true);
    expect(chipAllowed("policyholder-handbook-en.md", "anything")).toBe(true);
  });
});
