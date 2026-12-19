import { describe, expect, it } from "vitest";

import { getActionTranslator } from "@/lib/i18n/action-translator";

describe("action translator seam (Vitest alias)", () => {
  it("returns an English translator without Next request context", async () => {
    const t = await getActionTranslator();
    expect(t("Common.appName")).toBe("Tcktr");
  });
});
