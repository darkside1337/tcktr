import { type Page } from "@playwright/test";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box, settle } from "@/tests/support/geometry";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

const P21_HEADING = "This page does not exist";
const P21_EXPLANATION =
  "The link may be out of date or mistyped. Nothing has changed in your account.";
const P21_EXIT = "Go to organisations";
const P21_SECONDARY = "Sign in with another account";

// P-21 is one surface for every unavailable resource: same status, same
// heading, same generic copy, and none of the organisation chrome. The exit is
// chosen by context; the copy never names the resource.
async function expectP21Surface(
  page: Page,
  responseStatus: number,
  {
    exitLabel = P21_EXIT,
    exitHref = "/organisations",
    status = 404,
    secondary = "switch",
  }: {
    exitLabel?: string;
    exitHref?: string;
    status?: number;
    secondary?: "switch" | "signin";
  } = {},
) {
  expect(responseStatus).toBe(status);
  await expect(
    page.getByRole("heading", { level: 1, name: P21_HEADING }),
  ).toBeVisible();
  await expect(page.getByText(P21_EXPLANATION)).toBeVisible();
  await expect(page.locator("header")).toHaveCount(0);
  await expect(page.locator("aside")).toHaveCount(0);
  await expect(page.locator("nav")).toHaveCount(0);
  await expect(page.getByRole("link", { name: exitLabel })).toHaveAttribute(
    "href",
    exitHref,
  );
  if (secondary === "signin") {
    await expect(
      page.getByRole("link", { name: "Sign in", exact: true }),
    ).toHaveAttribute("href", "/login");
    await expect(page.getByRole("button", { name: P21_SECONDARY })).toHaveCount(
      0,
    );
  } else {
    await expect(
      page.getByRole("button", { name: P21_SECONDARY }),
    ).toBeVisible();
  }
}

test.describe("P-21 not found and no access", () => {
  let run: Run;
  let owner: E2eUser;
  let outsider: E2eUser;
  let suspended: E2eUser;
  let removed: E2eUser;
  let customer: E2eUser;
  let otherCustomer: E2eUser;
  let orgSlug: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("p21-owner", "P21 Owner");
    outsider = await run.createUser("p21-outsider", "P21 Outsider");
    suspended = await run.createUser("p21-suspended", "P21 Suspended");
    removed = await run.createUser("p21-removed", "P21 Removed");
    customer = await run.createUser("p21-customer", "P21 Customer");
    otherCustomer = await run.createUser(
      "p21-other-customer",
      "P21 Other Customer",
    );

    orgSlug = `e2e-${run.id}-p21`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} P21`,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: suspended.id, role: "agent", status: "suspended" },
        { userId: removed.id, role: "agent", status: "removed" },
        { userId: customer.id, role: "customer" },
        { userId: otherCustomer.id, role: "customer" },
      ],
    });

    await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: otherCustomer.id,
      subject: "Another customer's request",
    });
  });

  test("an unknown route renders the bare root P-21 surface", async ({
    page,
  }) => {
    const response = await page.goto("/__nope__");
    await expectP21Surface(page, response?.status() ?? 0, {
      secondary: "signin",
    });
    await expect(page).toHaveTitle("Page not found · Tcktr");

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
    await expect(page).toHaveTitle("No access · Tcktr");
  });

  test("a person with no membership is the same surface", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), outsider);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    await expectP21Surface(page, response?.status() ?? 0);
    await expect(page).toHaveTitle("No access · Tcktr");
  });

  test("a suspended membership is the same surface, never role denied", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), suspended);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    await expectP21Surface(page, response?.status() ?? 0);
    await expect(page).toHaveTitle("No access · Tcktr");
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
    await expect(page).toHaveTitle("No access · Tcktr");
    await expect(
      page.getByRole("heading", { name: /access denied/i }),
    ).toHaveCount(0);
  });

  test("another customer's ticket exits to their own requests", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    const response = await page.goto(`/o/${orgSlug}/tickets/1`);
    await expectP21Surface(page, response?.status() ?? 0, {
      exitLabel: "Go to your requests",
      exitHref: `/o/${orgSlug}/tickets`,
      status: 200,
    });
    await expect(page).toHaveTitle("Ticket not available · Tcktr");
  });

  // A ticket-looking URL alone must not upgrade "No access" to "Ticket not
  // available": a non-member cannot be told the ticket segment resolved.
  test("a non-member on a ticket URL keeps the server's no-access title", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), outsider);
    const response = await page.goto(`/o/${orgSlug}/tickets/1`);
    await expectP21Surface(page, response?.status() ?? 0);
    await expect(page).toHaveTitle("No access · Tcktr");
  });

  test("an unknown organisation on a ticket URL keeps the no-access title", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), outsider);
    const response = await page.goto(`/o/e2e-unknown-${run.id}/tickets/1`);
    await expectP21Surface(page, response?.status() ?? 0);
    await expect(page).toHaveTitle("No access · Tcktr");
  });

  test("a staff member on an unknown ticket exits to the queue", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    const response = await page.goto(`/o/${orgSlug}/tickets/999`);
    await expectP21Surface(page, response?.status() ?? 0, {
      exitLabel: "Go to the queue",
      exitHref: `/o/${orgSlug}/tickets`,
      status: 200,
    });
    await expect(page).toHaveTitle("Ticket not available · Tcktr");
  });

  test("an int4 boundary ticket number is not available, never an error", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    for (const number of ["2147483647", "2147483648"]) {
      const response = await page.goto(`/o/${orgSlug}/tickets/${number}`);
      await expectP21Surface(page, response?.status() ?? 0, {
        exitLabel: "Go to the queue",
        exitHref: `/o/${orgSlug}/tickets`,
        status: 200,
      });
      await expect(page).toHaveTitle("Ticket not available · Tcktr");
    }
  });

  test("signing in with another account signs out and returns to P-01", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await page.getByRole("button", { name: P21_SECONDARY }).click();
    await page.waitForURL("**/login");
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
      fontSize: "36px",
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
      "/login?reason=session-expired&next=%2Forganisations%3Fcreate%3D1",
    );

    // The expired action created nothing.
    const created = await run.pg.query(
      "select id from public.organizations where slug = $1",
      [slug],
    );
    expect(created.rowCount).toBe(0);

    await run.signIn(request, context, outsider);
    await page.goto("/organisations?create=1");
    const restoredDialog = page.getByRole("dialog", {
      name: "Create organisation",
    });
    await expect(restoredDialog).toBeVisible();
    await expect(restoredDialog.getByLabel("Organisation name")).toHaveValue(
      name,
    );
    await expect(restoredDialog.getByLabel("Web address")).toHaveValue(slug);
    await expectNoBlockingAxe(page);
  });
});
