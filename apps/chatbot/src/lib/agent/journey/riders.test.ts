// Riders per plan from SBI's own documents (13 December 2026): Smart Shield Plus offers the Accident Benefit Rider only.
import { describe, expect, it } from "vitest";
import { allowedRiders, indicativePremium, premiumBreakdown, ridersFor } from "../../products";
import { guardText } from "./guards";
import { factsFor } from "./product-facts";

const none = new Set<number>();

describe("allowed riders", () => {
  it("lists each plan's optional riders", () => {
    expect(ridersFor("smart-shield-plus")).toEqual(["adb"]);
    expect(ridersFor("smart-platina-plus").sort()).toEqual(["adb", "wop"]);
    expect(ridersFor("eshield-insta")).toEqual([]);
    expect(allowedRiders("smart-shield-plus", ["wop", "adb"])).toEqual(["adb"]);
  });
  it("prices only riders the plan offers", () => {
    const base = { productId: "smart-shield-plus", age: 30, cover: 5000000, term: 20, smoker: false };
    expect(indicativePremium({ ...base, riders: ["wop"] })).toBe(indicativePremium({ ...base, riders: [] }));
    expect(Object.keys(premiumBreakdown({ ...base, riders: [] }).riders)).toEqual(["adb"]);
  });
  it("tells Disha the riders in the context block", () => {
    expect(factsFor(["smart-shield-plus"])["Smart Shield Plus"]).toMatchObject({ optional_riders: ["Accident Benefit"] });
    expect(factsFor(["eshield-insta"])["eShield Insta"]).toMatchObject({ optional_riders: [] });
  });
});

describe("rider guard", () => {
  it("replaces Waiver of Premium offered on Smart Shield Plus", () => {
    const g = guardText("Smart Shield Plus 2 crore cover, 31 saal term aur WOP rider ke saath ready hai.", "hinglish", none);
    expect(g.text).toBe("Smart Shield Plus mein sirf ye optional riders milte hain: Accident Benefit.");
  });
  it("replaces a rider offered on a plan with none", () => {
    const g = guardText("eShield Insta with the Accident Benefit rider costs a little more.", "en", none);
    expect(g.text).toBe("eShield Insta has no optional riders.");
  });
  it("keeps riders the plan has, and denials", () => {
    expect(guardText("Smart Platina Plus lets you add the Waiver of Premium rider.", "en", none).hits).toEqual([]);
    expect(guardText("Smart Shield Plus does not offer Waiver of Premium.", "en", none).hits).toEqual([]);
    expect(guardText("Smart Shield Plus offers the Accident Benefit rider.", "en", none).hits).toEqual([]);
  });
});
