import type { Locator, Page } from "@playwright/test";
import { expectNoBlockingAxe } from "../support/axe";
import { expect, test, type E2eUser, type Run } from "../support/run";

const UNASSIGNED_SUBJECT = "Printer is offline";
const TEAMMATE_SUBJECT = "Renewal receipt";

// The rail is the only mounted control at desktop width; the sheet's control
// exists only while its dialog is open, so the desktop helper is unambiguous.
function assigneeSelect(page: Page): Locator {
  return page.getByRole("combobox", { name: "Assignee" });
}

function assigneeStatus(scope: Page | Locator): Locator {
  return scope.locator("[data-assignee-control]").getByRole("status");
}

const RAIL_SELECT = '[data-ticket-rail] select[name="assigneeUserId"]';

// A full page load is interactive to Playwright before React has hydrated the
// server-rendered select; acting then lets the replayed change event read the
// mount-time default. Wait until the element carries React's props with the
// live change handler attached.
async function waitForHydration(select: Locator) {
  await expect
    .poll(
      () =>
        select.evaluate((element) =>
          Object.entries(element).some(([key, value]) => {
            if (!key.startsWith("__reactProps$")) {
              return false;
            }
            const props = value as { onChange?: unknown } | null;
            return typeof props?.onChange === "function";
          }),
        ),
      { timeout: 15_000 },
    )
    .toBe(true);
}

test.describe("S-06 assignment journey", () => {
  let run: Run;
  let admin: E2eUser;
  let agent: E2eUser;
  let suspended: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let organizationId: string;
  let unassignedTicketId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    admin = await run.createUser("assignment-admin", "Amir Admin");
    agent = await run.createUser("assignment-agent", "Ada Agent");
    suspended = await run.createUser("assignment-suspended", "Sasha Suspended");
    customer = await run.createUser("assignment-customer", "Cara Customer");

    orgSlug = `e2e-${run.id}-assignment`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Assignment`,
      slug: orgSlug,
      members: [
        { userId: admin.id, role: "admin" },
        { userId: agent.id, role: "agent" },
        { userId: suspended.id, role: "agent", status: "suspended" },
        { userId: customer.id, role: "customer" },
      ],
    });

    unassignedTicketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: UNASSIGNED_SUBJECT,
    });
    await run.seedMessage({
      ticketId: unassignedTicketId,
      authorUserId: customer.id,
      visibility: "public",
      body: "It will not print anything.",
    });

    // A second open ticket already owned by the admin, so the agent's filtered
    // queue has something it must not show.
    const teammateTicketId = await run.seedTicket({
      organizationId,
      number: 2,
      customerUserId: customer.id,
      subject: TEAMMATE_SUBJECT,
      assigneeUserId: admin.id,
    });
    await run.seedMessage({
      ticketId: teammateTicketId,
      authorUserId: customer.id,
      visibility: "public",
      body: "The receipt never arrived.",
    });
  });

  test("admin assigns from the inbox and the assignee finds the ticket in their filtered list", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await run.signIn(request, page.context(), admin);
    await page.goto(`/o/${orgSlug}/tickets`);

    const row = page
      .locator(`a[href^="/o/${orgSlug}/tickets/1?"]`)
      .filter({ hasText: UNASSIGNED_SUBJECT });
    await expect(row).toBeVisible();
    await row.click();
    await page.waitForURL((url) => url.pathname === `/o/${orgSlug}/tickets/1`);

    const select = assigneeSelect(page);
    await expect(select).toBeEnabled();

    // Only active staff are choices: the suspended agent and the customer are
    // not offered at all.
    await expect(
      select.locator("option", { hasText: "Sasha Suspended" }),
    ).toHaveCount(0);
    await expect(
      select.locator("option", { hasText: "Cara Customer" }),
    ).toHaveCount(0);

    await waitForHydration(select);
    await select.selectOption({ label: "Ada Agent" });
    await expect(assigneeStatus(page)).toHaveText("Assigned to Ada Agent");
    await expectNoBlockingAxe(page);

    // A reload proves the assignment persisted; the announcement does not.
    await page.reload();
    await expect(select.locator("option:checked")).toHaveText("Ada Agent");
    await expect(assigneeStatus(page)).toHaveText("");

    // The assignee finds it in their assignment filter; the other ticket stays
    // out of that filtered list.
    await run.signIn(request, page.context(), agent);
    await page.goto(`/o/${orgSlug}/tickets?assignee=${agent.id}`);
    await expect(
      page
        .locator(`a[href^="/o/${orgSlug}/tickets/1?"]`)
        .filter({ hasText: UNASSIGNED_SUBJECT }),
    ).toBeVisible();
    await expect(
      page
        .locator(`a[href^="/o/${orgSlug}/tickets/2?"]`)
        .filter({ hasText: TEAMMATE_SUBJECT }),
    ).toHaveCount(0);
  });

  test("an agent self-assigns and unassigns their own ticket", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await run.signIn(request, page.context(), agent);
    await page.goto(`/o/${orgSlug}/tickets/1`);

    const select = assigneeSelect(page);
    await waitForHydration(select);
    await expect(select).toBeEnabled();

    await select.selectOption({ label: "Ada Agent" });
    await expect(assigneeStatus(page)).toHaveText("Assigned to Ada Agent");
    await expect(select.locator("option:checked")).toHaveText("Ada Agent");

    await select.selectOption({ label: "Unassigned" });
    await expect(assigneeStatus(page)).toHaveText("Ticket unassigned");
    await expect(select.locator("option:checked")).toHaveText("Unassigned");
  });

  test("an agent sees a teammate's ticket held with the reason", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await run.signIn(request, page.context(), agent);
    await page.goto(`/o/${orgSlug}/tickets/2`);

    const select = assigneeSelect(page);
    await expect(select).toBeDisabled();
    await expect(select.locator("option:checked")).toHaveText("Amir Admin");
    await expect(select).toHaveAttribute(
      "aria-describedby",
      "rail-assignee-reason",
    );
    await expect(
      page.getByText(
        "Only owners and admins can reassign another teammate's ticket.",
      ),
    ).toBeVisible();
  });

  test("keyboard navigation commits once, on Enter", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await run.signIn(request, page.context(), agent);
    await page.goto(`/o/${orgSlug}/tickets/1`);

    const writes: string[] = [];
    page.on("request", (posted) => {
      if (posted.method() === "POST" && posted.headers()["next-action"]) {
        writes.push(posted.url());
      }
    });

    const select = assigneeSelect(page);
    await waitForHydration(select);
    await select.focus();
    await select.press("ArrowDown");

    // The value moved locally, but nothing was written yet.
    await expect(select.locator("option:checked")).toHaveText("Ada Agent");
    await expect(assigneeStatus(page)).toHaveText("");

    await select.press("Enter");
    await expect(assigneeStatus(page)).toHaveText("Assigned to Ada Agent");
    expect(writes).toHaveLength(1);
  });

  test("a stale assignment shows the conflict, reloads, then succeeds", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await run.signIn(request, page.context(), admin);
    const fromPath = `/o/${orgSlug}/tickets?status=open`;
    const fromQuery = `?from=${encodeURIComponent(fromPath)}`;
    await page.goto(`/o/${orgSlug}/tickets/1${fromQuery}`);

    const select = assigneeSelect(page);
    await waitForHydration(select);
    await expect(select).toBeEnabled();

    // A teammate changes the ticket after this page was rendered.
    await run.pg.query(
      "update public.tickets set version = version + 1 where id = $1",
      [unassignedTicketId],
    );

    await select.selectOption({ label: "Ada Agent" });
    await expect(
      page.getByText("This ticket changed while you were working"),
    ).toBeVisible();
    await expect(
      page.getByText("Review the latest before changing the assignee."),
    ).toBeVisible();
    await expect(select).toBeDisabled();

    const review = page.getByRole("link", { name: "Review the latest" });
    await expect(review).toBeFocused();
    await expect(review).toHaveAttribute(
      "href",
      `/o/${orgSlug}/tickets/1${fromQuery}`,
    );

    // The link is a plain anchor: a full document reload clears the conflict.
    await review.click();
    await page.waitForLoadState("load");
    await expect(assigneeSelect(page)).toBeEnabled();
    await expect(
      page.getByText("This ticket changed while you were working"),
    ).toHaveCount(0);

    await waitForHydration(assigneeSelect(page));
    await assigneeSelect(page).selectOption({ label: "Ada Agent" });
    await expect(assigneeStatus(page)).toHaveText("Assigned to Ada Agent");
  });

  test("the sheet assigns from the phone panel and keeps its announcements", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await run.signIn(request, page.context(), admin);
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await waitForHydration(page.locator(RAIL_SELECT));

    await page.getByRole("button", { name: "Ticket details" }).click();
    const sheet = page.getByRole("dialog", { name: "Ticket details" });
    await expect(sheet).toBeVisible();

    const select = sheet.getByRole("combobox", { name: "Assignee" });
    await expect(select).toBeEnabled();
    await expectNoBlockingAxe(page);

    await select.selectOption({ label: "Ada Agent" });
    await expect(assigneeStatus(sheet)).toHaveText("Assigned to Ada Agent");
    await expect(select.locator("option:checked")).toHaveText("Ada Agent");
    await expect(page.locator(RAIL_SELECT)).toHaveValue(agent.id);
  });
});
