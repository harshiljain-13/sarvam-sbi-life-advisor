import { describe, expect, it } from "vitest";
import { kbLog } from "./index";

describe("kbLog (knowledge-base use recorded per turn for the evals)", () => {
  it("keeps every cited page of a document, not just the first, and drops exact repeats", () => {
    const log = kbLog(2,
      [{ cite_id: "a", label: "smart-shield-plus--policy_document.md", page: 7 },
       { cite_id: "b", label: "smart-shield-plus--policy_document.md", page: 21 },
       { cite_id: "c", label: "smart-shield-plus--policy_document.md", page: 21 }],
      [{ cite_id: "a", label: "smart-shield-plus--policy_document.md", page: 7 },
       { cite_id: "b", label: "smart-shield-plus--policy_document.md", page: 21 }]);
    expect(log.searches).toBe(2);
    expect(log.cited).toEqual([{ doc: "smart-shield-plus--policy_document", page: 7 }, { doc: "smart-shield-plus--policy_document", page: 21 }]);
    expect(log.offered).toHaveLength(2);
  });
  it("records a turn that searched but cited nothing", () => {
    expect(kbLog(1, [], [])).toEqual({ searches: 1, offered: [], cited: [] });
  });
});
