import { describe, expect, it } from "vitest";
import { liveCardIndex } from "./live-cards";

const d = (...kinds: string[]) => ({ role: "disha", widgets: kinds.map((kind) => ({ kind })) });
const u = { role: "user", widgets: [] };

describe("liveCardIndex", () => {
  it("keeps the review card live after a typed question and a text-only reply", () => {
    expect(liveCardIndex([d("review"), u, d()])).toBe(0);
  });
  it("keeps plan cards live after a product question answered in text with quick replies", () => {
    expect(liveCardIndex([d("plans"), u, d("chips")])).toBe(0);
  });
  it("moves to the newest card once one is shown", () => {
    expect(liveCardIndex([d("plans"), u, d("cover")])).toBe(2);
    expect(liveCardIndex([d("review"), u, d("review")])).toBe(2);
  });
  it("is -1 with no cards", () => {
    expect(liveCardIndex([u, d("chips")])).toBe(-1);
  });
});
