import { describe, expect, it } from "vitest";

import { resolveMessage } from "@/lib/i18n/error-message";
import type { MessageKey } from "@/lib/i18n/message-key";
import { getActionTranslator } from "@/lib/i18n/server";

const keys = {
  displayNameRequired: "Account.Validation.displayNameRequired",
} as const satisfies Record<string, MessageKey>;

describe("action translator seam (Vitest alias)", () => {
  it("returns an English translator without Next request context", async () => {
    const t = await getActionTranslator();
    expect(t("Common.appName")).toBe("Tcktr");
  });

  it("resolves a Phase 2 catalog key without Next request context", async () => {
    const t = await getActionTranslator();
    expect(resolveMessage(t, keys, "displayNameRequired")).toBe(
      "Enter a display name",
    );
  });
});
