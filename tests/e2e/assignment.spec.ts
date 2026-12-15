import type { Locator, Page } from "@playwright/test";
import { expectNoBlockingAxe } from "../support/axe";
import { waitForHydration } from "../support/hydration";
import { expect, test, type E2eUser, type Run } from "../support/run";

const UNASSIGNED_SUBJECT = "Printer is offline";
const TEAMMATE_SUBJECT = "Renewal receipt";

function assigneeStatus(scope: Page | Locator): Locator {
  return scope.locator("[data-assignee-control]").getByRole("status");
}

// The rail rests read-only behind its quiet Change; the sheet carries the
// assignee radiogroup directly. Tiles are the visible labels wrapping the
// sr-only radios named assigneeUserId.
function assigneeTile(scope: Page | Locator, label: string): Locator {
  return scope.locator(
    '[data-detail-radiogroup="assigneeUserId"] label[data-detail-choice]',
    { hasText: label },
  );
}

function assigneeRadio(scope: Page | Locator, label: string): Locator {
  return scope
    .locator('[data-detail-radiogroup="assigneeUserId"]')
    .getByRole("radio", { name: label });
}

async function chooseAssignee(scope: Page | Locator, label: string) {
  await assigneeTile(scope, label).click();
}

// Hydration proxy: a handler-bearing element inside main (the composer
// textarea on an open ticket, the closed-notice form otherwise).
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

// Escape must not commit, so there is no action response to await when the
// behaviour is correct. Wait instead for any in-flight request to complete
// (network idle): a stray server-action POST would keep the network busy and
// be recorded in the caller's writes before its exact count assertion runs.
// (The same settle the status-transitions spec uses for this assertion.)
async function awaitWritesSettled(page: Page) {
  await page.waitForLoadState("networkidle");
}

// The rail mounts its editor only while expanded; opening it also moves
// focus to the checked tile.
async function openRailAssignee(page: Page) {
  await waitForPageHydration(page);
  await page
    .locator("[data-ticket-rail]")
    .getByRole("button", { name: "Change Assignee" })
    .click();
  await expect(page.locator('[data-rail-editor="assignee"]')).toBeVisible();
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

    await openRailAssignee(page);
    const editor = page.locator('[data-rail-editor="assignee"]');

    // Only active staff are choices: the suspended agent and the customer are
    // not offered at all.
    await expect(assigneeRadio(editor, "Sasha Suspended")).toHaveCount(0);
    await expect(assigneeRadio(editor, "Cara Customer")).toHaveCount(0);
    await expect(assigneeRadio(editor, "Unassigned")).toBeChecked();

    await chooseAssignee(editor, "Ada Agent");
    await expect(assigneeStatus(page)).toHaveText("Assigned to Ada Agent");
    await expectNoBlockingAxe(page);

    // A reload proves the assignment persisted; the announcement does not.
    await page.reload();
    await expect(
      page.locator("[data-ticket-rail]").getByText("Ada Agent", {
        exact: true,
      }),
    ).toBeVisible();
    await openRailAssignee(page);
    await expect(
      assigneeRadio(page.locator('[data-rail-editor="assignee"]'), "Ada Agent"),
    ).toBeChecked();
    await expect(assigneeStatus(page)).toHaveText("");

    // The assignee finds it in their assignment filter; the other ticket stays
    // out of that filtered list.
    await run.signIn(request, page.context(), agent);
    await page.goto(`/o/${orgSlug}/tickets?assignee=${agent.id}`);
    await expect(row).toBeVisible();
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

    await openRailAssignee(page);
    const editor = page.locator('[data-rail-editor="assignee"]');

    await chooseAssignee(editor, "Ada Agent");
    await expect(assigneeStatus(page)).toHaveText("Assigned to Ada Agent");
    await expect(assigneeRadio(editor, "Ada Agent")).toBeChecked();

    // The editor stays open after a success, so the unassign tile is next.
    await chooseAssignee(editor, "Unassigned");
    await expect(assigneeStatus(page)).toHaveText("Ticket unassigned");
    await expect(assigneeRadio(editor, "Unassigned")).toBeChecked();
  });

  test("an agent sees a teammate's ticket held with the reason", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await run.signIn(request, page.context(), agent);
    await page.goto(`/o/${orgSlug}/tickets/2`);

    // The rail offers no Change for a ticket the agent cannot reassign; the
    // read-only fact still names the current assignee.
    await expect(
      page
        .locator("[data-ticket-rail]")
        .getByRole("button", { name: "Change Assignee" }),
    ).toHaveCount(0);
    await expect(
      page.locator("[data-ticket-rail]").getByText("Amir Admin"),
    ).toBeVisible();

    // The sheet holds the tiles disabled with the reason named.
    await page.setViewportSize({ width: 390, height: 844 });
    await waitForHydration(page.locator("#reply-body-public"));
    await page.getByRole("button", { name: "Ticket details" }).click();
    const sheet = page.getByRole("dialog", { name: "Ticket details" });
    await expect(sheet).toBeVisible();
    await expect(assigneeRadio(sheet, "Amir Admin")).toBeChecked();
    await expect(assigneeRadio(sheet, "Amir Admin")).toBeDisabled();
    await expect(
      sheet.getByText(
        "Only owners and admins can reassign another teammate's ticket.",
      ),
    ).toBeVisible();
  });

  test("keyboard arrow selection commits once, Escape collapses without a write", async ({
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

    await openRailAssignee(page);
    const editor = page.locator('[data-rail-editor="assignee"]');
    const unassigned = assigneeRadio(editor, "Unassigned");
    // Expanding the editor focuses the checked tile; one arrow selection
    // checks the next tile and commits it exactly once.
    await expect(unassigned).toBeFocused();
    await unassigned.press("ArrowDown");

    await expect(assigneeStatus(page)).toHaveText("Assigned to Ada Agent");
    await expect(assigneeRadio(editor, "Ada Agent")).toBeChecked();
    await expect.poll(() => writes.length).toBe(1);

    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();
    const beforeEscape = writes.length;
    await awaitWritesSettled(page);
    expect(writes).toHaveLength(beforeEscape);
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

    await openRailAssignee(page);
    const editor = page.locator('[data-rail-editor="assignee"]');

    // A teammate changes the ticket after this page was rendered.
    await run.pg.query(
      "update public.tickets set version = version + 1 where id = $1",
      [unassignedTicketId],
    );

    await chooseAssignee(editor, "Ada Agent");
    await expect(
      page.getByText("This ticket changed while you were working"),
    ).toBeVisible();
    await expect(
      page.getByText("Review the latest before changing the assignee."),
    ).toBeVisible();
    await expect(assigneeRadio(editor, "Ada Agent")).toBeDisabled();

    const review = page.getByRole("link", { name: "Review the latest" });
    await expect(review).toBeFocused();
    await expect(review).toHaveAttribute(
      "href",
      `/o/${orgSlug}/tickets/1${fromQuery}`,
    );

    // The link is a plain anchor: a full document reload clears the conflict.
    await review.click();
    await page.waitForLoadState("load");
    await expect(
      page.getByText("This ticket changed while you were working"),
    ).toHaveCount(0);

    await openRailAssignee(page);
    await chooseAssignee(editor, "Ada Agent");
    await expect(assigneeStatus(page)).toHaveText("Assigned to Ada Agent");
  });

  test("the sheet assigns from the phone panel and keeps its announcements", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await run.signIn(request, page.context(), admin);
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await waitForHydration(page.locator("#reply-body-public"));

    await page.getByRole("button", { name: "Ticket details" }).click();
    const sheet = page.getByRole("dialog", { name: "Ticket details" });
    await expect(sheet).toBeVisible();
    await expect(assigneeRadio(sheet, "Ada Agent")).toBeEnabled();
    await expectNoBlockingAxe(page);

    await chooseAssignee(sheet, "Ada Agent");
    await expect(assigneeStatus(sheet)).toHaveText("Assigned to Ada Agent");
    await expect(assigneeRadio(sheet, "Ada Agent")).toBeChecked();

    // The rail converged with the sheet on the same assignment.
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await page.setViewportSize({ width: 1440, height: 900 });
    await openRailAssignee(page);
    await expect(
      assigneeRadio(page.locator('[data-rail-editor="assignee"]'), "Ada Agent"),
    ).toBeChecked();
  });
});
