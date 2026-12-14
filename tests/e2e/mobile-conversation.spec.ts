import type { Locator } from "@playwright/test";
import { expectNoBlockingAxe } from "../support/axe";
import { box } from "../support/geometry";
import { expect, test, type E2eUser, type Run } from "../support/run";

async function expectTouchTarget(locator: Locator) {
  const measured = await box(locator);
  expect(measured.height).toBeGreaterThanOrEqual(44);
  expect(measured.width).toBeGreaterThanOrEqual(44);
}

test.describe("P-10 at 390 on a coarse pointer", () => {
  let run: Run;
  let staff: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    staff = await run.createUser("mobile-conversation-staff", "Ada Agent");
    customer = await run.createUser(
      "mobile-conversation-customer",
      "Cara Customer",
    );

    orgSlug = `e2e-${run.id}-mobile-conversation`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Mobile Conversation`,
      slug: orgSlug,
      members: [
        { userId: staff.id, role: "owner" },
        { userId: customer.id, role: "customer" },
      ],
    });

    const openTicket = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Card declined on renewal",
      status: "in_progress",
      priority: "high",
    });
    await run.seedMessage({
      ticketId: openTicket,
      authorUserId: customer.id,
      visibility: "public",
      body: "The card was charged twice.",
    });

    const closedTicket = await run.seedTicket({
      organizationId,
      number: 2,
      customerUserId: customer.id,
      subject: "Old request",
      status: "closed",
    });
    await run.seedMessage({
      ticketId: closedTicket,
      authorUserId: customer.id,
      visibility: "public",
      body: "This is over.",
    });
  });

  test("the summary, sheet, facts and usable composer fit 390", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    await expect(page.locator("[data-ticket-summary]")).toBeVisible();
    await expect(page.locator("[data-ticket-rail]")).toBeHidden();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);

    const details = page.getByRole("button", { name: "Ticket details" });
    await expectTouchTarget(details);
    await details.click();
    const sheet = page.getByRole("dialog", { name: "Ticket details" });
    await expect(sheet).toBeVisible();

    for (const [label, value] of [
      ["Assignee", "Unassigned"],
      ["Priority", "High"],
      ["Status", "In progress"],
      ["Requester", "Cara Customer"],
    ] as const) {
      await expect(sheet.getByText(label, { exact: true })).toBeVisible();
      if (label === "Requester") {
        await expect(sheet.getByText(value, { exact: true })).toBeVisible();
      } else {
        // The native option is never "visible" to Playwright; the visible truth
        // is the value the disabled select shows.
        await expect(
          sheet
            .getByRole("combobox", { name: label })
            .locator("option:checked"),
        ).toHaveText(value);
      }
    }
    for (const [label, reason] of [
      ["Priority", "Changing the priority arrives in a later release."],
      ["Status", "Changing the status arrives in a later release."],
    ] as const) {
      const control = sheet.getByRole("combobox", { name: label });
      await expect(control).toBeDisabled();
      await expect(control).toHaveAttribute(
        "aria-describedby",
        `sheet-${label.toLowerCase()}-reason`,
      );
      await expect(sheet.getByText(reason)).toBeVisible();
    }

    // Assignee is live from S-06 on, so it is an enabled control with the
    // active staff as choices and a 44px target at a coarse pointer.
    const assignee = sheet.getByRole("combobox", { name: "Assignee" });
    await expect(assignee).toBeEnabled();
    await expect(assignee.locator("option:checked")).toHaveText("Unassigned");
    await expect(
      assignee.locator("option", { hasText: "Ada Agent" }),
    ).toHaveCount(1);
    await expectTouchTarget(assignee);
    await expectNoBlockingAxe(page);

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(details).toBeFocused();

    const composer = page.locator("#reply-body-public");
    await expect(composer).toBeEnabled();
    await expectTouchTarget(composer);
    await expectTouchTarget(page.getByRole("button", { name: "Send reply" }));
    await expectTouchTarget(page.getByRole("tab", { name: "Public reply" }));
    await expectTouchTarget(page.getByRole("tab", { name: "Internal note" }));

    const close = page.getByRole("button", { name: "Close ticket" });
    await expect(close).toBeDisabled();
    await expect(
      page
        .getByText("Changing the status arrives in a later release.")
        .filter({ visible: true }),
    ).toBeVisible();

    await expectNoBlockingAxe(page);
  });

  test("a reply after the session is lost shows the saved reply at 390", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    await page
      .locator("#reply-body-public")
      .fill("Mobile draft kept after the session was lost.");
    await page.context().clearCookies();
    await page.getByRole("button", { name: "Send reply" }).click();

    await expect(
      page.getByRole("heading", { level: 2, name: "Your session has expired" }),
    ).toBeVisible();
    await expect(page.locator("#reply-body-public")).toHaveCount(0);
    await expect(page.getByText("Saved reply")).toBeVisible();
    await expect(
      page.getByText("Mobile draft kept after the session was lost."),
    ).toBeVisible();

    const signIn = page.getByRole("link", { name: "Sign in again" });
    const queue = page.getByRole("link", { name: "Go to the queue" });
    await expectTouchTarget(signIn);
    await expectTouchTarget(queue);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await expectNoBlockingAxe(page);
  });

  test("the closed ticket keeps the pinned notice and drops the composer", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets/2`);

    await expect(page.getByText("This ticket is closed")).toBeVisible();
    await expect(
      page.getByText("Reopening arrives in a later release."),
    ).toBeVisible();
    await expect(page.locator("#reply-body-public")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Close ticket" }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await expectNoBlockingAxe(page);
  });
});
