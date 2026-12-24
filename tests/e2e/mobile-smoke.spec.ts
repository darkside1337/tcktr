import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box, settle } from "@/tests/support/geometry";
import { expect, test } from "@/tests/support/run";

test.describe("mobile smoke", () => {
  test("signed out /login is touch-sized and axe clean", async ({ page }) => {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(supabaseUrl).toBeTruthy();

    // End the OAuth navigation without replacing the document so the tapped
    // state stays observable and Google is never reached.
    await page.route(`${supabaseUrl}/auth/v1/authorize**`, async (route) => {
      await route.fulfill({ status: 204, body: "" });
    });

    await page.goto("/login");

    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();
    await expectNoBlockingAxe(page);

    const button = page.getByRole("button", { name: "Continue with Google" });
    const buttonBox = await box(button);
    expect(buttonBox.height).toBeGreaterThanOrEqual(44);
    expect(buttonBox.width).toBeGreaterThanOrEqual(44);

    await button.tap();
    await expect(
      page.getByRole("button", { name: "Redirecting to Google…" }),
    ).toBeDisabled();
  });

  test("signed in, the phone chrome opens both sheets and returns focus", async ({
    page,
    request,
    run,
  }) => {
    const owner = await run.createUser("mobile-owner", "Mobile Owner");
    const orgSlug = `e2e-${run.id}-mobile`;
    await run.seedOrganization({
      name: `E2E ${run.id} Mobile`,
      slug: orgSlug,
      members: [{ userId: owner.id, role: "owner" }],
    });
    await run.signIn(request, page.context(), owner);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    expect(response?.status()).toBe(200);

    await expect(
      page.getByRole("heading", { level: 1, name: "Queue" }),
    ).toBeVisible();

    // The desktop rail is in the DOM but hidden; the phone uses the header
    // trigger instead.
    await expect(page.locator("aside")).toBeHidden();
    await expect(
      page.getByRole("navigation", { name: "Staff navigation" }),
    ).toBeHidden();

    const headerBox = await box(page.locator("header"));
    expect(Math.round(headerBox.height)).toBe(56);

    await settle(page);
    await expectNoBlockingAxe(page);

    const navigationTrigger = page.getByRole("button", {
      name: "Open navigation",
    });
    const navigationBox = await box(navigationTrigger);
    expect(Math.round(navigationBox.height)).toBe(36);
    const navigationHitArea = await page.evaluate(() => {
      const element = document.querySelector(
        'button[aria-label="Open navigation"]',
      );
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      const points: [number, number][] = [
        [rect.left - 3, rect.top + rect.height / 2],
        [rect.right + 3, rect.top + rect.height / 2],
        [rect.left + rect.width / 2, rect.top - 3],
        [rect.left + rect.width / 2, rect.bottom + 3],
      ];
      return points.every(
        ([x, y]) => document.elementFromPoint(x, y) === element,
      );
    });
    expect(navigationHitArea).toBe(true);

    await navigationTrigger.tap();
    const navigationSheet = page.getByRole("dialog", { name: "Navigation" });
    await expect(navigationSheet).toBeVisible();
    await expect(
      navigationSheet.getByRole("navigation", { name: "Staff navigation" }),
    ).toBeVisible();
    await expect(
      navigationSheet.getByRole("link", { name: "Tcktr home" }),
    ).toBeVisible();

    // The drawer's foot: the frame's 300px drawer, Settings, and the account
    // row that owns sign-out (no second bare sign-out control).
    const drawerBox = await box(navigationSheet);
    expect(Math.round(drawerBox.width)).toBe(300);
    await expect(
      navigationSheet.getByRole("link", { name: "Settings", exact: true }),
    ).toBeVisible();
    const accountRow = navigationSheet.getByRole("button", {
      name: /Account menu for/,
    });
    await expect(accountRow).toContainText(owner.email);
    await accountRow.tap();
    await expect(
      page.getByRole("menuitem", { name: "Sign out" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    const closeBox = await box(
      navigationSheet.getByRole("button", { name: "Close" }),
    );
    expect(closeBox.height).toBeGreaterThanOrEqual(44);

    await page.keyboard.press("Escape");
    await expect(navigationSheet).toBeHidden();
    await expect(navigationTrigger).toBeFocused();

    const filtersTrigger = page.getByRole("button", { name: "Filters" });
    const filtersBox = await box(filtersTrigger);
    expect(filtersBox.height).toBeGreaterThanOrEqual(44);

    await filtersTrigger.tap();
    const filtersSheet = page.getByRole("dialog", { name: "Filters" });
    await expect(filtersSheet).toBeVisible();
    await expect(
      filtersSheet.getByRole("group", { name: "Status" }),
    ).toBeVisible();
    await expect(
      filtersSheet.getByRole("group", { name: "Priority" }),
    ).toBeVisible();
    await settle(page);
    await expectNoBlockingAxe(page);

    await page.keyboard.press("Escape");
    await expect(filtersSheet).toBeHidden();
    await expect(filtersTrigger).toBeFocused();
  });

  test("the phone navigation sheet closes after in-organisation navigation", async ({
    page,
    request,
    run,
  }) => {
    const owner = await run.createUser("mobile-nav-owner", "Mobile Nav Owner");
    const orgSlug = `e2e-${run.id}-mobile-nav`;
    await run.seedOrganization({
      name: `E2E ${run.id} Mobile Nav`,
      slug: orgSlug,
      members: [{ userId: owner.id, role: "owner" }],
    });
    await run.signIn(request, page.context(), owner);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { level: 1, name: "Queue" }),
    ).toBeVisible();

    const navigationTrigger = page.getByRole("button", {
      name: "Open navigation",
    });
    const navigationSheet = page.getByRole("dialog", { name: "Navigation" });

    await navigationTrigger.tap();
    await expect(navigationSheet).toBeVisible();
    await navigationSheet
      .getByRole("link", { name: "Members", exact: true })
      .tap();
    await page.waitForURL(`**/o/${orgSlug}/members`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Members" }),
    ).toBeVisible();
    await expect(navigationSheet).toBeHidden();

    // A same-route link still closes the modal drawer.
    await navigationTrigger.tap();
    await expect(navigationSheet).toBeVisible();
    await navigationSheet
      .getByRole("link", { name: "Members", exact: true })
      .tap();
    await expect(navigationSheet).toBeHidden();
    await expect(
      page.getByRole("heading", { level: 1, name: "Members" }),
    ).toBeVisible();
  });
});
