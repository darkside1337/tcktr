import { createTestTranslator } from "@/tests/support/i18n";
import { expect, test } from "@/tests/support/run";

const arabic = createTestTranslator("ar-u-ca-gregory-nu-latn");

test.describe("Phase 0 i18n locale resolution", () => {
  test("default login page keeps English locale attributes", async ({
    page,
  }) => {
    await page.goto("/login");

    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en-GB");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  });

  test("Arabic cookie is honored when the Arabic flag is on", async ({
    context,
    page,
    baseURL,
  }) => {
    await context.addCookies([
      {
        name: "tcktr_locale",
        value: "ar",
        url: baseURL ?? "http://localhost:3100",
      },
    ]);

    await page.goto("/login");

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: arabic("Auth.login.title"),
      }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  });

  // The main suite runs against a production build, and isPseudoRtlEnabled()
  // is deliberately false under NODE_ENV=production. Dev-mode acceptance is
  // covered by lib/i18n/tests/locale.test.ts and server-config.test.ts.
  test("pseudo-rtl cookie is ignored in production", async ({
    context,
    page,
    baseURL,
  }) => {
    await context.addCookies([
      {
        name: "tcktr_locale",
        value: "pseudo-rtl",
        url: baseURL ?? "http://localhost:3100",
      },
    ]);

    await page.goto("/login");

    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en-GB");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  });

  test("Chromium Intl supports the Arabic locale contract", async ({
    page,
  }) => {
    await page.goto("/login");

    const result = await page.evaluate(() => {
      const locale = "ar-u-ca-gregory-nu-latn";
      return {
        pluralCategories: [0, 1, 2, 3, 11, 100].map((n) =>
          new Intl.PluralRules(locale).select(n),
        ),
        number: new Intl.NumberFormat(locale).format(12345),
        date: new Intl.DateTimeFormat(locale, {
          day: "numeric",
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        }).format(new Date("2026-12-05T15:04:05Z")),
        list: new Intl.ListFormat(locale, {
          style: "long",
          type: "conjunction",
        }).format(["أ", "ب", "ج"]),
        relative: new Intl.RelativeTimeFormat(locale, {
          numeric: "always",
          style: "long",
        }).format(-3, "minute"),
        enDate: new Intl.DateTimeFormat("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        }).format(new Date("2026-12-05T15:04:05Z")),
        enList: new Intl.ListFormat("en-GB", {
          style: "long",
          type: "conjunction",
        }).format(["a", "b", "c"]),
      };
    });

    expect(result.pluralCategories).toEqual([
      "zero",
      "one",
      "two",
      "few",
      "many",
      "other",
    ]);
    expect(result.number).toBe("12,345");
    expect(result.number).not.toMatch(/[٠-٩]/);
    expect(result.date).toContain("2026");
    expect(result.date).not.toMatch(/[٠-٩]/);
    expect(result.list).toBe("أ وب وج");
    expect(result.relative).toContain("3");
    expect(result.relative).not.toMatch(/[٠-٩]/);
    expect(result.enDate).toBe("5 Dec 2026");
    expect(result.enList).toBe("a, b and c");
  });
});
