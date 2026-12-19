import { expect, test } from "@/tests/support/run";
import { e2eAuthStatePath } from "@/tests/support/run-dir";

test.describe("with a session", () => {
  test.use({ storageState: e2eAuthStatePath() });

  test("signed-in /login and / redirect to /organisations", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page).toHaveURL(/\/organisations$/);

    await page.goto("/");
    await expect(page).toHaveURL(/\/organisations$/);
  });

  test("authenticated responses are private and not cached", async ({
    request,
  }) => {
    const login = await request.get("/login", { maxRedirects: 0 });
    expect(login.status()).toBe(307);
    expect(login.headers()["cache-control"]).toContain("no-store");

    const home = await request.get("/", { maxRedirects: 0 });
    expect(home.status()).toBe(307);
    expect(home.headers()["cache-control"]).toContain("no-store");
  });
});
