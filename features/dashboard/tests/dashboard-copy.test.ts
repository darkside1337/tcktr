import { describe, expect, it } from "vitest";
import { createTestTranslator } from "@/tests/support/i18n";

const ARABIC = "ar-u-ca-gregory-nu-latn";

// The dashboard's counts and freshness copy: English stays byte-identical,
// Arabic selects a real plural branch per category and keeps Latin digits (D4).
describe("dashboard copy", () => {
  const en = createTestTranslator("en-GB");
  const ar = createTestTranslator(ARABIC);

  it("keeps the English header, total and freshness lines byte-identical", () => {
    expect(en("Dashboard.count", { count: 0 })).toBe("0 tickets");
    expect(en("Dashboard.count", { count: 1 })).toBe("1 ticket");
    expect(en("Dashboard.count", { count: 13 })).toBe("13 tickets");
    expect(en("Dashboard.counts.ofTotal", { total: 1 })).toBe("of 1 ticket");
    expect(en("Dashboard.counts.ofTotal", { total: 38 })).toBe("of 38 tickets");
    expect(en("Dashboard.freshness.updated", { time: "09:41" })).toBe(
      "Updated 09:41",
    );
  });

  it("uses a distinct Arabic plural branch per category with Latin digits", () => {
    const samples = [0, 1, 2, 3, 11, 100] as const;
    const forms = samples.map((count) => ar("Dashboard.count", { count }));

    // zero, one, two, few, many, other: the six samples cover all six.
    expect(new Set(forms).size).toBe(6);
    // Branches that carry the number render it as Latin digits (D4).
    expect(forms[samples.indexOf(3)]).toContain("3");
    expect(forms[samples.indexOf(11)]).toContain("11");
    expect(forms[samples.indexOf(100)]).toContain("100");
    for (const form of forms) {
      expect(form).not.toMatch(/[٠-٩]/);
    }

    // The card's total line is a second plural message with the same argument.
    expect(ar("Dashboard.counts.ofTotal", { total: 38 })).toContain("38");
  });

  it("keeps the freshness time as an interpolated token, not translated text", () => {
    expect(ar("Dashboard.freshness.updated", { time: "09:41" })).toContain(
      "09:41",
    );
  });
});
