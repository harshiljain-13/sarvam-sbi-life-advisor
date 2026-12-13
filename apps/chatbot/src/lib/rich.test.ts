import { describe, expect, it } from "vitest";
import { inline, parseRich, plainText } from "./rich";

describe("reply formatting", () => {
  it("splits paragraphs and lists", () => {
    const b = parseRich("Life cover pays your family.\n\nBefore buying, check:\n- your goal\n- **existing** cover\n\n1. one\n2. two");
    expect(b.map((x) => x.kind)).toEqual(["p", "p", "ul", "ol"]);
    expect(b[2]).toMatchObject({ kind: "ul", items: [[{ text: "your goal" }], [{ text: "existing", bold: true }, { text: " cover" }]] });
  });
  it("keeps a plain reply as one paragraph", () => {
    expect(parseRich("Just one line.")).toEqual([{ kind: "p", lines: [[{ text: "Just one line." }]] }]);
  });
  it("hides an unclosed ** while streaming and turns headings into bold", () => {
    expect(inline("a **b")).toEqual([{ text: "a " }, { text: "b" }]);
    expect(parseRich("## Pros")[0]).toEqual({ kind: "p", lines: [[{ text: "Pros", bold: true }]] });
  });
  it("Hindi bullets work the same way", () => {
    expect(parseRich("ध्यान दें:\n- उम्र\n- प्रीमियम")[1]).toMatchObject({ kind: "ul" });
  });
  it("gives plain text for places without formatting", () => {
    expect(plainText("**Pros**\n- a")).toBe("Pros\n- a");
  });
});
