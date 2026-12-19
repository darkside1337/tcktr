import { describe, expect, it } from "vitest";

import { createTestTranslator } from "@/tests/support/i18n";

describe("tests/support/i18n", () => {
  it("creates a translator over en.json", () => {
    const t = createTestTranslator("en-GB");
    expect(t("Common.appName")).toBe("Tcktr");
  });

  it("fails loudly on missing keys", () => {
    const t = createTestTranslator("en-GB");
    expect(() => t("Common.missing" as never)).toThrow();
  });
});
