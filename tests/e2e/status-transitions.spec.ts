import type { Locator, Page } from "@playwright/test";
import { expectNoBlockingAxe } from "../support/axe";
import { box } from "../support/geometry";
import { waitForHydration } from "../support/hydration";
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

// The rail rests read-only behind a quiet Change per section; Change expands
// that section's radiogroup editor in place. Choosing a tile submits at once.
async function openRailEditor(
  page: Page,
  section: "status" | "priority" | "assignee",
) {
  await waitForPageHydration(page);
  const label =
    section === "status"
      ? "Status"
      : section === "priority"
        ? "Priority"
        : "Assignee";
  await rail(page)
    .getByRole("button", { name: `Change ${label}` })
    .click();
  await expect(page.locator(`[data-rail-editor="${section}"]`)).toBeVisible();
}

async function collapseRailEditor(page: Page, section: string) {
  await page
    .locator(`[data-rail-editor="${section}"]`)
    .getByRole("button", { name: "Cancel" })
    .click();
  await expect(page.locator(`[data-rail-editor="${section}"]`)).toBeHidden();
}

// One radiogroup tile: the visible 44px label wrapping the sr-only radio.
// Clicks land on the label; checked/disabled assertions read the radio.
function tile(scope: Page | Locator, group: string, label: string): Locator {
  return scope.locator(
    `[data-detail-radiogroup="${group}"] label[data-detail-choice]`,
    { hasText: label },
  );
}

function tileRadio(
  scope: Page | Locator,
  group: string,
  label: string,
): Locator {
  return scope
    .locator(`[data-detail-radiogroup="${group}"]`)
    .getByRole("radio", { name: label });
}

async function chooseTile(scope: Page | Locator, group: string, label: string) {
  await tile(scope, group, label).click();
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

// Blur, Escape and a held Enter must not commit, so there is no action
// response to await when the behaviour is correct. Wait instead for any
// in-flight request to complete (network idle): a stray server-action POST
// would keep the network busy and be recorded in `writes` before the
// caller's exact count assertion runs.
async function awaitWritesSettled(page: Page) {
  await page.waitForLoadState("networkidle");
}

// A handler-bearing element inside main is the page-hydrated proxy for the
// rail controls in the same tree: hydration attaches React props to the
// client subtree, and acting before that replays the event against
// mount-time defaults. The composer textarea is a proxy on open tickets;
// the main-scan poll also covers closed tickets, whose rail editors are
// unmounted and which have no composer.
async function waitForPageHydration(page: Page) {
  await expect
    .poll(
      () =>
        page.locator("main").evaluate((root) => {
          const hasHandler = (element: Element) =>
            Object.entries(element).some(([key, value]) => {
              if (
                !key.startsWith("__reactProps$") ||
                value === null ||
                typeof value !== "object"
              ) {
                return false;
              }
              const props = value as Record<string, unknown>;
              return (
                typeof props.onClick === "function" ||
                typeof props.onChange === "function" ||
                typeof props.onSubmit === "function"
              );
            });
          return (
            hasHandler(root) ||
            Array.from(root.querySelectorAll("*")).some(hasHandler)
          );
        }),
      { timeout: 15_000 },
    )
    .toBe(true);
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

    await openRailEditor(page, "status");
    const editor = page.locator('[data-rail-editor="status"]');
    // All five statuses render as tiles in table order; from open only the
    // current and the SPEC-legal staff transitions are enabled.
    await expect(editor.locator("[data-detail-choice-label]")).toHaveText([
      "Open",
      "In progress",
      "Waiting for customer",
      "Resolved",
      "Closed",
    ]);
    await expect(tileRadio(editor, "status", "Open")).toBeChecked();
    await expect(tileRadio(editor, "status", "Open")).toBeFocused();
    await expect(tileRadio(editor, "status", "Closed")).toBeDisabled();
    await expect(tileRadio(editor, "status", "Resolved")).toBeEnabled();

    await chooseTile(editor, "status", "In progress");
    await expect(railStatusAnnouncement(page)).toHaveText(
      "Status changed to In progress",
    );
    await expect(tileRadio(editor, "status", "In progress")).toBeChecked();
    await expect(
      page.locator("header").getByText("In progress", { exact: true }),
    ).toBeVisible();
    await expect(page.locator("[data-ticket-summary]")).toContainText(
      "In progress",
    );

    await chooseTile(editor, "status", "Waiting for customer");
    await expect(railStatusAnnouncement(page)).toHaveText(
      "Status changed to Waiting for customer",
    );
    await expect(
      tileRadio(editor, "status", "Waiting for customer"),
    ).toBeChecked();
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
    await expect(rail(page).getByText("Waiting for customer")).toBeVisible();
    await expect(
      page.locator("header").getByText("Waiting for customer", { exact: true }),
    ).toBeVisible();
    await expect(page.locator("[data-ticket-summary]")).toContainText(
      "Waiting for customer",
    );
    await openRailEditor(page, "status");
    await expect(
      tileRadio(editor, "status", "Waiting for customer"),
    ).toBeChecked();
    await expect(railStatusAnnouncement(page)).toHaveText("");
    await expectNoBlockingAxe(page);
  });

  test("rail closes resolved, reopens closed and disables priority only on closed", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Open, in-progress and waiting tickets show no Close ticket in the
    // rail (the always-mounted action renders its form only when resolved).
    for (const number of [1, 2, 3]) {
      await page.goto(`/o/${orgSlug}/tickets/${number}`);
      await waitForPageHydration(page);
      await expect(
        rail(page)
          .locator("[data-rail-close-ticket]")
          .getByRole("button", { name: "Close ticket" }),
      ).toHaveCount(0);
    }

    await page.goto(`/o/${orgSlug}/tickets/4`);

    await waitForPageHydration(page);
    // Resolved rests read-only with the quiet rail Close ticket beneath the
    // status value (the only legal close is resolved -> closed).
    await expect(
      rail(page).getByText("Resolved", { exact: true }),
    ).toBeVisible();
    const railClose = page
      .locator("[data-rail-close-ticket]")
      .getByRole("button", { name: "Close ticket" });
    await expect(railClose).toBeVisible();
    await expect(railClose).toBeEnabled();

    await railClose.click();
    await expect(
      page
        .locator("[data-staff-closed-notice-live]")
        .getByText("This ticket is closed"),
    ).toBeVisible();
    await expect(
      page
        .locator("[data-staff-closed-notice-live]")
        .getByText(
          /Customers and staff cannot reply until the ticket is reopened\./,
        ),
    ).toBeVisible();
    await expect(page.locator("#reply-body-public")).toHaveCount(0);
    // The rail action stays mounted across the flip, so it announces the
    // close and moves focus to the closed notice, mirroring the phone leg.
    await expect(page.locator("#staff-closed-title")).toBeFocused();
    await expect(
      page
        .locator("[data-rail-close-ticket]")
        .locator('[role="status"][aria-live="polite"]'),
    ).toHaveText("Status changed to Closed");
    await expect(railClose).toHaveCount(0);
    await expect(page.locator("[data-ticket-rail]")).not.toContainText(
      "Changing the status arrives in a later release.",
    );
    await expectNoBlockingAxe(page);

    // On a fresh closed load the rail and the head are fully read-only: no
    // Change or Close affordance survives anywhere.
    await page.goto(`/o/${orgSlug}/tickets/5`);
    await waitForPageHydration(page);
    for (const section of ["Assignee", "Priority", "Status"]) {
      await expect(
        rail(page).getByRole("button", { name: `Change ${section}` }),
      ).toHaveCount(0);
    }
    await expect(
      page.getByRole("button", { name: "Change status" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Close ticket" }),
    ).toHaveCount(0);

    // The sheet on the closed ticket holds every priority tile disabled
    // with its reason, and offers only the legal Open status tile.
    await page.setViewportSize({ width: 834, height: 900 });
    await page.getByRole("button", { name: "Ticket details" }).click();
    const sheet = page.getByRole("dialog", { name: "Ticket details" });
    await expect(sheet).toBeVisible();
    for (const label of ["Low", "Normal", "High", "Urgent"]) {
      await expect(tileRadio(sheet, "priority", label)).toBeDisabled();
    }
    await expect(sheet.getByText(PRIORITY_CLOSED_REASON)).toBeVisible();
    await expect(tileRadio(sheet, "status", "Closed")).toBeChecked();
    await expect(tileRadio(sheet, "status", "Open")).toBeEnabled();
    await expect(tileRadio(sheet, "status", "In progress")).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await page.setViewportSize({ width: 1440, height: 900 });

    // Reopening happens through the closed notice; the composer and the
    // rail Change actions return with it.
    const closedNotice = page.locator("[data-staff-closed-notice-live]");
    await closedNotice.getByRole("button", { name: "Reopen ticket" }).click();
    await expect(page.locator("#reply-body-public")).toBeVisible();
    await expect(
      rail(page).getByRole("button", { name: "Change Status" }),
    ).toBeVisible();
    await expect(
      rail(page).getByRole("button", { name: "Change Priority" }),
    ).toBeVisible();
    await expect(rail(page)).not.toContainText(PRIORITY_CLOSED_REASON);
    await expectNoBlockingAxe(page);
  });

  test("closing via the rail collapses any open editor and rests read-only", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/4`);
    await waitForPageHydration(page);

    // The assignee editor is open when the rail Close ticket (in the Status
    // section) closes the ticket: the editor collapses with the flip, the
    // closed rail holds no live tiles and no Change affordance, and focus
    // lands on the closed notice.
    await openRailEditor(page, "assignee");
    await rail(page)
      .locator("[data-rail-close-ticket]")
      .getByRole("button", { name: "Close ticket" })
      .click();
    await expect(
      page
        .locator("[data-staff-closed-notice-live]")
        .getByText("This ticket is closed"),
    ).toBeVisible();
    await expect(page.locator("[data-rail-editor]")).toHaveCount(0);
    await expect(
      page.locator("[data-ticket-rail] [data-detail-radiogroup]"),
    ).toHaveCount(0);
    await expect(page.locator("#staff-closed-title")).toBeFocused();
    await expect(
      rail(page)
        .locator("[data-rail-close-ticket]")
        .locator('[role="status"][aria-live="polite"]'),
    ).toHaveText("Status changed to Closed");
    for (const section of ["Assignee", "Priority", "Status"]) {
      await expect(
        rail(page).getByRole("button", { name: `Change ${section}` }),
      ).toHaveCount(0);
    }
    await expectNoBlockingAxe(page);

    // Reopen, resolve again, then close through the Status tile itself while
    // its editor is open: same collapsed, read-only rail and notice focus.
    await page
      .locator("[data-staff-closed-notice-live]")
      .getByRole("button", { name: "Reopen ticket" })
      .click();
    await expect(page.locator("#reply-body-public")).toBeVisible();
    await openRailEditor(page, "status");
    await chooseTile(
      page.locator('[data-rail-editor="status"]'),
      "status",
      "Resolved",
    );
    await expect(railStatusAnnouncement(page)).toHaveText(
      "Status changed to Resolved",
    );

    await chooseTile(
      page.locator('[data-rail-editor="status"]'),
      "status",
      "Closed",
    );
    await expect(
      page
        .locator("[data-staff-closed-notice-live]")
        .getByText("This ticket is closed"),
    ).toBeVisible();
    await expect(page.locator("[data-rail-editor]")).toHaveCount(0);
    await expect(
      page.locator("[data-ticket-rail] [data-detail-radiogroup]"),
    ).toHaveCount(0);
    await expect(page.locator("#staff-closed-title")).toBeFocused();
    await expect(rail(page).getByText("Closed", { exact: true })).toBeVisible();
    for (const section of ["Assignee", "Priority", "Status"]) {
      await expect(
        rail(page).getByRole("button", { name: `Change ${section}` }),
      ).toHaveCount(0);
    }
    await expect(
      rail(page)
        .locator("[data-rail-close-ticket]")
        .getByRole("button", { name: "Close ticket" }),
    ).toHaveCount(0);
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

      await openRailEditor(page, "status");
      const statusEditor = page.locator('[data-rail-editor="status"]');
      await chooseTile(statusEditor, "status", step.statusLabel);
      await expect(railStatusAnnouncement(page)).toHaveText(
        `Status changed to ${step.statusLabel}`,
      );
      await expect(
        tileRadio(statusEditor, "status", step.statusLabel),
      ).toBeChecked();
      await expect(
        page.locator("header").getByText(step.statusLabel, { exact: true }),
      ).toBeVisible();
      await collapseRailEditor(page, "status");

      await openRailEditor(page, "priority");
      const priorityEditor = page.locator('[data-rail-editor="priority"]');
      await chooseTile(priorityEditor, "priority", step.priorityLabel);
      await expect(railPriorityAnnouncement(page)).toHaveText(
        `Priority changed to ${step.priorityLabel}`,
      );
      await expect(
        tileRadio(priorityEditor, "priority", step.priorityLabel),
      ).toBeChecked();
      await expect(page.locator("[data-ticket-summary]")).toContainText(
        step.priorityLabel,
      );
      await collapseRailEditor(page, "priority");

      // The rail's read-only priority fact carries the glyph: urgent is the
      // filled circle in the error colour, never the old outlined triangle.
      if (step.priorityValue === "urgent") {
        await expect(
          rail(page).locator('[data-priority-glyph="urgent-filled-circle"]'),
        ).toBeVisible();
      }
    }
    await expectNoBlockingAxe(page);
  });

  test("status keyboard navigation commits on arrow selection, ignores blur and Escape collapses", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    const writes = trackNextActionWrites(page);
    const announcement = railStatusAnnouncement(page);

    // Expanding the editor focuses the checked tile. Radio semantics: an
    // arrow-key selection checks the tile and commits immediately — there
    // is no unsubmitted navigation state and no Enter/blur commit.
    await openRailEditor(page, "status");
    const editor = page.locator('[data-rail-editor="status"]');
    const openTile = tileRadio(editor, "status", "Open");
    await expect(openTile).toBeFocused();

    await openTile.press("ArrowDown");
    await expect(announcement).toHaveText("Status changed to In progress");
    await expect.poll(() => writes.length).toBe(1);
    await expect(tileRadio(editor, "status", "In progress")).toBeChecked();
    await expect(
      page.locator("header").getByText("In progress", { exact: true }),
    ).toBeVisible();

    const inProgressTile = tileRadio(editor, "status", "In progress");
    await inProgressTile.press("ArrowUp");
    await expect(announcement).toHaveText("Status changed to Open");
    await expect.poll(() => writes.length).toBe(2);
    await expect(openTile).toBeChecked();

    const beforeBlur = writes.length;
    await openTile.blur();
    await awaitWritesSettled(page);
    expect(writes.length).toBe(beforeBlur);

    // Escape resets the checked tile to the accepted value without a write
    // and collapses the rail editor, returning focus to its Change button.
    await openTile.focus();
    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();
    await expect(
      rail(page).getByRole("button", { name: "Change Status" }),
    ).toBeFocused();
    const beforeEscape = writes.length;
    await awaitWritesSettled(page);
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
    await openRailEditor(page, "status");
    await chooseTile(
      page.locator('[data-rail-editor="status"]'),
      "status",
      "In progress",
    );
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

    // The sheet converged with the rail: In progress is its checked tile,
    // and the five tiles render in table order with Closed disabled (an
    // illegal jump from in_progress).
    const sheetStatusLabels = await sheet
      .locator('[data-detail-radiogroup="status"] [data-detail-choice-label]')
      .allTextContents();
    expect(sheetStatusLabels).toEqual([
      "Open",
      "In progress",
      "Waiting for customer",
      "Resolved",
      "Closed",
    ]);
    const inProgressTile = tileRadio(sheet, "status", "In progress");
    await expect(inProgressTile).toBeChecked();
    await expect(tileRadio(sheet, "status", "Closed")).toBeDisabled();
    await waitForHydration(inProgressTile);

    // Arrow selection in the sheet commits at once (the next tile in DOM
    // order), with exactly one further write.
    await inProgressTile.focus();
    await inProgressTile.press("ArrowDown");
    const sheetAnnouncement = sheet.locator(
      '[data-status-control] [role="status"][aria-live="polite"]',
    );
    await expect(sheetAnnouncement).toHaveText(
      "Status changed to Waiting for customer",
    );
    await expect.poll(() => writes.length).toBe(2);
    await expect(
      tileRadio(sheet, "status", "Waiting for customer"),
    ).toBeChecked();
    await expectNoBlockingAxe(page);

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(rail(page).getByText("Waiting for customer")).toBeVisible();
    await expect(
      page.locator("header").getByText("Waiting for customer", { exact: true }),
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
    // The phone body drops the "until the ticket is reopened" clause.
    await expect(
      closedNotice.getByText(
        /Customers and staff cannot reply\. Reopening returns it to the queue with its history intact\./,
      ),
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

    await openRailEditor(page, "status");
    const editor = page.locator('[data-rail-editor="status"]');
    await run.pg.query(
      "update public.tickets set version = version + 1 where id = $1",
      [ticketIds[1]],
    );

    await chooseTile(editor, "status", "In progress");
    const alert = rail(page).locator('[data-status-control] [role="alert"]');
    await expect(alert).toContainText(STATUS_CONFLICT_TITLE);
    await expect(alert).toContainText(STATUS_CONFLICT_BODY);
    // The conflict holds the whole group: the attempted tile stays checked
    // and every status radio is disabled until the reload.
    await expect(tileRadio(editor, "status", "In progress")).toBeChecked();
    await expect(tileRadio(editor, "status", "In progress")).toBeDisabled();
    await expect(tileRadio(editor, "status", "Open")).toBeDisabled();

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

    await openRailEditor(page, "status");
    await chooseTile(editor, "status", "In progress");
    await expect(railStatusAnnouncement(page)).toHaveText(
      "Status changed to In progress",
    );
    await expect(tileRadio(editor, "status", "In progress")).toBeChecked();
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

    await openRailEditor(page, "status");
    const editor = page.locator('[data-rail-editor="status"]');
    await run.pg.query(
      "update public.memberships set status = 'suspended' where organization_id = $1 and user_id = $2",
      [organizationId, agent.id],
    );

    await chooseTile(editor, "status", "In progress");
    const alert = rail(page).locator('[data-status-control] [role="alert"]');
    await expect(alert).toContainText("The status could not be changed");
    await expect(alert).toContainText("Nothing was changed. Try again.");
    // The generic failure resets the checked tile to the accepted value and
    // leaves the group usable for a retry.
    await expect(tileRadio(editor, "status", "Open")).toBeChecked();
    await expect(tileRadio(editor, "status", "In progress")).toBeEnabled();

    await run.pg.query(
      "update public.memberships set status = 'active' where organization_id = $1 and user_id = $2",
      [organizationId, agent.id],
    );
    await chooseTile(editor, "status", "In progress");
    await expect(railStatusAnnouncement(page)).toHaveText(
      "Status changed to In progress",
    );
    await expect(tileRadio(editor, "status", "In progress")).toBeChecked();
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
    await openRailEditor(page, "status");
    const editor = page.locator('[data-rail-editor="status"]');

    await page.context().clearCookies();
    await chooseTile(editor, "status", "In progress");

    const alert = rail(page).locator('[data-status-control] [role="alert"]');
    // The mutation notice keeps the server session sentence; only the
    // composer surface carries the framed "Your session ended" copy.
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
    await expect(tileRadio(editor, "status", "Open")).toBeChecked();
    await expect(tileRadio(editor, "status", "In progress")).toBeEnabled();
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
    // The warning panel leads the composer: its solid primary is the only
    // bg-primary control in the composer, above the tablist, and there is
    // no staff Cancel any more.
    await expect(review).toHaveClass(/bg-primary/);
    await expect(composer.locator(".bg-primary")).toHaveCount(1);
    await expect(composer.getByRole("button", { name: "Cancel" })).toHaveCount(
      0,
    );
    const panelBox = await box(notice);
    const tabBox = await box(composer.getByRole("tab", { name: "Reply" }));
    expect(panelBox.y).toBeLessThan(tabBox.y);

    const send = composer.getByRole("button", { name: "Send reply" });
    await expect(send).toBeDisabled();
    await expect(send).toHaveText("Send reply");
    await expect(send).not.toHaveClass(/bg-primary/);
    await expect(send).toHaveClass(/bg-transparent/);
    await expect(textarea).toBeEnabled();
    await expect(
      composer.getByRole("tab", { name: "Internal note" }),
    ).toBeEnabled();
    await expect(textarea).toHaveValue(draft);

    const entriesBefore = await page.locator("[data-message-entry]").count();
    const writesBefore = writes.length;
    await textarea.press("Enter");
    await awaitWritesSettled(page);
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
    // The customer surface carries no detail radiogroups at all.
    await expect(page.locator("[data-detail-radiogroup]")).toHaveCount(0);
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

    // The panel's solid primary is the composer's only bg-primary control;
    // Send stays held (muted transparent outline), never a second primary.
    await expect(review).toHaveClass(/bg-primary/);
    await expect(composer.locator(".bg-primary")).toHaveCount(1);

    const send = composer.getByRole("button", { name: "Send reply" });
    await expect(send).toBeDisabled();
    await expect(send).toHaveText("Send reply");
    await expect(send).not.toHaveClass(/bg-primary/);
    await expect(send).toHaveClass(/bg-transparent/);
    await expect(textarea).toBeEnabled();
    await expect(textarea).toHaveValue(draft);

    const entriesBefore = await page.locator("[data-message-entry]").count();
    const writesBefore = writes.length;
    await textarea.press("Enter");
    await awaitWritesSettled(page);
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
    await expect(
      notice.getByText(
        `This request is closed. A member of the E2E ${run.id} Status Transitions team can reopen it for you if you need more help.`,
      ),
    ).toBeVisible();
    await expect(
      notice.getByRole("link", { name: "Start a new request" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets/new`);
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
    const highTile = tileRadio(sheet, "priority", "High");
    await waitForHydration(highTile);
    await chooseTile(sheet, "priority", "High");

    await expect(
      sheet.locator(
        '[data-priority-control] [role="status"][aria-live="polite"]',
      ),
    ).toHaveText("Priority changed to High");
    await expect(highTile).toBeChecked();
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
    // The urgent priority renders the filled-circle glyph in the summary.
    await expect(
      page.locator(
        '[data-ticket-summary] [data-priority-glyph="urgent-filled-circle"]',
      ),
    ).toBeVisible();
    await expectNoBlockingAxe(page);
    // The phone summary never ellipsises the full status word.
    await page.goto(`/o/${orgSlug}/tickets/3`);
    await expect(
      page
        .locator("[data-ticket-summary]")
        .getByText("Waiting for customer", { exact: true }),
    ).toBeVisible();
    await page.goto(`/o/${orgSlug}/tickets/4`);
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
