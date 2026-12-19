import { expectNoBlockingAxe } from "../support/axe";
import { box } from "../support/geometry";
import { expect, test } from "../support/run";
import { e2eAuthStatePath } from "../support/run-dir";

test.describe("P-01 sign in", () => {
  test("signed out, it has one Google action and no credential fields", async ({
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
  });

  test("the Google action reaches the local provider and shows redirecting", async ({
    page,
  }) => {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(supabaseUrl).toBeTruthy();

    let authorizeUrl = "";
    await page.route(`${supabaseUrl}/auth/v1/authorize**`, async (route) => {
      authorizeUrl = route.request().url();
      // A 204 ends the navigation without replacing the document, so the
      // redirecting state stays observable and Google is never reached.
      await route.fulfill({ status: 204, body: "" });
    });

    await page.goto("/login");
    await page.getByRole("button", { name: "Continue with Google" }).click();

    await expect(
      page.getByRole("button", { name: "Redirecting to Google…" }),
    ).toBeDisabled();
    await expect(
      page.getByText("You will return here if you cancel at Google."),
    ).toBeVisible();

    expect(authorizeUrl).toContain("/auth/v1/authorize");
    expect(new URL(authorizeUrl).searchParams.get("provider")).toBe("google");
  });

  test("the callback without a code shows the provider error and no session", async ({
    page,
    context,
  }) => {
    await page.goto("/auth/callback");

    await expect(page).toHaveURL(/\/login\?reason=provider-error/);
    await expect(
      page.getByText("Google could not complete the sign-in."),
    ).toBeVisible();

    const cookies = await context.cookies();
    expect(cookies.some((cookie) => cookie.name.includes("auth-token"))).toBe(
      false,
    );
  });

  test("the session-expired reason renders the notice on the same route", async ({
    page,
  }) => {
    await page.goto("/login?reason=session-expired");

    await expect(page).toHaveURL(/\/login\?reason=session-expired/);
    await expect(page.getByText("Your session expired.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue with Google" }),
    ).toBeVisible();
  });

  test("keyboard reaches the skip link, the card and the Google action", async ({
    page,
  }) => {
    await page.goto("/login");

    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("link", { name: "Skip to sign-in" }),
    ).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(page.locator("#auth-card")).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: "Continue with Google" }),
    ).toBeFocused();
  });

  test("has no serious or critical axe violations", async ({ page }) => {
    await page.goto("/login");

    await expectNoBlockingAxe(page);
  });

  test("the card keeps the 400 column at 1440 and fills 358 at 390", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");

    const card = page.locator("#auth-card");
    const button = page.getByRole("button", { name: "Continue with Google" });
    const wideCard = await box(card);
    const wideButton = await box(button);
    expect(wideCard).not.toBeNull();
    expect(wideButton).not.toBeNull();
    expect(Math.round(wideCard.x)).toBe(520);
    expect(Math.round(wideCard.width)).toBe(400);
    expect(Math.round(wideButton.width)).toBe(400 - 48 - 2);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login");

    const phoneCard = await box(card);
    const phoneButton = await box(button);
    expect(phoneCard).not.toBeNull();
    expect(phoneButton).not.toBeNull();
    expect(Math.round(phoneCard.x)).toBe(16);
    expect(Math.round(phoneCard.width)).toBe(358);
    expect(Math.round(phoneButton.width)).toBe(358 - 48 - 2);
  });
});

test.describe("stale local claims", () => {
  test("a valid JWT whose Auth user is gone renders login instead of looping, and keeps the account-deleted notice", async ({
    page,
    request,
    run,
  }) => {
    const user = await run.createUser("stale-claims", "Stale Claims");
    await run.signIn(request, page.context(), user);

    // Asymmetric local verification accepts the JWT without asking Auth,
    // while getUser no longer finds this identity: the two redirect gates
    // must not bounce between each other.
    await run.deleteAuthIdentity(user.id);

    await page.goto("/login");
    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();

    await page.goto("/login?reason=account-deleted");
    await expect(page.getByText("Account deleted")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue with Google" }),
    ).toBeVisible();
  });
});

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
