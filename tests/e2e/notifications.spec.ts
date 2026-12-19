import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expectNoBlockingAxe } from "../support/axe";
import { waitForPageHydration } from "../support/hydration";
import { expect, test, type E2eUser, type Run } from "../support/run";

// P-18 journey: the bell on every authenticated screen, the panel states, the
// live arrival, mark-one/mark-all and the removed member's empty re-query.
// Run at T5: the data layer (T3) owns the queries and actions this drives.

type ServerReference = { filename?: string; exportedName?: string };
type ServerReferenceManifest = { node: Record<string, ServerReference> };

const NOTIFICATION_LOAD_ACTIONS = new Set([
  "features/notifications/actions.ts#listNotificationsAction",
  "features/notifications/actions.ts#getUnreadCountsAction",
]);

let notificationLoadActionIds: Set<string> | undefined;

function notificationLoadIds(): Set<string> {
  if (notificationLoadActionIds) {
    return notificationLoadActionIds;
  }
  const manifestPath = join(
    process.cwd(),
    ".next/dev/server/server-reference-manifest.json",
  );
  const manifest = JSON.parse(
    readFileSync(manifestPath, "utf8"),
  ) as ServerReferenceManifest;
  const ids = new Set(
    Object.entries(manifest.node)
      .filter(([, reference]) =>
        NOTIFICATION_LOAD_ACTIONS.has(
          `${reference.filename ?? ""}#${reference.exportedName ?? ""}`,
        ),
      )
      .map(([id]) => id),
  );
  if (ids.size !== NOTIFICATION_LOAD_ACTIONS.size) {
    throw new Error(
      `Expected ${NOTIFICATION_LOAD_ACTIONS.size} notification load action ids in ${manifestPath}, found ${ids.size}.`,
    );
  }
  notificationLoadActionIds = ids;
  return notificationLoadActionIds;
}

type NotificationSeed = {
  recipientUserId: string;
  organizationId: string;
  ticketId: string;
  type: string;
  readAt?: string;
};

async function seedNotification(
  run: Run,
  seed: NotificationSeed,
): Promise<string> {
  const id = randomUUID();
  run.track("notifications", id);
  await run.pg.query(
    `insert into public.notifications
       (id, recipient_user_id, organization_id, ticket_id, type, payload, read_at)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [
      id,
      seed.recipientUserId,
      seed.organizationId,
      seed.ticketId,
      seed.type,
      JSON.stringify({ ticketId: seed.ticketId, eventId: randomUUID() }),
      seed.readAt ?? null,
    ],
  );
  return id;
}

async function seedNotifications(
  run: Run,
  seeds: NotificationSeed[],
): Promise<string[]> {
  const rows = seeds.map((seed) => ({
    id: randomUUID(),
    ...seed,
  }));
  const placeholders = rows
    .map((_, index) => {
      const offset = index * 7;
      return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}::jsonb, $${offset + 7})`;
    })
    .join(", ");
  const values = rows.flatMap((row) => [
    row.id,
    row.recipientUserId,
    row.organizationId,
    row.ticketId,
    row.type,
    JSON.stringify({ ticketId: row.ticketId, eventId: randomUUID() }),
    row.readAt ?? null,
  ]);
  await run.pg.query(
    `insert into public.notifications
       (id, recipient_user_id, organization_id, ticket_id, type, payload, read_at)
     values ${placeholders}`,
    values,
  );
  for (const row of rows) {
    run.track("notifications", row.id);
  }
  return rows.map((row) => row.id);
}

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

// The bell's one polite region sits beside the trigger in the header.
function bellStatus(page: Page): Locator {
  return page.locator("[data-notification-live]");
}

async function openRailAssignee(page: Page) {
  await waitForPageHydration(page);
  await page
    .locator("[data-ticket-rail]")
    .getByRole("button", { name: "Change Assignee" })
    .click();
  await expect(page.locator('[data-rail-editor="assignee"]')).toBeVisible();
}

async function chooseAssignee(scope: Page | Locator, label: string) {
  await scope
    .locator(
      '[data-detail-radiogroup="assigneeUserId"] label[data-detail-choice]',
      {
        hasText: label,
      },
    )
    .click();
}

test.describe("S-09 notifications journey", () => {
  let run: Run;
  let owner: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let orgName: string;
  let organizationId: string;
  let ticketId: string;
  let reactConsoleMessages: string[];

  test.beforeEach(async ({ run: fixture, page }) => {
    reactConsoleMessages = [];
    page.on("console", (message) => {
      if (message.type() !== "warning" && message.type() !== "error") {
        return;
      }
      const text = message.text();
      if (
        /React|flushSync|Warning:|Hydration failed|did not match/i.test(text)
      ) {
        reactConsoleMessages.push(`${message.type()}: ${text}`);
      }
    });

    run = fixture;
    owner = await run.createUser("notify-owner", "Omar Owner");
    customer = await run.createUser("notify-customer", "Cara Customer");

    orgSlug = `e2e-${run.id}-notify`;
    orgName = `E2E ${run.id} Notify`;
    organizationId = await run.seedOrganization({
      name: orgName,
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

  test.afterEach(() => {
    expect(reactConsoleMessages, "React console warnings").toEqual([]);
  });

  test("two users observe an assignment and a reply, and the live arrival never steals focus", async ({
    browser,
    request,
  }) => {
    // Three browser contexts, two live arrivals and two axe scans: the 30s
    // default is tight in dev mode even when delivery is instant.
    test.setTimeout(90_000);

    const baseURL = process.env.NEXT_PUBLIC_APP_URL;
    expect(baseURL).toBeTruthy();

    const agent = await run.createUser("notify-agent", "Ada Agent");
    const membership = await run.pg.query<{ id: string }>(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, $3, $4)
       returning id`,
      [organizationId, agent.id, "agent", "active"],
    );
    run.track("memberships", membership.rows[0].id);

    const adminContext = await browser.newContext({ baseURL });
    const agentContext = await browser.newContext({ baseURL });
    const customerContext = await browser.newContext({ baseURL });
    const adminPage = await adminContext.newPage();
    const agentPage = await agentContext.newPage();
    const customerPage = await customerContext.newPage();

    try {
      await adminPage.setViewportSize({ width: 1440, height: 900 });
      await agentPage.setViewportSize({ width: 1440, height: 900 });
      await customerPage.setViewportSize({ width: 1440, height: 900 });

      await test.step("the agent watches the ticket they are about to be assigned", async () => {
        await run.signIn(request, agentContext, agent);
        await agentPage.goto(`/o/${orgSlug}/tickets/1`);
        await expect(
          agentPage.getByRole("heading", {
            level: 1,
            name: "Printer is offline",
          }),
        ).toBeVisible();
        await expect(bell(agentPage)).toHaveAccessibleName(
          "Notifications, no unread alerts",
        );
        // Focus the reply box: the live arrival must not move it.
        await waitForPageHydration(agentPage);
        await agentPage.locator("#reply-body-public").focus();
        await expect(agentPage.locator("#reply-body-public")).toBeFocused();
      });

      await test.step("the owner assigns the agent from the rail", async () => {
        await run.signIn(request, adminContext, owner);
        await adminPage.goto(`/o/${orgSlug}/tickets/1`);
        await openRailAssignee(adminPage);
        await chooseAssignee(
          adminPage.locator('[data-rail-editor="assignee"]'),
          "Ada Agent",
        );
        await expect(
          adminPage.locator("[data-assignee-control]").getByRole("status"),
        ).toHaveText("Assigned to Ada Agent");
      });

      await test.step("the agent's bell increments live, announces politely and keeps focus", async () => {
        await expect(bell(agentPage)).toHaveAccessibleName(
          "Notifications, 1 unread",
          { timeout: 30_000 },
        );
        await expect(bellStatus(agentPage)).toHaveText(/^New alert: .+/);
        await expect(agentPage.locator("#reply-body-public")).toBeFocused();
      });

      await test.step("the agent opens the alert and lands on the staff ticket", async () => {
        const panel = await openBell(agentPage);
        const row = panel.locator('a[data-unread="true"]').first();
        await expect(row).toHaveAttribute(
          "href",
          new RegExp(`^/o/${orgSlug}/tickets/1(?:[?#]|$)`),
        );
        await row.click();
        await expect(panel).toBeHidden();
        await expect(bell(agentPage)).toHaveAccessibleName(
          "Notifications, no unread alerts",
        );
      });

      await test.step("the agent replies and the customer's bell arrives live", async () => {
        // A fresh load carries the ticket version the assignment bumped.
        await agentPage.goto(`/o/${orgSlug}/tickets/1`);
        await waitForPageHydration(agentPage);
        await run.signIn(request, customerContext, customer);
        await customerPage.goto(`/o/${orgSlug}/tickets/1`);
        await expect(bell(customerPage)).toHaveAccessibleName(
          "Notifications, no unread alerts",
        );
        // Wait for hydration so the bell has mounted before the reply; the
        // arrival must not land before the subscription exists.
        await waitForPageHydration(customerPage);

        await agentPage
          .locator("#reply-body-public")
          .fill("We are looking into the printer.");
        await agentPage.getByRole("button", { name: "Send reply" }).click();
        await expect(
          agentPage.locator("[data-reply-composer-live]").getByRole("status"),
        ).toHaveText("Reply sent");

        await expect(bell(customerPage)).toHaveAccessibleName(
          "Notifications, 1 unread",
          { timeout: 30_000 },
        );
        await expect(bellStatus(customerPage)).toHaveText(/^New alert: .+/);

        const panel = await openBell(customerPage);
        const row = panel.locator('a[data-unread="true"]').first();
        await row.click();
        await customerPage.waitForURL((url) =>
          url.pathname.startsWith(`/o/${orgSlug}/tickets/1`),
        );
        await expect(
          customerPage.getByText("We are looking into the printer."),
        ).toBeVisible();
      });

      await test.step("the panel passes an axe scan", async () => {
        await openBell(customerPage);
        await expectNoBlockingAxe(customerPage);
        await customerPage.keyboard.press("Escape");
        await expect(
          customerPage.getByRole("dialog", { name: /^Notifications/ }),
        ).toBeHidden();
      });
    } finally {
      await adminContext.close();
      await agentContext.close();
      await customerContext.close();
    }
  });

  test("the panel renders unread and read alerts and mark-all clears every dot", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    const unreadId = await seedNotification(run, {
      recipientUserId: owner.id,
      organizationId,
      ticketId,
      type: "ticket.assigned",
    });
    const readId = await seedNotification(run, {
      recipientUserId: owner.id,
      organizationId,
      ticketId,
      type: "ticket.reply_public_staff",
      readAt: new Date().toISOString(),
    });
    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);

    await expect(bell(page)).toHaveAccessibleName("Notifications, 1 unread");
    const panel = await openBell(page);

    await expect(panel.getByText("1 unread")).toBeVisible();
    await expect(
      panel.locator(`a[data-notification-id="${unreadId}"]`),
    ).toHaveAttribute("data-unread", "true");
    await expect(
      panel.locator(`a[data-notification-id="${unreadId}"] [data-unread-dot]`),
    ).toHaveCount(1);
    await expect(
      panel.locator(`a[data-notification-id="${readId}"]`),
    ).toHaveAttribute("data-unread", "false");
    await expect(
      panel.locator(`a[data-notification-id="${readId}"] [data-unread-dot]`),
    ).toHaveCount(0);

    await expectNoBlockingAxe(page);

    await panel.getByRole("button", { name: "Mark all as read" }).click();
    await expect(panel.locator("[data-unread-dot]")).toHaveCount(0);
    await expect(panel.getByText("No unread alerts")).toBeVisible();
    await expect(bell(page)).toHaveAccessibleName(
      "Notifications, no unread alerts",
    );

    // The persisted rows agree with the optimistic panel.
    await expect
      .poll(async () => {
        const { rows } = await run.pg.query<{ unread: string }>(
          `select count(*) as unread from public.notifications
            where id = any($1::uuid[]) and read_at is null`,
          [[unreadId, readId]],
        );
        return rows[0].unread;
      })
      .toBe("0");
  });

  test("a full newest page keeps the bell count authoritative for arrivals and mark-all", async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Fill the newest page with read alerts: no short page can prove the
    // user-global total, so the bell must reconcile from its own count query.
    const readAt = new Date().toISOString();
    await seedNotifications(
      run,
      Array.from({ length: 30 }, () => ({
        recipientUserId: owner.id,
        organizationId,
        ticketId,
        type: "ticket.assigned",
        readAt,
      })),
    );

    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);

    // The panel is capped at the newest 30; the bell is not capped.
    const panel = await openBell(page);
    await expect(panel.locator("a[data-unread]")).toHaveCount(30);

    // One live arrival beyond the cap: a full page must still increment the
    // bell, because the count comes from its own query.
    await seedNotification(run, {
      recipientUserId: owner.id,
      organizationId,
      ticketId,
      type: "ticket.reply_public_staff",
    });
    await expect(bell(page)).toHaveAccessibleName("Notifications, 1 unread", {
      timeout: 30_000,
    });
    await expect(panel.getByText("1 unread")).toBeVisible();
    await expect(panel.locator("a[data-unread]")).toHaveCount(30);
    await expect(panel.locator('a[data-unread="true"]')).toHaveCount(1);

    // Mark-all clears the organisation's rows; the full page still cannot
    // prove the total, so the bell must come from the re-query.
    await panel.getByRole("button", { name: "Mark all as read" }).click();
    await expect(panel.getByText("No unread alerts")).toBeVisible();
    await expect(bell(page)).toHaveAccessibleName(
      "Notifications, no unread alerts",
    );
  });

  test("selecting an alert marks it read, closes the panel and keeps the ticket", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    const id = await seedNotification(run, {
      recipientUserId: owner.id,
      organizationId,
      ticketId,
      type: "ticket.reply_public_staff",
    });
    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);

    const panel = await openBell(page);
    await panel.locator(`a[data-notification-id="${id}"]`).click();
    await expect(panel).toBeHidden();
    await page.waitForURL((url) =>
      url.pathname.startsWith(`/o/${orgSlug}/tickets/1`),
    );
    await expect(bell(page)).toHaveAccessibleName(
      "Notifications, no unread alerts",
    );

    await expect
      .poll(async () => {
        const { rows } = await run.pg.query<{ read_at: string | null }>(
          "select read_at from public.notifications where id = $1",
          [id],
        );
        return rows[0].read_at;
      })
      .not.toBeNull();
  });

  test("a repeated alert title is announced again", async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);

    const status = bellStatus(page);
    const seed = () =>
      seedNotification(run, {
        recipientUserId: owner.id,
        organizationId,
        ticketId,
        type: "ticket.assigned",
      });

    await seed();
    await expect(status).toHaveText(/^New alert: .+/, { timeout: 30_000 });
    const first = await status.textContent();
    expect(first).toBeTruthy();

    // Record every text the live region takes. A second alert with the same
    // title must clear and rewrite the region, not leave one unchanged string.
    await page.evaluate(() => {
      const target = document.querySelector("[data-notification-live]");
      if (!target) throw new Error("notification live region missing");
      const seen: string[] = [];
      (
        window as unknown as { __notificationTexts: string[] }
      ).__notificationTexts = seen;
      new MutationObserver(() => {
        const text = target.textContent ?? "";
        if (seen[seen.length - 1] !== text) seen.push(text);
      }).observe(target, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });

    await seed();
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              (window as unknown as { __notificationTexts?: string[] })
                .__notificationTexts?.length ?? 0,
          ),
        { timeout: 30_000 },
      )
      .toBeGreaterThanOrEqual(2);

    const texts = await page.evaluate(
      () =>
        (window as unknown as { __notificationTexts?: string[] })
          .__notificationTexts ?? [],
    );
    expect(texts).toContain("");
    expect(texts[texts.length - 1]).toBe(first);
  });

  test("a failed first load shows the retry and recovers", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });

    let blocked = true;
    let aborted = 0;
    await page.route(`**/o/${orgSlug}/tickets`, async (route) => {
      const posted = route.request();
      const action = posted.headers()["next-action"];
      if (
        blocked &&
        posted.method() === "POST" &&
        action &&
        notificationLoadIds().has(action)
      ) {
        aborted += 1;
        await route.abort("failed");
        return;
      }
      await route.continue();
    });

    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);
    const panel = await openBell(page);

    await expect(
      panel.getByText("Notifications could not be loaded"),
    ).toBeVisible();
    await expect(
      panel.getByText("Your alerts are unchanged. Nothing was lost."),
    ).toBeVisible();
    await expect.poll(() => aborted).toBeGreaterThanOrEqual(1);
    await expectNoBlockingAxe(page);

    blocked = false;
    await panel.getByRole("button", { name: "Try again" }).click();
    await expect(panel.getByText("You’re up to date")).toBeVisible();
  });

  test("the bell is on the organisation picker and mark-all stays inside an organisation", async ({
    page,
    request,
  }) => {
    // Two organisations keep the picker instead of redirecting into one.
    const secondOrg = `e2e-${run.id}-notify-second`;
    await run.seedOrganization({
      name: `E2E ${run.id} Notify Second`,
      slug: secondOrg,
      members: [{ userId: owner.id, role: "owner" }],
    });
    await seedNotification(run, {
      recipientUserId: owner.id,
      organizationId,
      ticketId,
      type: "ticket.assigned",
    });

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/organisations");
    await waitForPageHydration(page);

    await expect(
      page.getByRole("heading", { level: 1, name: "Choose an organisation" }),
    ).toBeVisible();
    await expect(bell(page)).toHaveAccessibleName("Notifications, 1 unread");

    const panel = await openBell(page);
    await expect(panel.locator("a[data-unread]").first()).toBeVisible();
    await expect(
      panel.getByRole("button", { name: "Mark all as read" }),
    ).toHaveCount(0);
    await expectNoBlockingAxe(page);

    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(bell(page)).toBeFocused();
  });

  test("a verified session on the invite page gets the bell, and a removed member reloads to no data", async ({
    page,
    request,
  }) => {
    const inviter = await run.createUser("notify-inviter", "Ina Inviter");
    const inviteOrg = `e2e-${run.id}-notify-invite`;
    const inviteOrgId = await run.seedOrganization({
      name: `E2E ${run.id} Notify Invite`,
      slug: inviteOrg,
      members: [{ userId: inviter.id, role: "owner" }],
    });
    const invitation = await run.seedInvitation({
      organizationId: inviteOrgId,
      email: customer.email,
      role: "customer",
      invitedBy: inviter.id,
    });
    await seedNotification(run, {
      recipientUserId: customer.id,
      organizationId,
      ticketId,
      type: "ticket.reply_public_staff",
    });

    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });

    // A malformed token reads no invite data, but a verified session keeps
    // the bell (P-18); without a session the invalid card is unchanged.
    await page.goto("/invite/not-a-valid-token");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "This invitation link is not valid",
      }),
    ).toBeVisible();
    await expect(bell(page)).toHaveAccessibleName("Notifications, 1 unread");
    await expect(page).toHaveURL(/\/invite\/not-a-valid-token$/);
    await expect(
      page.getByText(`Join E2E ${run.id} Notify Invite`),
    ).toHaveCount(0);

    await page.goto(`/invite/${invitation.token}`);
    await waitForPageHydration(page);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: `Join E2E ${run.id} Notify Invite`,
      }),
    ).toBeVisible();
    await expect(bell(page)).toHaveAccessibleName("Notifications, 1 unread");
    const invitePanel = await openBell(page);
    await expect(
      invitePanel.getByRole("button", { name: "Mark all as read" }),
    ).toHaveCount(0);
    await expectNoBlockingAxe(page);
    await page.keyboard.press("Escape");

    // A member who still sees the alert now, but not after removal.
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await waitForPageHydration(page);
    await expect(bell(page)).toHaveAccessibleName("Notifications, 1 unread");
    const orgPanel = await openBell(page);
    await expect(orgPanel.locator("a[data-unread]").first()).toBeVisible();
    await page.keyboard.press("Escape");

    const membership = await run.pg.query<{ id: string }>(
      `select id from public.memberships
        where organization_id = $1 and user_id = $2`,
      [organizationId, customer.id],
    );
    await run.pg.query(
      "update public.memberships set status = 'removed' where id = $1",
      [membership.rows[0].id],
    );

    // The organisation route no longer resolves, and the picker's bell has
    // nothing to show: the re-query under RLS is authoritative.
    const response = await page.reload();
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "This page does not exist",
      }),
    ).toBeVisible();

    await page.goto("/organisations");
    await waitForPageHydration(page);
    await expect(bell(page)).toHaveAccessibleName(
      "Notifications, no unread alerts",
    );
    const emptied = await openBell(page);
    await expect(emptied.getByText("You’re up to date")).toBeVisible();
    await expect(emptied.locator("a[data-unread]")).toHaveCount(0);
    await expectNoBlockingAxe(page);
  });
});
