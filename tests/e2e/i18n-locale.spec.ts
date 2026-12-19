import { expect, test } from "../support/run";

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
  }) => {
    await context.addCookies([
      {
        name: "tcktr_locale",
        value: "ar",
        url: "http://localhost:3100",
      },
    ]);

    await page.goto("/login");

    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute(
      "lang",
      "ar-u-ca-gregory-nu-latn",
    );
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  });

  test("pseudo-rtl cookie is accepted outside production", async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        name: "tcktr_locale",
        value: "pseudo-rtl",
        url: "http://localhost:3100",
      },
    ]);

    await page.goto("/login");

    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en-GB");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  });
});
