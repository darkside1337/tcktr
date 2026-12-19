import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { waitForPageHydration } from "@/tests/support/hydration";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

function bell(page: Page): Locator {
  // The accessible name carries the count: "Notifications, 3 unread".
  return page.getByRole("button", { name: /^Notifications/ });
}

async function openBell(page: Page): Promise<Locator> {
  await bell(page).click();
  const dialog = page.getByRole("dialog", { name: /^Notifications/ });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe("S-09 mobile notifications", () => {
  let run: Run;
  let owner: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let organizationId: string;
  let ticketId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("mobile-notify-owner", "Omar Owner");
    customer = await run.createUser("mobile-notify-customer", "Cara Customer");
    orgSlug = `e2e-${run.id}-mobile-notify`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Mobile Notify`,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: customer.id, role: "customer" },
      ],
    });
    ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Printer is offline",
    });
    await run.seedMessage({
      ticketId,
      authorUserId: customer.id,
      visibility: "public",
      body: "It will not print anything.",
    });
  });

  test("the phone sheet opens as a full-height dialog with a named close and Escape returns focus", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => matchMedia("(pointer: coarse)").matches),
    ).toBe(true);
    const notificationId = randomUUID();
    run.track("notifications", notificationId);
    await run.pg.query(
      `insert into public.notifications
         (id, recipient_user_id, organization_id, ticket_id, type, payload, read_at)
       values ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
      [
        notificationId,
        owner.id,
        organizationId,
        ticketId,
        "ticket.status_changed",
        JSON.stringify({ ticketId, eventId: randomUUID() }),
        null,
      ],
    );
    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);

    await expect(bell(page)).toHaveCSS("width", "44px");
    const panel = await openBell(page);

    const close = panel.getByRole("button", { name: "Close notifications" });
    await expect(close).toBeVisible();
    await expectNoBlockingAxe(page);

    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(bell(page)).toBeFocused();
  });
});
