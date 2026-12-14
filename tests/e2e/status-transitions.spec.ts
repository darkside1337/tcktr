import type { Locator, Page } from "@playwright/test";
import { expectNoBlockingAxe } from "../support/axe";
import { expect, test, type E2eUser, type Run } from "../support/run";
import type {
  TicketPriority,
  TicketStatus,
} from "../../features/tickets/schemas";

const OPEN_SUBJECT = "Printer is offline";
const IN_PROGRESS_SUBJECT = "Cannot export my report";
const WAITING_SUBJECT = "Invoice question";
const RESOLVED_SUBJECT = "Refund request";
const CLOSED_SUBJECT = "Old request";

const PRIORITY_CLOSED_REASON =
  "Priority cannot be changed while the ticket is closed.";
const STATUS_CONFLICT_TITLE = "This ticket changed while you were working";
const STATUS_CONFLICT_BODY =
  "A teammate updated the ticket after you opened it. Review the latest before making changes.";
const STAFF_REPLY_CONFLICT_BODY =
  "A teammate updated the ticket after you opened it. Review the latest before you send your reply.";
const CUSTOMER_CONFLICT_TITLE = "This request changed while you were working";
const CUSTOMER_CONFLICT_BODY =
  "Staff updated your request after you opened it. Review the latest before you send your reply.";

function rail(page: Page): Locator {
  return page.locator("[data-ticket-rail]");
}

function railStatus(page: Page): Locator {
  return page.locator('[data-ticket-rail] select[name="status"]');
}

function railPriority(page: Page): Locator {
  return page.locator('[data-ticket-rail] select[name="priority"]');
}

function railStatusAnnouncement(page: Page): Locator {
  return page.locator(
    '[data-ticket-rail] [data-status-control] [role="status"][aria-live="polite"]',
  );
}

function railPriorityAnnouncement(page: Page): Locator {
  return page.locator(
    '[data-ticket-rail] [data-priority-control] [role="status"][aria-live="polite"]',
  );
}

function trackNextActionWrites(page: Page): string[] {
  const writes: string[] = [];
  page.on("request", (posted) => {
    if (posted.method() === "POST" && posted.headers()["next-action"]) {
      writes.push(posted.url());
    }
  });
  return writes;
}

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

// Any rail select is a page-hydrated proxy for the buttons in the same tree.
async function waitForPageHydration(page: Page) {
  await waitForHydration(railStatus(page));
}

test.describe("S-07 status transitions and conflict surface", () => {
  let run: Run;
  let owner: E2eUser;
  let admin: E2eUser;
  let agent: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let organizationId: string;
  let ticketIds: Record<number, string>;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("status-owner", "Omar Owner");
    admin = await run.createUser("status-admin", "Amir Admin");
    agent = await run.createUser("status-agent", "Ada Agent");
    customer = await run.createUser("status-customer", "Cara Customer");

    orgSlug = `e2e-${run.id}-status`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Status Transitions`,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: admin.id, role: "admin" },
        { userId: agent.id, role: "agent" },
        { userId: customer.id, role: "customer" },
      ],
    });

    const seeds: {
      number: number;
      subject: string;
      status: TicketStatus;
      priority: TicketPriority;
    }[] = [
      {
        number: 1,
        subject: OPEN_SUBJECT,
        status: "open",
        priority: "normal",
      },
      {
        number: 2,
        subject: IN_PROGRESS_SUBJECT,
        status: "in_progress",
        priority: "high",
      },
      {
        number: 3,
        subject: WAITING_SUBJECT,
        status: "waiting_for_customer",
        priority: "low",
      },
      {
        number: 4,
        subject: RESOLVED_SUBJECT,
        status: "resolved",
        priority: "urgent",
      },
      {
        number: 5,
        subject: CLOSED_SUBJECT,
        status: "closed",
        priority: "normal",
      },
    ];

    ticketIds = {};
    for (const seed of seeds) {
      const ticketId = await run.seedTicket({
        organizationId,
        number: seed.number,
        customerUserId: customer.id,
        subject: seed.subject,
        status: seed.status,
        priority: seed.priority,
      });
      ticketIds[seed.number] = ticketId;
      await run.seedMessage({
        ticketId,
        authorUserId: customer.id,
        visibility: "public",
        body: `Initial message for ${seed.subject}.`,
      });
    }
  });

  test("rail status changes persist across reload, announce and keep focus", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    const select = railStatus(page);
    await waitForHydration(select);
    await expect(select).toBeEnabled();
    await expect(select.locator("option")).toHaveText([
      "Open",
      "In progress",
      "Waiting for customer",
      "Resolved",
    ]);

    await select.focus();
    await select.selectOption({ label: "In progress" });
    await expect(railStatusAnnouncement(page)).toHaveText(
      "Status changed to In progress",
    );
    await expect(select).toHaveValue("in_progress");
    await expect(select).toBeFocused();
    await expect(
      page.locator("header").getByText("In progress", { exact: true }),
    ).toBeVisible();
    await expect(page.locator("[data-ticket-summary]")).toContainText(
      "In progress",
    );

    await select.selectOption({ label: "Waiting for customer" });
    await expect(railStatusAnnouncement(page)).toHaveText(
      "Status changed to Waiting for customer",
    );
    await expect(select).toHaveValue("waiting_for_customer");
    await expect(
      page.locator("header").getByText("Waiting for customer", { exact: true }),
    ).toBeVisible();
    await expect(page.locator("[data-ticket-summary]")).toContainText(
      "Waiting for customer",
    );
    await expect(railStatusAnnouncement(page)).toHaveText(
      "Status changed to Waiting for customer",
    );

    await page.reload();
    await waitForHydration(railStatus(page));
    await expect(railStatus(page)).toHaveValue("waiting_for_customer");
    await expect(
      page.locator("header").getByText("Waiting for customer", { exact: true }),
    ).toBeVisible();
    await expect(page.locator("[data-ticket-summary]")).toContainText(
      "Waiting for customer",
    );
    await expect(railStatusAnnouncement(page)).toHaveText("");
    await expectNoBlockingAxe(page);
  });

  test("rail closes resolved, reopens closed and disables priority only on closed", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/4`);

    await waitForHydration(railStatus(page));
    const resolvedStatus = railStatus(page);
    await expect(resolvedStatus.locator("option")).toHaveText([
      "Resolved",
      "Open",
      "Closed",
    ]);

    await resolvedStatus.selectOption({ label: "Closed" });
    await expect(railStatusAnnouncement(page)).toHaveText(
      "Status changed to Closed",
    );
    await expect(resolvedStatus).toHaveValue("closed");
    await expect(resolvedStatus.locator("option")).toHaveText([
      "Closed",
      "Open",
    ]);
    await expect(resolvedStatus).toBeEnabled();

    const priority = railPriority(page);
    await expect(priority).toBeDisabled();
    await expect(priority).toHaveAttribute(
      "aria-describedby",
      "rail-priority-reason",
    );
    await expect(rail(page).getByText(PRIORITY_CLOSED_REASON)).toBeVisible();
    await expect(
      page
        .locator("[data-staff-closed-notice-live]")
        .getByText("This ticket is closed"),
    ).toBeVisible();
    await expect(
      page
        .locator("[data-staff-closed-notice-live]")
        .getByText("Reopen the ticket to reply."),
    ).toBeVisible();
    await expect(page.locator("#reply-body-public")).toHaveCount(0);
    await expect(page.locator("[data-ticket-rail]")).not.toContainText(
      "Changing the status arrives in a later release.",
    );
    await expectNoBlockingAxe(page);

    await page.goto(`/o/${orgSlug}/tickets/5`);
    await waitForHydration(railStatus(page));
    await expect(railPriority(page)).toBeDisabled();
    await expect(rail(page).getByText(PRIORITY_CLOSED_REASON)).toBeVisible();

    await railStatus(page).selectOption({ label: "Open" });
    await expect(railStatusAnnouncement(page)).toHaveText(
      "Status changed to Open",
    );
    await expect(railStatus(page)).toHaveValue("open");
    await expect(railPriority(page)).toBeEnabled();
    await expect(rail(page)).not.toContainText(PRIORITY_CLOSED_REASON);
    await expect(page.locator("#reply-body-public")).toBeVisible();
    await expectNoBlockingAxe(page);
  });

  test("owner, admin and agent can change status and priority", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const steps = [
      {
        actor: owner,
        statusLabel: "In progress",
        statusValue: "in_progress",
        priorityLabel: "High",
        priorityValue: "high",
      },
      {
        actor: admin,
        statusLabel: "Waiting for customer",
        statusValue: "waiting_for_customer",
        priorityLabel: "Urgent",
        priorityValue: "urgent",
      },
      {
        actor: agent,
        statusLabel: "Resolved",
        statusValue: "resolved",
        priorityLabel: "Low",
        priorityValue: "low",
      },
    ];

    for (const step of steps) {
      await run.signIn(request, page.context(), step.actor);
      await page.goto(`/o/${orgSlug}/tickets/1`);
      const status = railStatus(page);
      const priority = railPriority(page);
      await waitForHydration(status);
      await waitForHydration(priority);

      await status.selectOption({ label: step.statusLabel });
      await expect(railStatusAnnouncement(page)).toHaveText(
        `Status changed to ${step.statusLabel}`,
      );
      await expect(status).toHaveValue(step.statusValue);
      await expect(
        page.locator("header").getByText(step.statusLabel, { exact: true }),
      ).toBeVisible();

      await priority.selectOption({ label: step.priorityLabel });
      await expect(railPriorityAnnouncement(page)).toHaveText(
        `Priority changed to ${step.priorityLabel}`,
      );
      await expect(priority).toHaveValue(step.priorityValue);
      await expect(page.locator("[data-ticket-summary]")).toContainText(
        step.priorityLabel,
      );
    }
    await expectNoBlockingAxe(page);
  });

  test("status keyboard navigation commits once on Enter, ignores blur-back and Escape", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    const select = railStatus(page);
    await waitForHydration(select);
    const writes = trackNextActionWrites(page);
    const announcement = railStatusAnnouncement(page);

    await select.focus();
    await select.press("ArrowDown");
    await expect(select).toHaveValue("in_progress");
    await expect(announcement).toHaveText("");
    await page.waitForTimeout(150);
    expect(writes).toHaveLength(0);

    const beforeEnter = writes.length;
    await select.press("Enter");
    await expect(announcement).toHaveText("Status changed to In progress");
    await expect.poll(() => writes.length).toBe(beforeEnter + 1);
    await page.waitForTimeout(150);
    expect(writes.length - beforeEnter).toBe(1);
    await expect(
      page.locator("header").getByText("In progress", { exact: true }),
    ).toBeVisible();

    await select.focus();
    await select.press("ArrowDown");
    await expect(select).toHaveValue("open");
    await select.press("ArrowUp");
    await expect(select).toHaveValue("in_progress");
    const beforeBlur = writes.length;
    await select.blur();
    await page.waitForTimeout(200);
    expect(writes.length).toBe(beforeBlur);

    await select.focus();
    await select.press("ArrowDown");
    await expect(select).toHaveValue("open");
    await select.press("Escape");
    await expect(select).toHaveValue("in_progress");
    const beforeEscape = writes.length;
    await select.blur();
    await page.waitForTimeout(200);
    expect(writes.length).toBe(beforeEscape);
  });

  test("the 834 sheet changes status by keyboard, stays accessible and converges with the rail", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    const writes = trackNextActionWrites(page);
    await waitForHydration(railStatus(page));
    await railStatus(page).selectOption({ label: "In progress" });
    await expect(railStatusAnnouncement(page)).toHaveText(
      "Status changed to In progress",
    );
    await expect(
      page.locator("header").getByText("In progress", { exact: true }),
    ).toBeVisible();

    await page.setViewportSize({ width: 834, height: 900 });
    await expect(page.locator("[data-ticket-summary]")).toBeVisible();
    await page.getByRole("button", { name: "Ticket details" }).click();
    const sheet = page.getByRole("dialog", { name: "Ticket details" });
    await expect(sheet).toBeVisible();
    await expectNoBlockingAxe(page);

    const sheetStatus = sheet.getByRole("combobox", { name: "Status" });
    await waitForHydration(sheetStatus);
    await expect(sheetStatus).toHaveValue("in_progress");

    await sheetStatus.focus();
    await sheetStatus.press("ArrowDown");
    await expect(sheetStatus).toHaveValue("open");
    await page.waitForTimeout(150);
    expect(writes).toHaveLength(1);

    await sheetStatus.press("Enter");
    const sheetAnnouncement = sheet.locator(
      '[data-status-control] [role="status"][aria-live="polite"]',
    );
    await expect(sheetAnnouncement).toHaveText("Status changed to Open");
    await expect.poll(() => writes.length).toBe(2);
    await expect(sheetStatus).toHaveValue("open");
    await expectNoBlockingAxe(page);

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(railStatus(page)).toHaveValue("open");
    await expect(
      page.locator("header").getByText("Open", { exact: true }),
    ).toBeVisible();
  });

  test("phone Close ticket is resolved-only and close/reopen announce and move focus", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 390, height: 844 });

    for (const number of [1, 2, 3, 5]) {
      await page.goto(`/o/${orgSlug}/tickets/${number}`);
      await expect(
        page
          .locator("[data-status-action-live]")
          .getByRole("button", { name: "Close ticket" }),
      ).toHaveCount(0);
    }

    await page.goto(`/o/${orgSlug}/tickets/4`);
    await waitForPageHydration(page);
    const action = page.locator("[data-status-action-live]");
    const close = action.getByRole("button", { name: "Close ticket" });
    await expect(close).toBeVisible();
    await expect(close).toBeEnabled();
    await expect(
      page.getByText("Changing the status arrives in a later release."),
    ).toHaveCount(0);

    const draft = "Draft that should be discarded on close.";
    await page.locator("#reply-body-public").fill(draft);
    await close.click();

    const closedNotice = page.locator("[data-staff-closed-notice-live]");
    await expect(closedNotice.getByText("This ticket is closed")).toBeVisible();
    await expect(
      closedNotice.getByText("Reopen the ticket to reply."),
    ).toBeVisible();
    await expect(page.locator("#reply-body-public")).toHaveCount(0);
    await expect(page.locator("#staff-closed-title")).toBeFocused();
    await expect(
      action.locator('[role="status"][aria-live="polite"]'),
    ).toHaveText("Status changed to Closed");
    await expectNoBlockingAxe(page);

    const reopen = closedNotice.getByRole("button", { name: "Reopen ticket" });
    await expect(reopen).toBeVisible();
    await reopen.click();

    const composer = page.locator("#reply-body-public");
    await expect(composer).toBeVisible();
    await expect(composer).toBeFocused();
    await expect(composer).toHaveValue("");
    await expect(
      closedNotice.locator(':scope > p[role="status"][aria-live="polite"]'),
    ).toHaveText("Status changed to Open");
    await expect(page.locator("[data-staff-closed-notice]")).toHaveCount(0);
    await expectNoBlockingAxe(page);
  });

  test("a stale rail status conflict holds the control and reloads with from preserved", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 1440, height: 900 });
    const fromPath = `/o/${orgSlug}/tickets?status=open`;
    const fromQuery = `?from=${encodeURIComponent(fromPath)}`;
    await page.goto(`/o/${orgSlug}/tickets/1${fromQuery}`);

    const select = railStatus(page);
    await waitForHydration(select);
    await run.pg.query(
      "update public.tickets set version = version + 1 where id = $1",
      [ticketIds[1]],
    );

    await select.selectOption({ label: "In progress" });
    const alert = rail(page).locator('[data-status-control] [role="alert"]');
    await expect(alert).toContainText(STATUS_CONFLICT_TITLE);
    await expect(alert).toContainText(STATUS_CONFLICT_BODY);
    await expect(select).toBeDisabled();
    await expect(select).toHaveValue("in_progress");

    const review = rail(page).getByRole("link", { name: "Review the latest" });
    await expect(review).toBeFocused();
    await expect(review).toHaveAttribute(
      "href",
      `/o/${orgSlug}/tickets/1${fromQuery}`,
    );

    await review.click();
    await page.waitForLoadState("load");
    await expect(
      rail(page).locator('[data-status-control] [role="alert"]'),
    ).toHaveCount(0);
    await waitForHydration(railStatus(page));

    await railStatus(page).selectOption({ label: "In progress" });
    await expect(railStatusAnnouncement(page)).toHaveText(
      "Status changed to In progress",
    );
    await expect(railStatus(page)).toHaveValue("in_progress");
  });

  test("a stale phone-close conflict holds Close ticket, focuses the link and retries after reload", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 390, height: 844 });
    const fromPath = `/o/${orgSlug}/tickets?status=resolved`;
    const fromQuery = `?from=${encodeURIComponent(fromPath)}`;
    await page.goto(`/o/${orgSlug}/tickets/4${fromQuery}`);
    await waitForPageHydration(page);

    await run.pg.query(
      "update public.tickets set version = version + 1 where id = $1",
      [ticketIds[4]],
    );

    const action = page.locator("[data-status-action-live]");
    const close = action.getByRole("button", { name: "Close ticket" });
    await close.click();

    await expect(action.getByText(STATUS_CONFLICT_TITLE)).toBeVisible();
    await expect(action.getByText(STATUS_CONFLICT_BODY)).toBeVisible();
    await expect(close).toBeDisabled();
    const review = action.getByRole("link", { name: "Review the latest" });
    await expect(review).toBeFocused();
    await expect(review).toHaveAttribute(
      "href",
      `/o/${orgSlug}/tickets/4${fromQuery}`,
    );

    await review.click();
    await page.waitForLoadState("load");
    await waitForPageHydration(page);
    const retry = page
      .locator("[data-status-action-live]")
      .getByRole("button", { name: "Close ticket" });
    await expect(retry).toBeEnabled();
    await retry.click();

    await expect(
      page
        .locator("[data-staff-closed-notice-live]")
        .getByText("This ticket is closed"),
    ).toBeVisible();
    await expect(page.locator("#staff-closed-title")).toBeFocused();
  });

  test("a suspended actor generic failure resets the control, then succeeds after reactivation", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    const select = railStatus(page);
    await waitForHydration(select);
    await run.pg.query(
      "update public.memberships set status = 'suspended' where organization_id = $1 and user_id = $2",
      [organizationId, agent.id],
    );

    await select.selectOption({ label: "In progress" });
    const alert = rail(page).locator('[data-status-control] [role="alert"]');
    await expect(alert).toContainText("The status could not be changed");
    await expect(alert).toContainText("Nothing was changed. Try again.");
    await expect(select).toBeEnabled();
    await expect(select).toHaveValue("open");

    await run.pg.query(
      "update public.memberships set status = 'active' where organization_id = $1 and user_id = $2",
      [organizationId, agent.id],
    );
    await select.selectOption({ label: "In progress" });
    await expect(railStatusAnnouncement(page)).toHaveText(
      "Status changed to In progress",
    );
    await expect(railStatus(page)).toHaveValue("in_progress");
  });

  test("session expiry on status shows Sign in with the preserved ticket next URL", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 1440, height: 900 });
    const fromPath = `/o/${orgSlug}/tickets?status=open`;
    const fromQuery = `?from=${encodeURIComponent(fromPath)}`;
    await page.goto(`/o/${orgSlug}/tickets/1${fromQuery}`);
    await waitForHydration(railStatus(page));

    await page.context().clearCookies();
    await railStatus(page).selectOption({ label: "In progress" });

    const alert = rail(page).locator('[data-status-control] [role="alert"]');
    await expect(alert).toContainText(
      "Your session has expired. Sign in again and try again.",
    );
    const signIn = rail(page).getByRole("link", { name: "Sign in" });
    await expect(signIn).toHaveAttribute(
      "href",
      `/login?reason=session-expired&next=${encodeURIComponent(
        `/o/${orgSlug}/tickets/1${fromQuery}`,
      )}`,
    );
    await expect(railStatus(page)).toBeEnabled();
    await expect(railStatus(page)).toHaveValue("open");
  });

  test("a stale staff reply holds Send and Enter, keeps the draft and reloads with from preserved", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    const fromPath = `/o/${orgSlug}/tickets?status=open`;
    const fromQuery = `?from=${encodeURIComponent(fromPath)}`;
    await page.goto(`/o/${orgSlug}/tickets/1${fromQuery}`);

    const composer = page.locator("[data-reply-composer-live]");
    const textarea = composer.locator("#reply-body-public");
    await waitForHydration(textarea);
    await waitForPageHydration(page);
    const writes = trackNextActionWrites(page);
    await run.pg.query(
      "update public.tickets set version = version + 1 where id = $1",
      [ticketIds[1]],
    );

    const draft = "Staff draft that must stay byte-identical.";
    await textarea.fill(draft);
    await composer.getByRole("button", { name: "Send reply" }).click();

    const notice = composer.locator('[role="alert"]');
    await expect(notice).toContainText(STATUS_CONFLICT_TITLE);
    await expect(notice).toContainText(STAFF_REPLY_CONFLICT_BODY);
    const review = composer.getByRole("link", { name: "Review the latest" });
    await expect(review).toBeFocused();
    await expect(review).toHaveAttribute(
      "href",
      `/o/${orgSlug}/tickets/1${fromQuery}`,
    );

    const send = composer.getByRole("button", { name: "Send reply" });
    await expect(send).toBeDisabled();
    await expect(send).toHaveText("Send reply");
    await expect(
      composer.getByRole("button", { name: "Cancel" }),
    ).toBeDisabled();
    await expect(textarea).toBeEnabled();
    await expect(
      composer.getByRole("tab", { name: "Internal note" }),
    ).toBeEnabled();
    await expect(textarea).toHaveValue(draft);

    const entriesBefore = await page.locator("[data-message-entry]").count();
    const writesBefore = writes.length;
    await textarea.press("Enter");
    await page.waitForTimeout(200);
    await expect(textarea).toHaveValue(draft);
    expect(writes.length).toBe(writesBefore);
    await expect(page.locator("[data-message-entry]")).toHaveCount(
      entriesBefore,
    );

    await review.click();
    await page.waitForLoadState("load");
    await expect(composer.locator('[role="alert"]')).toHaveCount(0);
    await waitForHydration(page.locator("#reply-body-public"));

    await page.locator("#reply-body-public").fill("Staff retry after reload.");
    await composer.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page.locator("[data-message-entry]", {
        hasText: "Staff retry after reload.",
      }),
    ).toHaveCount(1);
  });

  test("a stale customer reply keeps the draft, holds Enter and links the canonical request path", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    const composer = page.locator("[data-request-composer-live]");
    const textarea = composer.locator("#reply-body");
    await waitForHydration(textarea);
    await expect(page.getByRole("combobox", { name: "Status" })).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: "Priority" })).toHaveCount(
      0,
    );
    await expect(page.getByRole("button", { name: /reopen/i })).toHaveCount(0);

    const writes = trackNextActionWrites(page);
    await run.pg.query(
      "update public.tickets set version = version + 1 where id = $1",
      [ticketIds[1]],
    );

    const draft = "Customer draft.\nSecond line stays intact.";
    await textarea.fill(draft);
    await composer.getByRole("button", { name: "Send reply" }).click();

    const notice = composer.locator('[role="alert"]');
    await expect(notice).toContainText(CUSTOMER_CONFLICT_TITLE);
    await expect(notice).toContainText(CUSTOMER_CONFLICT_BODY);
    const review = composer.getByRole("link", { name: "Review the latest" });
    await expect(review).toBeFocused();
    await expect(review).toHaveAttribute("href", `/o/${orgSlug}/tickets/1`);

    const send = composer.getByRole("button", { name: "Send reply" });
    await expect(send).toBeDisabled();
    await expect(send).toHaveText("Send reply");
    await expect(textarea).toBeEnabled();
    await expect(textarea).toHaveValue(draft);

    const entriesBefore = await page.locator("[data-message-entry]").count();
    const writesBefore = writes.length;
    await textarea.press("Enter");
    await page.waitForTimeout(200);
    await expect(textarea).toHaveValue(draft);
    expect(writes.length).toBe(writesBefore);
    await expect(page.locator("[data-message-entry]")).toHaveCount(
      entriesBefore,
    );
    await expectNoBlockingAxe(page);

    await review.click();
    await page.waitForLoadState("load");
    await expect(composer.locator('[role="alert"]')).toHaveCount(0);
    await waitForHydration(page.locator("#reply-body"));

    await page.locator("#reply-body").fill("Customer retry after reload.");
    await composer.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page.locator("[data-message-entry]", {
        hasText: "Customer retry after reload.",
      }),
    ).toHaveCount(1);
  });

  test("a closed customer request keeps the notice, has no composer and no reopen action", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets/5`);

    const notice = page.locator("[data-request-closed-notice]");
    await expect(notice.getByText("This request is closed")).toBeVisible();
    await expect(notice.getByText("Staff can reopen it.")).toBeVisible();
    await expect(page.locator("#reply-body")).toHaveCount(0);
    await expect(page.locator("[data-request-composer-live]")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /reopen/i })).toHaveCount(0);
    await expect(page.locator("[data-status-control]")).toHaveCount(0);
    await expect(page.locator("[data-priority-control]")).toHaveCount(0);
    await expectNoBlockingAxe(page);
  });

  test("the 390 sheet changes priority through its own form", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await waitForPageHydration(page);

    await page.getByRole("button", { name: "Ticket details" }).click();
    const sheet = page.getByRole("dialog", { name: "Ticket details" });
    await expect(sheet).toBeVisible();
    const priority = sheet.getByRole("combobox", { name: "Priority" });
    await waitForHydration(priority);
    await priority.selectOption({ label: "High" });

    await expect(
      sheet.locator(
        '[data-priority-control] [role="status"][aria-live="polite"]',
      ),
    ).toHaveText("Priority changed to High");
    await expect(priority).toHaveValue("high");
    await expectNoBlockingAxe(page);
  });

  test("P-10 and P-11 pass axe at desktop and phone widths", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await waitForPageHydration(page);
    await expectNoBlockingAxe(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets/4`);
    await waitForPageHydration(page);
    await expectNoBlockingAxe(page);
    await page.getByRole("button", { name: "Ticket details" }).click();
    const sheet = page.getByRole("dialog", { name: "Ticket details" });
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveCSS("opacity", "1");
    await expectNoBlockingAxe(page);
    await page.keyboard.press("Escape");

    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await waitForHydration(page.locator("#reply-body"));
    await expectNoBlockingAxe(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets/4`);
    await expectNoBlockingAxe(page);
    await page.goto(`/o/${orgSlug}/tickets/5`);
    await expectNoBlockingAxe(page);
  });
});
