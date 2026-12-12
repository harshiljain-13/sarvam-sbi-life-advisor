import { describe, expect, it } from "vitest";
import { fmtField } from "./format";

describe("fmtField", () => {
  it("shows extracted values the way a customer reads them", () => {
    expect(fmtField("annualIncome", "2499600")).toBe("₹24,99,600");
    expect(fmtField("dob", "1990-04-07")).toBe("7 Apr 1990");
    expect(fmtField("documentPeriod", "2026-11")).toBe("Nov 2026");
    expect(fmtField("pan", "UXJPS5551Z")).toBe("UXJPS5551Z");
    expect(fmtField("annualIncome", "25 lakh")).toBe("25 lakh");
  });
});
