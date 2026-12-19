import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box } from "@/tests/support/geometry";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

const UPDATED_BASE = Date.UTC(2026, 11, 10, 9, 0, 0);

// Distinct, descending updated_at per ticket number so the queue preview order
// is the number order and never depends on insert timing.
function updatedAt(number: number): string {
  return new Date(UPDATED_BASE - number * 60_000).toISOString();
}

test.describe("P-16 dashboard journey", () => {
  let run: Run;
  let owner: E2eUser;
  let admin: E2eUser;
  let agent: E2eUser;
  let customer: E2eUser;
  let otherStaff: E2eUser;
  let outsider: E2eUser;
  let orgSlug: string;
  let organizationId: string;
  let otherSlug: string;
  let otherOrganizationId: string;
  let emptySlug: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    const runId = run.id;

    owner = await run.createUser("dash-owner", "Dana Owner");
    admin = await run.createUser("dash-admin", "Ari Admin");
    agent = await run.createUser("dash-agent", "Ada Agent");
    customer = await run.createUser("dash-customer", "Cara Customer");
    otherStaff = await run.createUser("dash-other", "Otto Other");
    outsider = await run.createUser("dash-outsider", "Ola Outsider");

    orgSlug = `e2e-${runId}-dash`;
    organizationId = await run.seedOrganization({
      name: `E2E ${runId} Dashboard`,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: admin.id, role: "admin" },
        { userId: agent.id, role: "agent" },
        { userId: customer.id, role: "customer" },
        { userId: otherStaff.id, role: "agent" },
      ],
    });

    otherSlug = `e2e-${runId}-dash-other`;
    otherOrganizationId = await run.seedOrganization({
      name: `E2E ${runId} Dashboard Other`,
      slug: otherSlug,
      members: [
        { userId: agent.id, role: "agent" },
        { userId: customer.id, role: "customer" },
      ],
    });

    emptySlug = `e2e-${runId}-dash-empty`;
    await run.seedOrganization({
      name: `E2E ${runId} Dashboard Empty`,
      slug: emptySlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: agent.id, role: "agent" },
      ],
    });

    const specs: Array<{
      status:
        "open" | "in_progress" | "waiting_for_customer" | "resolved" | "closed";
      priority: "low" | "normal" | "high" | "urgent";
      assignee?: E2eUser;
    }> = [
      { status: "open", priority: "urgent", assignee: agent },
      { status: "in_progress", priority: "high", assignee: agent },
      { status: "waiting_for_customer", priority: "normal", assignee: agent },
      { status: "resolved", priority: "low", assignee: agent },
      { status: "closed", priority: "urgent", assignee: agent },
      { status: "open", priority: "normal", assignee: agent },
      { status: "in_progress", priority: "high", assignee: agent },
      { status: "open", priority: "low" },
      { status: "in_progress", priority: "normal" },
      { status: "closed", priority: "urgent" },
      { status: "resolved", priority: "high", assignee: otherStaff },
      { status: "waiting_for_customer", priority: "normal" },
      { status: "resolved", priority: "low" },
    ];

    for (const [index, spec] of specs.entries()) {
      const number = index + 1;
      await run.seedTicket({
        organizationId,
        number,
        customerUserId: customer.id,
        subject: `A request ${number}`,
        status: spec.status,
        priority: spec.priority,
        assigneeUserId: spec.assignee?.id,
        updatedAt: updatedAt(number),
      });
    }

    // Org B's rows exist to prove absence, including a viewer-assigned and an
    // unassigned row: a missing organisation predicate would shift every count.
    await run.seedTicket({
      organizationId: otherOrganizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "B tenant secret request one",
      status: "closed",
      priority: "urgent",
      assigneeUserId: agent.id,
      updatedAt: updatedAt(1),
    });
    await run.seedTicket({
      organizationId: otherOrganizationId,
      number: 2,
      customerUserId: customer.id,
      subject: "B tenant secret request two",
      status: "open",
      priority: "urgent",
      updatedAt: updatedAt(2),
    });
  });

  test("staff land on P-16 with eleven canonical counts and both queue previews", async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}`);

    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();
    await expect(page.getByText("13 tickets", { exact: true })).toBeVisible();

    // Cross-tenant rows never reach the active tenant's counts or queues.
    await expect(page.getByText("B tenant secret request one")).toHaveCount(0);
    await expect(page.getByText("B tenant secret request two")).toHaveCount(0);

    const counts = page.getByRole("region", { name: "Counts" });
    await expect(counts).toBeVisible();
    for (const heading of ["By status", "By priority", "By assignee"]) {
      await expect(
        counts.getByRole("heading", { level: 2, name: heading }),
      ).toBeVisible();
    }

    const expected = [
      ["?status=open", 3, "Open"],
      ["?status=in_progress", 3, "In progress"],
      ["?status=waiting_for_customer", 2, "Waiting for customer"],
      ["?status=resolved", 3, "Resolved"],
      ["?status=closed", 2, "Closed"],
      ["?priority=urgent", 3, "Urgent"],
      ["?priority=high", 3, "High"],
      ["?priority=normal", 4, "Normal"],
      ["?priority=low", 3, "Low"],
      [`?assignee=${agent.id}`, 7, "Assigned to you"],
      ["?assignee=unassigned", 5, "Unassigned"],
    ] as const;

    for (const [suffix, count, label] of expected) {
      const card = page.locator(
        `[data-stat-card][href="/o/${orgSlug}/tickets${suffix}"]`,
      );
      await expect(card, `${label} card`).toHaveCount(1);
      await expect(card).toContainText(label);
      await expect(card).toContainText("of 13 tickets");
      expect(
        await card.evaluate(
          (element) => element.firstElementChild?.textContent,
        ),
      ).toBe(String(count));
    }

    const cardHrefs = await page
      .locator("[data-stat-card]")
      .evaluateAll((cards) => cards.map((card) => card.getAttribute("href")));
    expect(cardHrefs).toEqual(
      expected.map(([suffix]) => `/o/${orgSlug}/tickets${suffix}`),
    );

    // Both panels preview six and five newest rows in updated_at order; rows
    // carry `from` so P-10's back link restores the canonical filter.
    const yourWork = page.getByRole("region", { name: "Your work" });
    const unassigned = page.getByRole("region", { name: "Unassigned" });
    const assignedRows = yourWork.locator("li a");
    const unassignedRows = unassigned.locator("li a");

    await expect(assignedRows).toHaveCount(6);
    await expect(unassignedRows).toHaveCount(5);
    for (const [index, subject] of [
      "A request 1",
      "A request 2",
      "A request 3",
      "A request 4",
      "A request 5",
      "A request 6",
    ].entries()) {
      await expect(assignedRows.nth(index)).toContainText(subject);
    }
    for (const [index, subject] of [
      "A request 8",
      "A request 9",
      "A request 10",
      "A request 12",
      "A request 13",
    ].entries()) {
      await expect(unassignedRows.nth(index)).toContainText(subject);
    }
    await expect(
      yourWork.getByRole("link", { name: "View queue, assigned to you" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets?assignee=${agent.id}`);
    await expect(
      unassigned.getByRole("link", { name: "View queue, unassigned" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets?assignee=unassigned`);

    const firstRowHref = await assignedRows
      .first()
      .evaluate((element) => element.getAttribute("href"));
    expect(firstRowHref).not.toBeNull();
    const rowAddress = new URL(firstRowHref ?? "", "http://localhost");
    expect(rowAddress.pathname).toBe(`/o/${orgSlug}/tickets/1`);
    expect(rowAddress.searchParams.get("from")).toBe(
      `/o/${orgSlug}/tickets?assignee=${agent.id}`,
    );

    await expectNoBlockingAxe(page);

    // Every card is a real link into P-08 carrying its own filter and total.
    for (const [suffix, total] of [
      ["?status=open", "3 tickets"],
      ["?priority=urgent", "3 tickets"],
      ["?assignee=unassigned", "5 tickets"],
    ] as const) {
      await page
        .locator(`[data-stat-card][href="/o/${orgSlug}/tickets${suffix}"]`)
        .click();
      await page.waitForURL(`**/o/${orgSlug}/tickets${suffix}`);
      await expect(page.getByText(total, { exact: true })).toBeVisible();
      await page.goBack();
      await expect(
        page.getByRole("heading", { level: 1, name: "Dashboard" }),
      ).toBeVisible();
    }

    // 390: one stacked count column above the panels, three rows per panel,
    // no horizontal overflow, a working View queue link and a working drawer.
    await page.setViewportSize({ width: 390, height: 844 });
    const cards = page.locator("[data-stat-card]");
    const firstCard = await box(cards.first());
    const secondCard = await box(cards.nth(1));
    expect(Math.round(firstCard.x)).toBe(Math.round(secondCard.x));
    expect(secondCard.y).toBeGreaterThan(firstCard.y + firstCard.height - 1);

    const countsBox = await box(page.getByRole("region", { name: "Counts" }));
    const queuesBox = await box(page.getByRole("region", { name: "Queues" }));
    expect(queuesBox.y).toBeGreaterThan(countsBox.y + countsBox.height - 1);

    await expect(assignedRows.nth(2)).toBeVisible();
    await expect(assignedRows.nth(3)).toBeHidden();
    await expect(unassignedRows.nth(2)).toBeVisible();
    await expect(unassignedRows.nth(3)).toBeHidden();

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);

    await yourWork
      .getByRole("link", { name: "View queue, assigned to you" })
      .click();
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/tickets` &&
        url.searchParams.get("assignee") === agent.id,
    );
    await page.goBack();
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();

    const menu = page.getByRole("button", { name: "Open navigation" });
    await menu.focus();
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: "Navigation" });
    await expect(sheet).toBeVisible();
    await expect(
      sheet.getByRole("link", { name: "Dashboard", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(menu).toBeFocused();
  });

  test("owner, admin and agent all land on P-16", async ({ page, request }) => {
    test.setTimeout(60_000);
    for (const staff of [owner, admin, agent]) {
      await run.signIn(request, page.context(), staff);
      await page.goto(`/o/${orgSlug}`);
      await expect(
        page.getByRole("heading", { level: 1, name: "Dashboard" }),
      ).toBeVisible();
      await expect(page.getByText("13 tickets", { exact: true })).toBeVisible();
    }
  });

  test("zero tickets is one panel with the role's invite action", async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    await run.signIn(request, page.context(), owner);
    await page.goto(`/o/${emptySlug}`);

    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();
    await expect(page.getByText("0 tickets", { exact: true })).toBeVisible();
    const panel = page.getByRole("region", { name: "Ticket counts" });
    await expect(panel).toBeVisible();
    await expect(panel.getByText("No tickets yet")).toBeVisible();
    await expect(
      panel.getByText(
        "When a customer writes in, their request appears here and in the queue.",
      ),
    ).toBeVisible();
    await expect(
      panel.getByRole("link", { name: "Invite a customer" }),
    ).toHaveAttribute("href", `/o/${emptySlug}/invitations`);
    await expect(
      page.getByRole("region", { name: "Counts", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Queues", exact: true }),
    ).toHaveCount(0);
    await expectNoBlockingAxe(page);

    await run.signIn(request, page.context(), agent);
    await page.reload();
    const agentPanel = page.getByRole("region", { name: "Ticket counts" });
    await expect(
      agentPanel.getByRole("button", { name: "Invite a customer" }),
    ).toHaveAttribute("aria-disabled", "true");
    await expect(
      agentPanel.getByText("Only owners and admins can invite customers."),
    ).toBeVisible();
    await expect(
      agentPanel.getByRole("link", { name: "Invite a customer" }),
    ).toHaveCount(0);
  });

  test("customers redirect to P-09, non-members get P-21 and an old slug canonicalises", async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}`);
    await page.waitForURL(`**/o/${orgSlug}/tickets`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Your requests" }),
    ).toBeVisible();

    await run.signIn(request, page.context(), outsider);
    await page.goto(`/o/${orgSlug}`);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "This page does not exist",
      }),
    ).toBeVisible();

    await page.goto(`/o/e2e-${run.id}-unknown`);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "This page does not exist",
      }),
    ).toBeVisible();

    const alias = `e2e-${run.id}-dash-old`;
    await run.pg.query(
      "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
      [alias, organizationId],
    );
    run.track("organization_slugs", alias);

    await run.signIn(request, page.context(), owner);
    await page.goto(`/o/${alias}`);
    await page.waitForURL(`**/o/${orgSlug}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();
  });

  test("stale counts warn, refresh behind a pending control and never zero", async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}`);

    const freshness = page.locator(
      '[data-counts-freshness][data-counts-ready="true"]',
    );
    await expect(freshness).toBeVisible();

    // The warning's live region exists empty from the start. Mark the node so
    // the reveal below can prove React updated it instead of inserting one.
    const staleLive = page.locator("[data-stale-counts-live]");
    await expect(staleLive).toHaveAttribute("role", "status");
    await expect(staleLive).toHaveText("");
    await staleLive.evaluate((element) => {
      (element as HTMLElement & { __persisted?: boolean }).__persisted = true;
    });

    await run.seedTicket({
      organizationId,
      number: 14,
      customerUserId: customer.id,
      subject: "A request 14",
      status: "open",
      priority: "normal",
      updatedAt: updatedAt(0),
    });

    const checkResponse = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === `/o/${orgSlug}`,
    );
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await checkResponse;

    await expect(page.getByText(/^Updated \d{2}:\d{2}$/)).toBeVisible();
    await expect(
      page.getByText(
        "A teammate changed tickets since this page loaded. These counts may be out of date.",
      ),
    ).toBeVisible();
    await expect(staleLive).toContainText(
      "A teammate changed tickets since this page loaded.",
    );
    expect(
      await staleLive.evaluate(
        (element) =>
          (element as HTMLElement & { __persisted?: boolean }).__persisted ===
          true,
      ),
    ).toBe(true);
    const time = page.locator("[data-counts-freshness] time").first();
    await expect(time).toHaveAttribute(
      "datetime",
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );

    // Hold the RSC refresh: the counts stay rendered and the control is busy.
    let releaseRefresh!: () => void;
    const refreshGate = new Promise<void>((resolve) => {
      releaseRefresh = resolve;
    });
    await page.route(
      (url) => url.pathname === `/o/${orgSlug}`,
      async (route) => {
        if (route.request().method() === "GET") await refreshGate;
        await route.continue();
      },
    );

    const refreshButton = page.getByRole("button", {
      name: "Refresh counts",
    });
    await refreshButton.click();
    await expect(refreshButton).toHaveAttribute("aria-disabled", "true");
    await expect(refreshButton).toHaveAttribute("aria-busy", "true");
    await expect(page.getByText("13 tickets", { exact: true })).toBeVisible();

    releaseRefresh();
    await expect(page.getByText("14 tickets", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByText(
        "A teammate changed tickets since this page loaded. These counts may be out of date.",
      ),
    ).toHaveCount(0);
    await expect(page.locator("[data-stat-card]").first()).toBeFocused();
    await expect(page.locator("[data-counts-announcer]")).toHaveText(
      "Counts refreshed",
    );
    await expectNoBlockingAxe(page);
  });

  test("the staff queue shares the freshness notice and updates its header count", async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    await run.signIn(request, page.context(), agent);
    await page.goto(`/o/${orgSlug}/tickets`);

    await expect(
      page.locator('[data-counts-freshness][data-counts-ready="true"]'),
    ).toHaveCount(1);
    await expect(page.getByText("13 tickets", { exact: true })).toBeVisible();

    await run.seedTicket({
      organizationId,
      number: 14,
      customerUserId: customer.id,
      subject: "A request 14",
      status: "open",
      priority: "normal",
      updatedAt: updatedAt(0),
    });

    const checkResponse = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === `/o/${orgSlug}/tickets`,
    );
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await checkResponse;

    await expect(
      page.getByText(
        "A teammate changed tickets since this page loaded. These counts may be out of date.",
      ),
    ).toBeVisible();
    await page.getByRole("button", { name: "Refresh counts" }).click();
    await expect(page.getByText("14 tickets", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByRole("searchbox", { name: "Search tickets" }),
    ).toBeFocused();
    await expect(
      page.getByText(
        "A teammate changed tickets since this page loaded. These counts may be out of date.",
      ),
    ).toHaveCount(0);
    await expect(page.locator("[data-counts-announcer]")).toHaveText(
      "Counts refreshed",
    );
  });

  test("navigation marks the exact screen: dashboard only at the root, queue on subpaths", async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    await run.signIn(request, page.context(), agent);
    const nav = page.getByRole("navigation", { name: "Staff navigation" });
    const dashboard = nav.getByRole("link", {
      name: "Dashboard",
      exact: true,
    });
    const queue = nav.getByRole("link", { name: "Queue", exact: true });

    await page.goto(`/o/${orgSlug}`);
    await expect(dashboard).toHaveAttribute("aria-current", "page");
    await expect(queue).not.toHaveAttribute("aria-current", "page");
    await expect(dashboard).toHaveAttribute("href", `/o/${orgSlug}`);

    await page.goto(`/o/${orgSlug}/tickets`);
    await expect(queue).toHaveAttribute("aria-current", "page");
    await expect(dashboard).not.toHaveAttribute("aria-current", "page");

    await page.goto(`/o/${orgSlug}/tickets/1`);
    await expect(queue).toHaveAttribute("aria-current", "page");
    await expect(dashboard).not.toHaveAttribute("aria-current", "page");
  });

  test("834 is a smoke width and the light reading scans clean", async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 834, height: 900 });
    await page.goto(`/o/${orgSlug}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();
    await expectNoBlockingAxe(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => localStorage.setItem("theme", "light"));
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/light/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();
    await expectNoBlockingAxe(page);
  });
});
