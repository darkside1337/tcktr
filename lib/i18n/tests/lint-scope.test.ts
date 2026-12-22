import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

// Slice 11 replaced the per-slice file allowlists with broad production globs.
// This guard resolves the real flat config per path, so an allowlist cannot
// quietly return and leave a directory unchecked. eslint 9 ships no bundled
// types here, so the two methods this guard needs are declared locally.
type EslintConfig = { rules?: Record<string, unknown> };
type EslintApi = {
  ESLint: new (options?: { cwd?: string }) => {
    calculateConfigForFile(file: string): Promise<EslintConfig>;
  };
};

const require = createRequire(import.meta.url);
const { ESLint } = require("eslint") as EslintApi;

const RULE = "i18next/no-literal-string";
const eslint = new ESLint({ cwd: process.cwd() });

type Resolved = {
  severity: number;
  options: Record<string, unknown> | undefined;
};

async function resolveRule(file: string): Promise<Resolved> {
  const config = await eslint.calculateConfigForFile(file);
  const entry = config.rules?.[RULE];
  if (!Array.isArray(entry)) {
    return { severity: entry === "error" ? 2 : 0, options: undefined };
  }
  return {
    severity:
      typeof entry[0] === "number" ? entry[0] : entry[0] === "error" ? 2 : 0,
    options: entry[1] as Record<string, unknown> | undefined,
  };
}

describe("literal-string lint scope", () => {
  it("is an error for production files in every top-level source directory", async () => {
    const files = [
      "app/layout.tsx",
      "app/o/[orgSlug]/tickets/page.tsx",
      "features/tickets/components/queue-row.tsx",
      "components/ui/sheet.tsx",
      "components/shared/app-header.tsx",
      "lib/permissions/roles.ts",
    ];

    for (const file of files) {
      expect((await resolveRule(file)).severity, file).toBe(2);
    }
  });

  it("keeps the rule's reviewed options", async () => {
    const { options } = await resolveRule(
      "features/tickets/components/queue-row.tsx",
    );

    expect(options).toMatchObject({
      mode: "jsx-only",
      "jsx-attributes": {
        include: expect.arrayContaining([
          "title",
          "aria-label",
          "placeholder",
          "alt",
          "label",
        ]),
      },
      callees: { exclude: ["t", "t.rich"] },
    });
  });

  it("is off for the design-system English island", async () => {
    expect((await resolveRule("app/design-system/page.tsx")).severity).toBe(0);
  });

  it("is off for tests", async () => {
    for (const file of [
      "features/tickets/tests/queue-vocabulary.test.ts",
      "features/conversations/tests/status-states.test.ts",
      "tests/e2e/i18n-arabic.spec.ts",
    ]) {
      expect((await resolveRule(file)).severity, file).toBe(0);
    }
  });
});
