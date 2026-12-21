import { describe, expect, it } from "vitest";
import type { MessageKey } from "@/lib/i18n/message-key";
import { createTestTranslator } from "@/tests/support/i18n";

const arabic = createTestTranslator("ar-u-ca-gregory-nu-latn");
const english = createTestTranslator("en-GB");

// Proves the slice-1 Arabic catalog is loaded by the shared helper and can
// resolve the same keys as English. The e2e suite does the browser half.
const SLICE_ONE_KEYS: MessageKey[] = [
  "Common.notFound.title",
  "Auth.login.title",
  "Auth.login.reasons.provider-error.title",
  "InviteAcceptance.join.title",
  "InviteAcceptance.outcomes.expired.title",
];

describe("slice-1 Arabic catalog", () => {
  it.each(SLICE_ONE_KEYS)("resolves %s in Arabic, not English", (key) => {
    const values = { organizationName: "Northwind" };
    const inArabic = arabic(key, values);
    expect(inArabic.trim().length).toBeGreaterThan(0);
    expect(inArabic).not.toBe(english(key, values));
  });

  it("keeps Latin brand and user values inside Arabic copy", () => {
    const title = arabic("InviteAcceptance.join.title", {
      organizationName: "Northwind",
    });
    expect(title).toContain("Northwind");
    expect(title).toMatch(/\p{Script=Arabic}/u);
  });
});
