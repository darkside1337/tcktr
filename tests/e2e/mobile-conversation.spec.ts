import type { Locator } from "@playwright/test";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box } from "@/tests/support/geometry";
import { waitForHydration } from "@/tests/support/hydration";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

async function expectTouchTarget(locator: Locator) {
  await expect(locator).toBeVisible();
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

    const resolvedTicket = await run.seedTicket({
      organizationId,
      number: 3,
      customerUserId: customer.id,
      subject: "Invoice copy",
      status: "resolved",
      priority: "normal",
    });
    await run.seedMessage({
      ticketId: resolvedTicket,
      authorUserId: customer.id,
      visibility: "public",
      body: "Please send a copy of the invoice.",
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

    // The sheet orders Status, Priority, Assignee radiogroups, then the
    // requester fact. Tiles render in table order; from in_progress the
    // Closed tile is SPEC-illegal and stays disabled.
    const groupOrder = await sheet
      .locator("[data-detail-radiogroup]")
      .evaluateAll((groups) =>
        groups.map((group) => group.getAttribute("data-detail-radiogroup")),
      );
    expect(groupOrder).toEqual(["status", "priority", "assigneeUserId"]);
    const tile = (group: string, label: string) =>
      sheet.locator(
        `[data-detail-radiogroup="${group}"] label[data-detail-choice]`,
        { hasText: label },
      );
    const radio = (group: string, label: string) =>
      sheet
        .locator(`[data-detail-radiogroup="${group}"]`)
        .getByRole("radio", { name: label });
    const statusLabels = await sheet
      .locator('[data-detail-radiogroup="status"] [data-detail-choice-label]')
      .allTextContents();
    expect(statusLabels).toEqual([
      "Open",
      "In progress",
      "Waiting for customer",
      "Resolved",
      "Closed",
    ]);
    await expect(radio("status", "In progress")).toBeChecked();
    await expect(radio("status", "Closed")).toBeDisabled();
    await expect(radio("status", "Open")).toBeEnabled();
    await expect(radio("priority", "High")).toBeChecked();
    await expect(radio("assigneeUserId", "Unassigned")).toBeChecked();
    for (const label of ["Assignee", "Priority", "Status", "Requester"]) {
      await expect(sheet.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(
      sheet.getByText("Cara Customer", { exact: true }),
    ).toBeVisible();
    // Cara Customer owns all three seeded tickets in this organisation.
    await expect(sheet.getByText("3 requests", { exact: true })).toBeVisible();
    for (const [group, label] of [
      ["status", "In progress"],
      ["priority", "High"],
      ["assigneeUserId", "Ada Agent"],
    ] as const) {
      await expect(radio(group, label)).toBeEnabled();
      await expectTouchTarget(tile(group, label));
    }
    await expect(
      sheet.locator('[data-detail-radiogroup="status"]'),
    ).not.toHaveAttribute("aria-describedby");
    await expect(
      sheet.getByText("Changing the priority arrives in a later release."),
    ).toHaveCount(0);
    await expect(
      sheet.getByText("Changing the status arrives in a later release."),
    ).toHaveCount(0);
    await expectNoBlockingAxe(page);

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(details).toBeFocused();

    const composer = page.locator("#reply-body-public");
    await expect(composer).toBeEnabled();
    await expectTouchTarget(composer);
    await expectTouchTarget(page.getByRole("button", { name: "Send reply" }));
    // Tabs are text-sized: at a coarse pointer their target is the 44px
    // height (DESIGN §214); the width follows the label, and the framed
    // "Reply" label is legitimately narrower than 44px.
    for (const tabName of ["Reply", "Internal note"] as const) {
      const tabBox = await box(page.getByRole("tab", { name: tabName }));
      expect(tabBox.height).toBeGreaterThanOrEqual(44);
    }
    // The bounded phone column pins the composer inside the first viewport
    // and the document never grows past it.
    const composerBox = await box(page.locator("[data-reply-composer]"));
    expect(composerBox.y + composerBox.height).toBeLessThanOrEqual(844);
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight),
    ).toBeLessThanOrEqual(844);

    await expect(
      page.getByRole("button", { name: "Close ticket" }),
    ).toHaveCount(0);
    await expect(
      page.getByText("Changing the status arrives in a later release."),
    ).toHaveCount(0);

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
      page.getByRole("heading", { level: 2, name: "Your session ended" }),
    ).toBeVisible();
    await expect(page.locator("#reply-body-public")).toHaveCount(0);
    await expect(page.getByText("Saved reply")).toBeVisible();
    // The Not-sent strip is desktop-only; the saved-at line still shows.
    await expect(page.locator("[data-saved-reply-not-sent]")).toBeHidden();
    await expect(page.locator("[data-saved-reply] time")).toBeVisible();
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

    const closedNotice = page.locator("[data-staff-closed-notice-live]");
    await expect(closedNotice.getByText("This ticket is closed")).toBeVisible();
    // The phone body drops the "until the ticket is reopened" clause, and
    // the notice stays pinned inside the first viewport.
    await expect(
      closedNotice.getByText(
        /Customers and staff cannot reply\. Reopening returns it to the queue with its history intact\./,
      ),
    ).toBeVisible();
    const noticeBox = await box(closedNotice);
    expect(noticeBox.y + noticeBox.height).toBeLessThanOrEqual(844);
    const reopen = closedNotice.getByRole("button", { name: "Reopen ticket" });
    await expectTouchTarget(reopen);
    const reopenBox = await box(reopen);
    expect(reopenBox.width).toBeGreaterThanOrEqual(300);
    await expect(page.locator("#reply-body-public")).toHaveCount(0);
    await expect(
      page.locator("[data-status-action-live]").getByRole("button", {
        name: "Close ticket",
      }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await expectNoBlockingAxe(page);
  });

  test("a resolved ticket closes and reopens from the phone actions at 390", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets/3`);
    await waitForHydration(page.locator("#reply-body-public"));

    const close = page.getByRole("button", { name: "Close ticket" });
    await expect(close).toBeVisible();
    await expect(close).toBeEnabled();
    await expectTouchTarget(close);
    await expectNoBlockingAxe(page);

    await close.click();

    const closedNotice = page.locator("[data-staff-closed-notice-live]");
    await expect(closedNotice.getByText("This ticket is closed")).toBeVisible();
    await expect(
      closedNotice.getByText(
        /Customers and staff cannot reply\. Reopening returns it to the queue with its history intact\./,
      ),
    ).toBeVisible();
    await expect(page.locator("#reply-body-public")).toHaveCount(0);
    await expect(page.locator("#staff-closed-title")).toBeFocused();
    await expect(
      page
        .locator("[data-status-action-live]")
        .locator('[role="status"][aria-live="polite"]'),
    ).toHaveText("Status changed to Closed");
    await expectNoBlockingAxe(page);

    const reopen = closedNotice.getByRole("button", { name: "Reopen ticket" });
    await expect(reopen).toBeVisible();
    await expectTouchTarget(reopen);
    await reopen.click();

    const composer = page.locator("#reply-body-public");
    await expect(composer).toBeVisible();
    await expect(composer).toBeFocused();
    await expect(
      closedNotice.locator(':scope > p[role="status"][aria-live="polite"]'),
    ).toHaveText("Status changed to Open");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await expectNoBlockingAxe(page);
  });
});
