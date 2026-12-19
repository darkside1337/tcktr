import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { waitForPageHydration } from "@/tests/support/hydration";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * HOUR).toISOString();
}

type AuditEventSeed = {
  organizationId: string;
  eventType: string;
  actorUserId?: string | null;
  actorType?: "user" | "system";
  ticketId?: string | null;
  entityType: "organization" | "ticket" | "membership" | "invitation";
  entityId?: string;
  payload?: Record<string, unknown>;
  createdAt: string;
};

// Seeds one audit row with the production column shapes. audit_events is
// append-only, so every row is tracked for the run's cleanup instead of being
// deleted by the spec.
async function seedAuditEvent(run: Run, seed: AuditEventSeed): Promise<string> {
  const id = randomUUID();
  await run.pg.query(
    `insert into public.audit_events
       (id, organization_id, ticket_id, actor_user_id, actor_type,
        entity_type, entity_id, event_type, payload, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)`,
    [
      id,
      seed.organizationId,
      seed.ticketId ?? null,
      seed.actorUserId ?? null,
      seed.actorType ?? "user",
      seed.entityType,
      seed.entityId ?? randomUUID(),
      seed.eventType,
      JSON.stringify(seed.payload ?? {}),
      seed.createdAt,
    ],
  );
  run.track("audit_events", id);
  return id;
}

async function seedThreadMessages({
  run,
  organizationId,
  ticketId,
  authorId,
  bodies,
  baseIso,
  stepMs = 1000,
}: {
  run: Run;
  organizationId: string;
  ticketId: string;
  authorId: string;
  bodies: readonly string[];
  baseIso: string;
  stepMs?: number;
}): Promise<string[]> {
  const rows = bodies.map((body, index) => ({
    id: randomUUID(),
    body,
    createdAt: new Date(Date.parse(baseIso) + index * stepMs).toISOString(),
  }));

  await run.pg.query(
    `insert into public.messages
       (id, organization_id, ticket_id, author_user_id, visibility, body, created_at)
     select id, $1::uuid, $2::uuid, $3::uuid, 'public', body, created_at
       from unnest($4::uuid[], $5::text[], $6::timestamptz[])
         as t(id, body, created_at)`,
    [
      organizationId,
      ticketId,
      authorId,
      rows.map((row) => row.id),
      rows.map((row) => row.body),
      rows.map((row) => row.createdAt),
    ],
  );

  for (const row of rows) {
    run.track("messages", row.id);
  }
  return rows.map((row) => row.id);
}

async function openAuditLog(page: Page, orgSlug: string) {
  return page.goto(`/o/${orgSlug}/audit`);
}

test.describe("S-10 audit log and ticket history", () => {
  let run: Run;
  let owner: E2eUser;
  let admin: E2eUser;
  let agent: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let orgName: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("audit-owner", "Omar Owner");
    admin = await run.createUser("audit-admin", "Ada Admin");
    agent = await run.createUser("audit-agent", "Abe Agent");
    customer = await run.createUser("audit-customer", "Cara Customer");

    orgSlug = `e2e-${run.id}-audit`;
    orgName = `E2E ${run.id} Audit`;
    organizationId = await run.seedOrganization({
      name: orgName,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: admin.id, role: "admin" },
        { userId: agent.id, role: "agent" },
        { userId: customer.id, role: "customer" },
      ],
    });
  });

  test("owner and admin open the log from navigation and the owner link is active", async ({
    page,
    request,
  }) => {
    for (const user of [owner, admin]) {
      await run.signIn(request, page.context(), user);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets`);

      const nav = page.getByRole("navigation", { name: "Staff navigation" });
      const auditLink = nav.getByRole("link", {
        name: "Audit log",
        exact: true,
      });
      await expect(auditLink).toHaveAttribute("href", `/o/${orgSlug}/audit`);

      await auditLink.click();
      // The first load pins a snapshot boundary into the URL.
      await page.waitForURL((url) => url.pathname === `/o/${orgSlug}/audit`);
      await expect(
        page.getByRole("heading", { level: 1, name: "Audit log" }),
      ).toBeVisible();
      await expect(
        nav.getByRole("link", { name: "Audit log", exact: true }),
      ).toHaveAttribute("aria-current", "page");
    }
  });

  test("renders populated rows newest first with actor, action, target, time and live links", async ({
    page,
    request,
  }) => {
    const invitationTime = hoursAgo(2);
    const roleTime = hoursAgo(3);
    const removalTime = hoursAgo(4);

    await seedAuditEvent(run, {
      organizationId,
      eventType: "invitation.created",
      entityType: "invitation",
      actorUserId: owner.id,
      payload: { email: "tom.okafor@northwind.co", role: "agent" },
      createdAt: invitationTime,
    });
    await seedAuditEvent(run, {
      organizationId,
      eventType: "membership.role_changed",
      entityType: "membership",
      actorUserId: admin.id,
      payload: { displayName: "Tom Okafor" },
      createdAt: roleTime,
    });
    await seedAuditEvent(run, {
      organizationId,
      eventType: "membership.removed",
      entityType: "membership",
      actorType: "system",
      payload: { displayName: "Dana Removed" },
      createdAt: removalTime,
    });

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAuditLog(page, orgSlug);

    const rows = page.locator("[data-audit-row]");
    await expect(rows).toHaveCount(3);

    const newest = rows.nth(0);
    await expect(newest).toContainText("Invited a member");
    await expect(newest).toContainText("tom.okafor@northwind.co · Agent");
    await expect(
      newest.getByRole("link", {
        name: "tom.okafor@northwind.co · Agent",
      }),
    ).toHaveAttribute("href", `/o/${orgSlug}/invitations`);
    await expect(
      newest.getByRole("link", { name: "Omar Owner" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/members`);
    await expect(newest.locator("time")).toHaveAttribute(
      "datetime",
      invitationTime,
    );

    const middle = rows.nth(1);
    await expect(middle).toContainText("Changed a member's role");
    await expect(middle).toContainText("Tom Okafor");
    await expect(
      middle.getByRole("link", { name: "Ada Admin" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/members`);
    await expect(
      middle.getByRole("link", { name: "Tom Okafor" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/members`);

    const oldest = rows.nth(2);
    await expect(oldest).toContainText("Removed a member");
    await expect(oldest).toContainText("System");
    await expect(oldest.locator("time")).toHaveAttribute(
      "datetime",
      removalTime,
    );

    await expectNoBlockingAxe(page);
  });

  test("event type, actor and date filters each work and combine", async ({
    page,
    request,
  }) => {
    await seedAuditEvent(run, {
      organizationId,
      eventType: "membership.account_deleted",
      entityType: "membership",
      actorUserId: owner.id,
      payload: { displayName: "Deleted Member" },
      createdAt: hoursAgo(2),
    });
    await seedAuditEvent(run, {
      organizationId,
      eventType: "invitation.created",
      entityType: "invitation",
      actorUserId: admin.id,
      payload: { email: "three.days@northwind.co", role: "agent" },
      createdAt: hoursAgo(3 * 24),
    });
    await seedAuditEvent(run, {
      organizationId,
      eventType: "membership.removed",
      entityType: "membership",
      actorUserId: owner.id,
      payload: { displayName: "Fifteen Days" },
      createdAt: hoursAgo(15 * 24),
    });
    await seedAuditEvent(run, {
      organizationId,
      eventType: "invitation.revoked",
      entityType: "invitation",
      actorUserId: owner.id,
      payload: { email: "old@northwind.co", role: "agent" },
      createdAt: hoursAgo(45 * 24),
    });

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAuditLog(page, orgSlug);

    const rows = page.locator("[data-audit-row]");
    await expect(rows).toHaveCount(4);

    const type = page.getByRole("combobox", { name: "Filter by event type" });
    await type.selectOption("membership.account_deleted");
    await page.waitForURL(
      (url) => url.searchParams.get("type") === "membership.account_deleted",
    );
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Deleted their account");

    const actor = page.getByRole("combobox", { name: "Filter by actor" });
    await actor.selectOption(owner.id);
    await page.waitForURL(
      (url) =>
        url.searchParams.get("type") === "membership.account_deleted" &&
        url.searchParams.get("actor") === owner.id,
    );
    await expect(rows).toHaveCount(1);

    const range = page.getByRole("combobox", { name: "Filter by date" });
    await range.selectOption("7d");
    await page.waitForURL(
      (url) =>
        url.searchParams.get("range") === "7d" &&
        url.searchParams.get("type") === "membership.account_deleted",
    );
    await expect(rows).toHaveCount(1);

    // The same actor over seven days now sees the 24h and 3d rows.
    await type.selectOption("");
    await page.waitForURL(
      (url) =>
        url.searchParams.get("type") === null &&
        url.searchParams.get("actor") === owner.id &&
        url.searchParams.get("range") === "7d",
    );
    await expect(rows).toHaveCount(1);

    await range.selectOption("30d");
    await page.waitForURL(
      (url) =>
        url.searchParams.get("range") === "30d" &&
        url.searchParams.get("actor") === owner.id,
    );
    await expect(rows).toHaveCount(2);

    await range.selectOption("all");
    await page.waitForURL(
      (url) =>
        url.searchParams.get("range") === null &&
        url.searchParams.get("actor") === owner.id,
    );
    await expect(rows).toHaveCount(3);
  });

  test("a filtered empty log states the reason and clears back to every event", async ({
    page,
    request,
  }) => {
    await seedAuditEvent(run, {
      organizationId,
      eventType: "invitation.created",
      entityType: "invitation",
      actorUserId: owner.id,
      payload: { email: "tom.okafor@northwind.co", role: "agent" },
      createdAt: hoursAgo(2),
    });

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAuditLog(page, orgSlug);
    await page
      .getByRole("combobox", { name: "Filter by event type" })
      .selectOption("invitation.revoked");
    await page
      .getByRole("combobox", { name: "Filter by actor" })
      .selectOption(owner.id);
    await page.waitForURL(
      (url) =>
        url.searchParams.get("type") === "invitation.revoked" &&
        url.searchParams.get("actor") === owner.id,
    );

    await expect(page.getByText("No events match")).toBeVisible();
    await expect(
      page.getByText(
        "Omar Owner has not revoked an invitation. Clear the filters to see every event.",
      ),
    ).toBeVisible();
    await expect(page.locator("[data-audit-row]")).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "Pagination" }),
    ).toHaveCount(0);

    await page.getByRole("link", { name: "Clear filters" }).click();
    await page.waitForURL((url) => url.pathname === `/o/${orgSlug}/audit`);
    await expect(page.locator("[data-audit-row]")).toHaveCount(1);
  });

  test("paginates in eights and returns a page past the end to the last page", async ({
    page,
    request,
  }) => {
    for (let index = 1; index <= 10; index += 1) {
      await seedAuditEvent(run, {
        organizationId,
        eventType: "invitation.created",
        entityType: "invitation",
        actorUserId: owner.id,
        payload: { email: `person${index}@northwind.co`, role: "agent" },
        createdAt: hoursAgo(index),
      });
    }

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAuditLog(page, orgSlug);

    await expect(page.getByText("Showing 1–8 of 10")).toBeVisible();
    await expect(page.locator("[data-audit-row]")).toHaveCount(8);

    await page.getByRole("link", { name: "Next page" }).click();
    await page.waitForURL((url) => url.searchParams.get("page") === "2");
    await expect(page.getByText("Showing 9–10 of 10")).toBeVisible();
    await expect(page.locator("[data-audit-row]")).toHaveCount(2);

    await page.goto(`/o/${orgSlug}/audit?page=99`);
    await page.waitForURL((url) => url.searchParams.get("page") === "2");
    await expect(page.getByText("Showing 9–10 of 10")).toBeVisible();
  });

  test("a snapshot neither repeats nor skips rows when an event arrives between pages", async ({
    page,
    request,
  }) => {
    for (let index = 1; index <= 9; index += 1) {
      await seedAuditEvent(run, {
        organizationId,
        eventType: "invitation.created",
        entityType: "invitation",
        actorUserId: owner.id,
        payload: {
          email: `snapshot${index}@northwind.co`,
          role: "agent",
        },
        createdAt: hoursAgo(index),
      });
    }

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAuditLog(page, orgSlug);
    await page.waitForURL((url) => url.searchParams.has("asOf"));
    const boundary = new URL(page.url()).searchParams.get("asOf");
    expect(boundary).toBeTruthy();

    const rows = page.locator("[data-audit-row]");
    await expect(rows).toHaveCount(8);
    await expect(page.getByText("Showing 1–8 of 9")).toBeVisible();
    await expect(
      page.getByText("snapshot8@northwind.co · Agent"),
    ).toBeVisible();
    await expect(page.getByText("snapshot9@northwind.co · Agent")).toHaveCount(
      0,
    );

    // Activity lands after the boundary was pinned.
    await seedAuditEvent(run, {
      organizationId,
      eventType: "invitation.created",
      entityType: "invitation",
      actorUserId: owner.id,
      payload: { email: "arrived-later@northwind.co", role: "agent" },
      createdAt: new Date().toISOString(),
    });

    await page.getByRole("link", { name: "Next page" }).click();
    await page.waitForURL((url) => url.searchParams.get("page") === "2");
    expect(new URL(page.url()).searchParams.get("asOf")).toBe(boundary);

    await expect(rows).toHaveCount(1);
    await expect(
      page.getByText("snapshot9@northwind.co · Agent"),
    ).toBeVisible();
    // Without the boundary snapshot8 would repeat from page 1 and snapshot9
    // would be skipped entirely.
    await expect(page.getByText("snapshot8@northwind.co · Agent")).toHaveCount(
      0,
    );
    await expect(page.getByText("Showing 9–9 of 9")).toBeVisible();

    const refresh = page.getByRole("link", {
      name: "New events available, refresh",
    });
    await expect(refresh).toBeVisible();
    await expect(refresh).toHaveAttribute("href", `/o/${orgSlug}/audit`);
    await refresh.click();

    await expect(
      page.getByText("arrived-later@northwind.co · Agent"),
    ).toBeVisible();
    await expect(page.getByText("Showing 1–8 of 10")).toBeVisible();
    expect(new URL(page.url()).searchParams.get("asOf")).not.toBe(boundary);
    await expect(
      page.getByRole("link", { name: "New events available, refresh" }),
    ).toHaveCount(0);
  });

  test("filters stay applied while a navigation is loading", async ({
    page,
    request,
  }) => {
    for (let index = 1; index <= 4; index += 1) {
      const invitation = index % 2 === 1;
      await seedAuditEvent(run, {
        organizationId,
        eventType: invitation ? "invitation.created" : "membership.removed",
        entityType: invitation ? "invitation" : "membership",
        actorUserId: owner.id,
        payload: invitation
          ? { email: `person${index}@northwind.co`, role: "agent" }
          : { displayName: `Member ${index}` },
        createdAt: hoursAgo(index),
      });
    }

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/audit?type=invitation.created`);
    await page.waitForURL((url) => url.searchParams.has("asOf"));
    await expect(page.locator("[data-audit-row]")).toHaveCount(2);

    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`**/o/${orgSlug}/audit**`, async (route) => {
      if (route.request().resourceType() === "fetch") await held;
      await route.continue();
    });

    await page
      .getByRole("combobox", { name: "Filter by date" })
      .selectOption("7d");

    try {
      // The RSC request is held, yet the header, filters and pager are still
      // the page the reader was looking at.
      await expect(
        page.getByRole("heading", { level: 1, name: "Audit log" }),
      ).toBeVisible();
      await expect(page.locator("[data-audit-filters]")).toBeVisible();
      await expect(
        page.getByRole("combobox", { name: "Filter by event type" }),
      ).toHaveValue("invitation.created");
      await expect(
        page.getByRole("navigation", { name: "Pagination" }),
      ).toBeVisible();
    } finally {
      release();
    }

    await page.waitForURL(
      (url) =>
        url.searchParams.get("range") === "7d" && url.searchParams.has("asOf"),
    );
    await expect(
      page.getByRole("combobox", { name: "Filter by event type" }),
    ).toHaveValue("invitation.created");
    await expect(
      page.getByRole("combobox", { name: "Filter by date" }),
    ).toHaveValue("7d");
    await page.unroute(`**/o/${orgSlug}/audit**`);
  });

  test("an old organisation slug redirects to the canonical one with filters intact", async ({
    page,
    request,
  }) => {
    const oldSlug = `e2e-${run.id}-audit-old`;
    await run.pg.query(
      "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
      [oldSlug, organizationId],
    );
    run.track("organization_slugs", oldSlug);

    await seedAuditEvent(run, {
      organizationId,
      eventType: "membership.removed",
      entityType: "membership",
      actorUserId: owner.id,
      payload: { displayName: "Tom Okafor" },
      createdAt: hoursAgo(2),
    });

    await run.signIn(request, page.context(), owner);
    await page.goto(`/o/${oldSlug}/audit?type=membership.removed&range=7d`);

    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/audit` &&
        url.searchParams.get("type") === "membership.removed" &&
        url.searchParams.get("range") === "7d",
    );
    await expect(page.locator("[data-audit-row]")).toHaveCount(1);
  });

  test("390 keeps the table inside the viewport and filters through the sheet", async ({
    page,
    request,
  }) => {
    await seedAuditEvent(run, {
      organizationId,
      eventType: "invitation.created",
      entityType: "invitation",
      actorUserId: owner.id,
      payload: { email: "tom.okafor@northwind.co", role: "agent" },
      createdAt: hoursAgo(2),
    });
    await seedAuditEvent(run, {
      organizationId,
      eventType: "membership.removed",
      entityType: "membership",
      actorUserId: owner.id,
      payload: { displayName: "Tom Okafor" },
      createdAt: hoursAgo(3),
    });

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 390, height: 844 });
    await openAuditLog(page, orgSlug);

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);

    await page.getByRole("button", { name: "Filters" }).click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await expect(sheet).toBeVisible();
    const eventTypeGroup = sheet.getByRole("group", { name: "Event type" });
    const removed = eventTypeGroup.getByRole("link", {
      name: "Member removed",
      exact: true,
    });
    await expect(removed).toHaveAttribute(
      "href",
      `/o/${orgSlug}/audit?type=membership.removed`,
    );
    await removed.click();
    await page.waitForURL(
      (url) => url.searchParams.get("type") === "membership.removed",
    );
    await expect(sheet).toBeHidden();
    await expect(page.locator("[data-audit-row]")).toHaveCount(1);

    await expectNoBlockingAxe(page);
  });

  test("an agent sees the disabled nav entry and P-23 on a direct visit", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);

    const nav = page.getByRole("navigation", { name: "Staff navigation" });
    const auditButton = nav.getByRole("button", {
      name: "Audit log",
      exact: true,
    });
    await expect(auditButton).toHaveAttribute("aria-disabled", "true");
    const reasonId = await auditButton.getAttribute("aria-describedby");
    expect(reasonId).toBeTruthy();
    await expect(page.locator(`#${reasonId}`)).toContainText(
      "Only owners and admins can read the audit log.",
    );

    const response = await openAuditLog(page, orgSlug);
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Only owners and admins can read the audit log",
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        `You are an agent in ${orgName}. The audit log belongs to owners and admins. You can still work the queue.`,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Back to queue" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets`);
    await expect(
      page.getByText("Ask an owner or admin to check the log."),
    ).toBeVisible();
  });

  test("a customer gets P-23 on a direct audit visit", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    const response = await page.goto(`/o/${orgSlug}/audit`);

    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Only staff can use this screen",
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        `You are a customer in ${orgName}. This screen belongs to owners, admins and agents. Your requests are still available.`,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Back to your requests" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets`);
  });

  test("the customer P-11 shows only allowlisted event lines and public messages", async ({
    page,
    request,
  }) => {
    const ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Where is my refund?",
      status: "open",
    });
    await run.seedMessage({
      ticketId,
      authorUserId: customer.id,
      visibility: "public",
      body: "Here is the public story.",
    });
    await run.seedMessage({
      ticketId,
      authorUserId: owner.id,
      visibility: "internal",
      body: "Internal staff-only reasoning.",
    });

    const base = Date.parse(hoursAgo(3));
    const at = (seconds: number) =>
      new Date(base + seconds * 1000).toISOString();
    await seedAuditEvent(run, {
      organizationId,
      ticketId,
      eventType: "ticket.created",
      entityType: "ticket",
      entityId: ticketId,
      actorUserId: customer.id,
      payload: { number: 1, status: "open" },
      createdAt: at(1),
    });
    await seedAuditEvent(run, {
      organizationId,
      ticketId,
      eventType: "ticket.status_changed",
      entityType: "ticket",
      entityId: ticketId,
      actorUserId: owner.id,
      payload: { from_status: "open", to_status: "resolved" },
      createdAt: at(2),
    });
    await seedAuditEvent(run, {
      organizationId,
      ticketId,
      eventType: "ticket.assigned",
      entityType: "ticket",
      entityId: ticketId,
      actorUserId: owner.id,
      payload: {
        from_assignee_user_id: null,
        to_assignee_user_id: agent.id,
      },
      createdAt: at(3),
    });
    await seedAuditEvent(run, {
      organizationId,
      ticketId,
      eventType: "ticket.priority_changed",
      entityType: "ticket",
      entityId: ticketId,
      actorUserId: owner.id,
      payload: { from_priority: "low", to_priority: "urgent" },
      createdAt: at(4),
    });
    await seedAuditEvent(run, {
      organizationId,
      eventType: "membership.role_changed",
      entityType: "membership",
      actorUserId: owner.id,
      payload: { displayName: "Tom Okafor" },
      createdAt: at(5),
    });

    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    const response = await page.goto(`/o/${orgSlug}/tickets/1`);

    expect(response?.status()).toBe(200);
    await expect(page.locator("[data-history-event]")).toHaveCount(2);

    const created = page.locator('[data-history-event="ticket.created"]');
    await expect(created).toContainText("Cara Customer");
    await expect(created).toContainText("created the request");

    const status = page.locator('[data-history-event="ticket.status_changed"]');
    await expect(status).toContainText("Omar Owner");
    await expect(status).toContainText(
      "changed the status from Open to Resolved",
    );

    await expect(page.getByText("Here is the public story.")).toBeVisible();
    await expect(page.getByText("Internal staff-only reasoning.")).toHaveCount(
      0,
    );
    await expect(page.getByText("assigned the ticket")).toHaveCount(0);
    await expect(page.getByText("Abe Agent")).toHaveCount(0);
    await expect(page.getByText("changed the priority")).toHaveCount(0);
    await expect(page.getByText("Changed a member's role")).toHaveCount(0);
    await expect(
      page.getByText("Your request could not be loaded"),
    ).toHaveCount(0);
    await expectNoBlockingAxe(page);
  });

  test("the staff P-10 shows the full event lines beside internal notes", async ({
    page,
    request,
  }) => {
    const ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Full staff history",
      status: "open",
    });
    await run.seedMessage({
      ticketId,
      authorUserId: customer.id,
      visibility: "public",
      body: "A public opener.",
    });
    await run.seedMessage({
      ticketId,
      authorUserId: owner.id,
      visibility: "internal",
      body: "An internal observation.",
    });

    const base = Date.parse(hoursAgo(3));
    const at = (seconds: number) =>
      new Date(base + seconds * 1000).toISOString();
    await seedAuditEvent(run, {
      organizationId,
      ticketId,
      eventType: "ticket.created",
      entityType: "ticket",
      entityId: ticketId,
      actorUserId: customer.id,
      payload: { number: 1, status: "open" },
      createdAt: at(1),
    });
    await seedAuditEvent(run, {
      organizationId,
      ticketId,
      eventType: "ticket.status_changed",
      entityType: "ticket",
      entityId: ticketId,
      actorUserId: owner.id,
      payload: { from_status: "open", to_status: "resolved" },
      createdAt: at(2),
    });
    await seedAuditEvent(run, {
      organizationId,
      ticketId,
      eventType: "ticket.assigned",
      entityType: "ticket",
      entityId: ticketId,
      actorUserId: owner.id,
      payload: {
        from_assignee_user_id: null,
        to_assignee_user_id: agent.id,
      },
      createdAt: at(3),
    });
    await seedAuditEvent(run, {
      organizationId,
      ticketId,
      eventType: "ticket.priority_changed",
      entityType: "ticket",
      entityId: ticketId,
      actorUserId: owner.id,
      payload: { from_priority: "low", to_priority: "urgent" },
      createdAt: at(4),
    });

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    await expect(page.locator("[data-history-event]")).toHaveCount(4);
    await expect(page.getByText("created the ticket")).toBeVisible();
    await expect(
      page.getByText("changed the status from Open to Resolved"),
    ).toBeVisible();
    await expect(
      page.getByText("assigned the ticket to Abe Agent"),
    ).toBeVisible();
    await expect(
      page.getByText("changed the priority from Low to Urgent"),
    ).toBeVisible();
    await expect(page.getByText("An internal observation.")).toBeVisible();
    await expectNoBlockingAxe(page);
  });

  test("a long thread merges events in order and holds older events until their page loads", async ({
    page,
    request,
  }) => {
    const ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Long merged thread",
      status: "open",
    });
    const baseIso = hoursAgo(6);
    await seedThreadMessages({
      run,
      organizationId,
      ticketId,
      authorId: customer.id,
      bodies: Array.from({ length: 60 }, (_, index) => `Reply ${index + 1}.`),
      baseIso,
    });

    const at = (offsetMs: number) =>
      new Date(Date.parse(baseIso) + offsetMs).toISOString();
    await seedAuditEvent(run, {
      organizationId,
      ticketId,
      eventType: "ticket.status_changed",
      entityType: "ticket",
      entityId: ticketId,
      actorUserId: owner.id,
      payload: { from_status: "open", to_status: "in_progress" },
      createdAt: at(-10_000),
    });
    await seedAuditEvent(run, {
      organizationId,
      ticketId,
      eventType: "ticket.priority_changed",
      entityType: "ticket",
      entityId: ticketId,
      actorUserId: owner.id,
      payload: { from_priority: "normal", to_priority: "high" },
      createdAt: at(9_500),
    });
    await seedAuditEvent(run, {
      organizationId,
      ticketId,
      eventType: "ticket.assigned",
      entityType: "ticket",
      entityId: ticketId,
      actorUserId: owner.id,
      payload: {
        from_assignee_user_id: null,
        to_assignee_user_id: agent.id,
      },
      createdAt: at(54_500),
    });

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await waitForPageHydration(page);

    // Newest 50 messages only: the event after message 55 is inside the
    // window, the events before message 11 are not.
    await expect(page.locator("[data-message-entry]")).toHaveCount(50);
    await expect(page.locator("[data-history-event]")).toHaveCount(1);
    await expect(
      page.locator('[data-history-event="ticket.assigned"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-history-event="ticket.priority_changed"]'),
    ).toHaveCount(0);

    let sequence = await page
      .locator("#staff-thread-list > li")
      .evaluateAll((items) =>
        items.map(
          (item) =>
            item.getAttribute("data-history-event") ??
            item.querySelector("p")?.textContent ??
            "",
        ),
      );
    expect(sequence.indexOf("Reply 55.")).toBeLessThan(
      sequence.indexOf("ticket.assigned"),
    );
    expect(sequence.indexOf("ticket.assigned")).toBeLessThan(
      sequence.indexOf("Reply 56."),
    );

    await page.getByRole("button", { name: "Load earlier messages" }).click();
    await expect(page.locator("[data-message-entry]")).toHaveCount(60);
    await expect(page.locator("[data-history-event]")).toHaveCount(3);
    await expect(
      page.locator('[data-history-event="ticket.status_changed"]'),
    ).toBeFocused();

    sequence = await page
      .locator("#staff-thread-list > li")
      .evaluateAll((items) =>
        items.map(
          (item) =>
            item.getAttribute("data-history-event") ??
            item.querySelector("p")?.textContent ??
            "",
        ),
      );
    expect(sequence[0]).toBe("ticket.status_changed");
    const priorityIndex = sequence.indexOf("ticket.priority_changed");
    expect(sequence.indexOf("Reply 10.")).toBeLessThan(priorityIndex);
    expect(priorityIndex).toBeLessThan(sequence.indexOf("Reply 11."));

    // The same thread as the customer: only the allowlisted status event, no
    // priority or assignment lines and no assignee name.
    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await waitForPageHydration(page);
    await expect(page.locator("[data-history-event]")).toHaveCount(0);
    await page.getByRole("button", { name: "Load earlier replies" }).click();
    await expect(page.locator("[data-history-event]")).toHaveCount(1);
    await expect(
      page.locator('[data-history-event="ticket.status_changed"]'),
    ).toBeVisible();
    await expect(page.getByText("changed the priority")).toHaveCount(0);
    await expect(page.getByText("assigned the ticket")).toHaveCount(0);
    await expect(page.getByText("Abe Agent")).toHaveCount(0);
    await expectNoBlockingAxe(page);
  });

  test("the phone P-11 latest-five window counts merged entries and focuses the oldest", async ({
    page,
    request,
  }) => {
    const ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Merged phone window",
      status: "open",
    });
    const baseIso = hoursAgo(4);
    await seedThreadMessages({
      run,
      organizationId,
      ticketId,
      authorId: customer.id,
      bodies: ["Reply one.", "Reply two.", "Reply three."],
      baseIso,
      stepMs: 2000,
    });
    const at = (offsetMs: number) =>
      new Date(Date.parse(baseIso) + offsetMs).toISOString();
    for (const offset of [500, 2500, 4500]) {
      await seedAuditEvent(run, {
        organizationId,
        ticketId,
        eventType: "ticket.status_changed",
        entityType: "ticket",
        entityId: ticketId,
        actorUserId: owner.id,
        payload: { from_status: "open", to_status: "resolved" },
        createdAt: at(offset),
      });
    }

    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    // Three messages alone would not open the window; six merged entries do.
    const loadEarlier = page.getByRole("button", {
      name: "Load earlier replies",
    });
    await expect(loadEarlier).toBeVisible();
    await expect(loadEarlier).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("[data-history-event]")).toHaveCount(3);

    const oldest = page.locator("[data-message-entry]").first();
    await expect(oldest).toBeHidden();
    await waitForPageHydration(page);
    await loadEarlier.click();
    await expect(oldest).toBeVisible();
    await expect(loadEarlier).toHaveCount(0);
    await expect(oldest).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await expectNoBlockingAxe(page);
  });
});
