import { type Page } from "@playwright/test";
import { expectNoBlockingAxe } from "../support/axe";
import { box, settle } from "../support/geometry";
import { expect, test, type E2eUser, type Run } from "../support/run";

const P21_HEADING = "This page does not exist";
const P21_EXIT = "Go to organisations";

// P-21 is one surface for every unavailable resource: same status, same
// heading, same exit, and none of the organisation chrome.
async function expectP21Surface(page: Page, responseStatus: number) {
  expect(responseStatus).toBe(404);
  await expect(
    page.getByRole("heading", { level: 1, name: P21_HEADING }),
  ).toBeVisible();
  await expect(page.locator("header")).toHaveCount(0);
  await expect(page.locator("aside")).toHaveCount(0);
  await expect(page.locator("nav")).toHaveCount(0);
  await expect(page.getByRole("link", { name: P21_EXIT })).toHaveAttribute(
    "href",
    "/organisations",
  );
}

test.describe("P-21 not found and no access", () => {
  let run: Run;
  let owner: E2eUser;
  let outsider: E2eUser;
  let suspended: E2eUser;
  let removed: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("p21-owner", "P21 Owner");
    outsider = await run.createUser("p21-outsider", "P21 Outsider");
    suspended = await run.createUser("p21-suspended", "P21 Suspended");
    removed = await run.createUser("p21-removed", "P21 Removed");
    customer = await run.createUser("p21-customer", "P21 Customer");

    orgSlug = `e2e-${run.id}-p21`;
    await run.seedOrganization({
      name: `E2E ${run.id} P21`,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: suspended.id, role: "agent", status: "suspended" },
        { userId: removed.id, role: "agent", status: "removed" },
        { userId: customer.id, role: "customer" },
      ],
    });
  });

  test("an unknown route renders the bare root P-21 surface", async ({
    page,
  }) => {
    const response = await page.goto("/__nope__");
    await expectP21Surface(page, response?.status() ?? 0);

    // P-21 has no sign-in control, so the shared shell's skip link must not
    // claim to skip to one.
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toHaveAttribute("href", "#auth-card");

    await expectNoBlockingAxe(page);

    // Keyboard reaches the exit; signed out, the safe destination lands on P-01.
    const exit = page.getByRole("link", { name: P21_EXIT });
    await exit.focus();
    await expect(exit).toBeFocused();
    await page.keyboard.press("Enter");
    await page.waitForURL("**/login");
  });

  test("an unknown organisation slug is the same surface", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), outsider);
    const response = await page.goto(`/o/e2e-unknown-${run.id}/tickets`);
    await expectP21Surface(page, response?.status() ?? 0);
  });

  test("a person with no membership is the same surface", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), outsider);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    await expectP21Surface(page, response?.status() ?? 0);
  });

  test("a suspended membership is the same surface, never role denied", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), suspended);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    await expectP21Surface(page, response?.status() ?? 0);
    await expect(
      page.getByRole("heading", { name: /access denied/i }),
    ).toHaveCount(0);
  });

  test("a removed membership is the same surface, never role denied", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), removed);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    await expectP21Surface(page, response?.status() ?? 0);
    await expect(
      page.getByRole("heading", { name: /access denied/i }),
    ).toHaveCount(0);
  });

  test("a customer membership in S-00 is P-21, not a staff shell", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    await expectP21Surface(page, response?.status() ?? 0);
  });

  test("1440 and 390 keep the 480/358 surface with 16px phone gutters", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/__nope__");

    const surface = page.locator('[data-size="page"]');
    const desktop = await box(surface);
    expect(desktop).not.toBeNull();
    expect(Math.round(desktop.width)).toBe(480);
    expect(Math.round(desktop.x + desktop.width / 2)).toBe(720);

    const heading = page.getByRole("heading", { level: 1, name: P21_HEADING });
    await settle(page);
    const typography = await heading.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        fontSize: style.fontSize,
        lineHeight: style.lineHeight,
        fontWeight: style.fontWeight,
      };
    });
    expect(typography).toEqual({
      fontSize: "34px",
      lineHeight: "44px",
      fontWeight: "600",
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/__nope__");

    const phone = await box(surface);
    expect(phone).not.toBeNull();
    expect(Math.round(phone.width)).toBe(358);
    expect(Math.round(phone.x)).toBe(16);
    expect(Math.round(phone.x + phone.width)).toBe(374);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await expectNoBlockingAxe(page);
  });

  test("P-22 session expiry keeps the organisation draft and offers sign-in", async ({
    page,
    request,
    context,
  }) => {
    const slug = `e2e-${run.id}-expired`;
    const name = `E2E ${run.id} Expired`;

    await run.signIn(request, context, outsider);
    await page.goto("/organisations");

    await page.getByRole("button", { name: "Create organisation" }).click();
    const dialog = page.getByRole("dialog", { name: "Create organisation" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Organisation name").fill(name);
    await dialog.getByLabel("Web address").fill(slug);

    // The session disappears between opening the dialog and submitting it.
    await context.clearCookies();
    await dialog.getByRole("button", { name: "Create organisation" }).click();

    await expect(dialog.getByText("Your session expired.")).toBeVisible();
    await expect(dialog.getByLabel("Organisation name")).toHaveValue(name);
    await expect(dialog.getByLabel("Web address")).toHaveValue(slug);
    await expect(dialog.getByLabel("Organisation name")).toHaveAttribute(
      "readonly",
      "",
    );
    await expect(dialog.getByLabel("Web address")).toHaveAttribute(
      "readonly",
      "",
    );

    const signIn = dialog.getByRole("link", { name: "Sign in again" });
    await expect(signIn).toHaveAttribute(
      "href",
      "/login?reason=session-expired&next=%2Forganisations",
    );

    // The expired action created nothing.
    const created = await run.pg.query(
      "select id from public.organizations where slug = $1",
      [slug],
    );
    expect(created.rowCount).toBe(0);
    await expectNoBlockingAxe(page);
  });
});
