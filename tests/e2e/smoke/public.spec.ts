import { expect, test } from "@playwright/test";
import { expectNoBlockingAxe } from "@/tests/support/axe";

// Public surfaces only: the production build has no test session route, so
// nothing here signs in.
test.describe("public surfaces on a production build", () => {
  test("the favicon is served as an image", async ({ request }) => {
    const favicon = await request.get("/favicon.ico");
    expect(favicon.status()).toBe(200);
    expect(favicon.headers()["content-type"]).toMatch(/^image\//);
    expect((await favicon.body()).length).toBeGreaterThan(0);
  });

  test("/login has one Google action, no credential inputs and no blocking axe violations", async ({
    page,
  }) => {
    await page.goto("/login");

    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue with Google" }),
    ).toHaveCount(1);
    await expect(page.locator("input")).toHaveCount(0);
    await expect(page.locator("form")).toHaveCount(0);

    await expectNoBlockingAxe(page);
  });

  test("/__nope__ renders the bare P-21 surface", async ({ page }) => {
    const response = await page.goto("/__nope__");
    expect(response?.status()).toBe(404);

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "This page does not exist",
      }),
    ).toBeVisible();
    await expect(page.locator("header")).toHaveCount(0);
    await expect(page.locator("aside")).toHaveCount(0);
    await expect(page.locator("nav")).toHaveCount(0);
  });

  test("/organisations signed out redirects to /login", async ({ page }) => {
    await page.goto("/organisations");

    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();
  });

  test("/o/unknown-slug/tickets signed out redirects to /login with next", async ({
    page,
  }) => {
    const requested = "/o/unknown-slug/tickets";
    await page.goto(requested);

    await expect(page).toHaveURL(/\/login\?next=/);
    const url = new URL(page.url());
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("next")).toBe(requested);
    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();
  });
});
