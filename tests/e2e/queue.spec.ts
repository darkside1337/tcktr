import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box } from "@/tests/support/geometry";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

test.describe("P-08 staff queue", () => {
  let run: Run;
  let staff: E2eUser;
  let customer: E2eUser;
  let outsider: E2eUser;
  let orgSlug: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    const runId = run.id;

    staff = await run.createUser("queue-staff", "Queue Staff");
    customer = await run.createUser("queue-customer", "Queue Customer");
    outsider = await run.createUser("queue-outsider", "Queue Outsider");

    orgSlug = `e2e-${runId}-queue`;
    organizationId = await run.seedOrganization({
      name: `E2E ${runId} Queue`,
      slug: orgSlug,
      members: [
        { userId: staff.id, role: "owner" },
        { userId: customer.id, role: "customer" },
      ],
    });
  });

  test("renders the whole staff queue against the real empty query", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 1440, height: 900 });
    const response = await page.goto(`/o/${orgSlug}/tickets`);

    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { level: 1, name: "Queue" }),
    ).toBeVisible();
    await expect(page.getByText("0 tickets")).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Staff navigation" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Queue", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      page.getByRole("searchbox", { name: "Search tickets" }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Filter by status" }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Filter by priority" }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Filter by assignee" }),
    ).toBeVisible();
    const pager = page.getByRole("navigation", { name: "Pagination" });
    await expect(pager).toBeVisible();
    // A disabled pager is not a set of anchors, so assistive-tech activation
    // cannot follow a stale href past the last page.
    await expect(pager.locator("a[href]")).toHaveCount(0);
    await expect(page.getByText("No tickets yet")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Invite a customer" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/invitations`);
    await expect(page.getByText("No tickets match")).toHaveCount(0);

    // Shell geometry from UI-REFERENCE §4: header 56, rail 200, 1176 content
    // with 32px gutters, 36px controls and a 56px foot band.
    const headerBox = await box(page.locator("header"));
    expect(Math.round(headerBox.height)).toBe(56);
    const railBox = await box(page.locator("aside"));
    expect(Math.round(railBox.width)).toBe(200);
    const panelBox = await box(
      page.locator('section[aria-labelledby="queue-heading"]'),
    );
    expect(Math.round(panelBox.width)).toBe(1176);
    const searchBox = await box(
      page.getByRole("searchbox", { name: "Search tickets" }),
    );
    expect(Math.round(searchBox.height)).toBe(36);
    const footBox = await box(
      page.getByRole("navigation", { name: "Pagination" }).locator(".."),
    );
    expect(Math.round(footBox.height)).toBe(56);

    // The bell is drawn, carries no placeholder number, and is live: S-09
    // replaced the disabled reason with the real panel and its count.
    const bell = page.getByRole("button", { name: /^Notifications/ });
    await expect(bell).toBeVisible();
    await expect(bell).toHaveAccessibleName("Notifications, no unread alerts");
    await expect(bell).not.toHaveAttribute("aria-disabled", "true");
    await expect(bell).not.toHaveAttribute(
      "aria-describedby",
      "notifications-reason",
    );

    await expectNoBlockingAxe(page);
  });

  test("the queue controls are live and the rail placeholders stay described", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.goto(`/o/${orgSlug}/tickets`);

    const search = page.getByRole("searchbox", { name: "Search tickets" });
    await expect(search).not.toHaveAttribute("readonly", "");
    await expect(search).not.toHaveAttribute("aria-disabled", "true");

    for (const name of [
      "Filter by status",
      "Filter by priority",
      "Filter by assignee",
    ]) {
      const control = page.getByRole("combobox", { name });
      await expect(control).toBeEnabled();
      await expect(control).not.toHaveAttribute("aria-disabled", "true");
    }

    // The invite action and the Invitations/Members/Settings entries are live;
    // every unbuilt destination stays visible and described.
    await expect(
      page.getByRole("link", { name: "Invite a customer" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/invitations`);
    await expect(
      page.getByRole("link", { name: "Invitations", exact: true }),
    ).toHaveAttribute("href", `/o/${orgSlug}/invitations`);

    // Members is a live staff link; the unbuilt destinations stay described.
    const membersLink = page.getByRole("link", {
      name: "Members",
      exact: true,
    });
    await expect(membersLink).toHaveAttribute("href", `/o/${orgSlug}/members`);
    await expect(membersLink).not.toHaveAttribute("aria-disabled", "true");
    await expect(
      page.getByRole("button", { name: "Members", exact: true }),
    ).toHaveCount(0);

    // P-16 makes Dashboard a live landing for every staff role; S-10 makes
    // the audit log a live owner/admin link.
    await expect(
      page.getByRole("link", { name: "Dashboard", exact: true }),
    ).toHaveAttribute("href", `/o/${orgSlug}`);
    await expect(
      page.getByRole("link", { name: "Audit log", exact: true }),
    ).toHaveAttribute("href", `/o/${orgSlug}/audit`);

    // Settings is no longer a placeholder: an owner gets a live link.
    await expect(
      page.getByRole("link", { name: "Settings", exact: true }),
    ).toHaveAttribute("href", `/o/${orgSlug}/settings`);
  });

  test("no matches keeps the filters visible and offers clear filters", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.goto(`/o/${orgSlug}/tickets?q=zzz`);

    await expect(
      page.getByText("No tickets match these filters"),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Filter by status" }),
    ).toBeVisible();
    const clear = page.getByRole("link", { name: "Clear filters" });
    await expect(clear).toBeVisible();

    // Clear filters is a client-side Link; the search must still follow the
    // address rather than keep the submitted term in its DOM value.
    await clear.click();
    await page.waitForURL(
      (url) => url.pathname === `/o/${orgSlug}/tickets` && url.search === "",
    );
    await expect(
      page.getByRole("searchbox", { name: "Search tickets" }),
    ).toHaveValue("");
  });

  test("a numeric search beyond int4 stays a subject search", async ({
    page,
    request,
  }) => {
    await run.seedTicket({
      organizationId,
      number: 8,
      customerUserId: customer.id,
      subject: "Callback 2147483648 requested",
    });

    await run.signIn(request, page.context(), staff);
    await page.goto(`/o/${orgSlug}/tickets?q=2147483648`);
    await expect(page.getByText("Callback 2147483648 requested")).toBeVisible();

    // The same digits as a TCK- number are out of range, so they match no row
    // instead of failing the queue with an int4 overflow.
    await page.goto(`/o/${orgSlug}/tickets?q=TCK-2147483648`);
    await expect(
      page.getByText("No tickets match these filters"),
    ).toBeVisible();
  });

  test("filters combine, reset the page and preserve the unrelated filter", async ({
    page,
    request,
  }) => {
    for (let number = 1; number <= 11; number += 1) {
      await run.seedTicket({
        organizationId,
        number,
        customerUserId: customer.id,
        subject: `Open request ${number}`,
        status: "open",
        priority: number === 11 ? "high" : "normal",
      });
    }

    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets?status=open&page=2`);

    const status = page.getByRole("combobox", { name: "Filter by status" });
    const priority = page.getByRole("combobox", { name: "Filter by priority" });
    await expect(status).toHaveValue("open");
    // Start on page 2 so the reset below is observable.
    await expect(
      page
        .getByRole("navigation", { name: "Pagination" })
        .locator('[aria-current="page"]'),
    ).toHaveText("2");

    await priority.selectOption("high");
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/tickets` &&
        url.search === "?status=open&priority=high",
    );

    // The status filter survived, the page reset, and the new filter applies.
    await expect(status).toHaveValue("open");
    await expect(priority).toHaveValue("high");
    await expect(page.getByText("Open request 11")).toBeVisible();

    await status.selectOption("");
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/tickets` &&
        url.search === "?priority=high",
    );

    await expect(status).toHaveValue("");
    await expect(priority).toHaveValue("high");
  });

  test("a suspended or former assignee stays selected and survives other filters", async ({
    page,
    request,
  }) => {
    const former = await run.createUser("queue-former", "Former Agent");
    await run.seedMembership(organizationId, {
      userId: former.id,
      role: "agent",
      status: "suspended",
    });

    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets?assignee=${former.id}`);

    const assignee = page.getByRole("combobox", { name: "Filter by assignee" });
    await expect(assignee).toHaveValue(former.id);
    await expect(assignee.locator(`option[value="${former.id}"]`)).toHaveText(
      "Former assignee",
    );

    // Every other control submits the whole form, so the former assignee must
    // remain in the URL instead of falling back to the first option.
    await page
      .getByRole("combobox", { name: "Filter by status" })
      .selectOption("open");
    await page.waitForURL(
      (url) => url.search === `?status=open&assignee=${former.id}`,
    );
    await expect(assignee).toHaveValue(former.id);

    await page
      .getByRole("combobox", { name: "Filter by priority" })
      .selectOption("high");
    await page.waitForURL(
      (url) =>
        url.search === `?status=open&priority=high&assignee=${former.id}`,
    );
    await expect(assignee).toHaveValue(former.id);

    const search = page.getByRole("searchbox", { name: "Search tickets" });
    await search.fill("invoice");
    await search.press("Enter");
    await page.waitForURL(
      (url) =>
        url.search ===
        `?q=invoice&status=open&priority=high&assignee=${former.id}`,
    );
    await expect(assignee).toHaveValue(former.id);

    // Choosing Anyone removes it again.
    await assignee.selectOption("");
    await page.waitForURL(
      (url) => url.search === "?q=invoice&status=open&priority=high",
    );
    await expect(assignee).toHaveValue("");

    // The phone sheet keeps the same option active and preserves it when
    // another filter is applied from the sheet.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets?status=open&assignee=${former.id}`);
    await page.getByRole("button", { name: "Filters" }).click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    const formerOption = sheet
      .getByRole("group", { name: "Assignee" })
      .getByRole("link", { name: "Former assignee", exact: true });
    await expect(formerOption).toHaveAttribute("aria-current", "true");
    await expect(formerOption).toHaveAttribute(
      "href",
      `/o/${orgSlug}/tickets?status=open&assignee=${former.id}`,
    );

    await sheet
      .getByRole("group", { name: "Priority" })
      .getByRole("link", { name: "High", exact: true })
      .click();
    await page.waitForURL(
      (url) =>
        url.search === `?status=open&priority=high&assignee=${former.id}`,
    );
  });

  test("the back and forward history entries restore the filter controls", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);

    const status = page.getByRole("combobox", { name: "Filter by status" });
    const priority = page.getByRole("combobox", { name: "Filter by priority" });

    await status.selectOption("open");
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/tickets` &&
        url.search === "?status=open",
    );

    await priority.selectOption("high");
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/tickets` &&
        url.search === "?status=open&priority=high",
    );

    await page.goBack();
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/tickets` &&
        url.search === "?status=open",
    );
    await expect(status).toHaveValue("open");
    await expect(priority).toHaveValue("");

    await page.goForward();
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/tickets` &&
        url.search === "?status=open&priority=high",
    );
    await expect(status).toHaveValue("open");
    await expect(priority).toHaveValue("high");
  });

  test("a search term with reserved characters survives the URL", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);

    const search = page.getByRole("searchbox", { name: "Search tickets" });
    await search.fill("a&b c=d");
    await search.press("Enter");

    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/tickets` &&
        url.search === "?q=a%26b+c%3Dd",
    );
    await expect(search).toHaveValue("a&b c=d");
  });

  test("toolbar controls re-sync after a client navigation clears the filters", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets?status=open`);

    const status = page.getByRole("combobox", { name: "Filter by status" });
    await expect(status).toHaveValue("open");

    // The rail link is a Next.js Link: it reaches the same page with an empty
    // query without a document load, so the URL is the only source of truth.
    await page
      .getByRole("navigation", { name: "Staff navigation" })
      .getByRole("link", { name: "Queue", exact: true })
      .click();

    await page.waitForURL(
      (url) => url.pathname === `/o/${orgSlug}/tickets` && url.search === "",
    );
    await expect(status).toHaveValue("");
  });

  test("a page past the end returns to the last page", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.goto(`/o/${orgSlug}/tickets?page=99`);

    await page.waitForURL(`**/o/${orgSlug}/tickets`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Queue" }),
    ).toBeVisible();
  });

  test("an old slug redirects to the canonical queue with its filters", async ({
    page,
    request,
  }) => {
    const alias = `e2e-${run.id}-old`;
    await run.pg.query(
      "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
      [alias, organizationId],
    );
    run.track("organization_slugs", alias);

    try {
      await run.signIn(request, page.context(), staff);
      await page.goto(`/o/${alias}/tickets?q=csv&status=open&priority=high`);

      await page.waitForURL(
        `**/o/${orgSlug}/tickets?q=csv&status=open&priority=high`,
      );
      const address = new URL(page.url());
      expect(address.pathname).toBe(`/o/${orgSlug}/tickets`);
      expect(address.search).toBe("?q=csv&status=open&priority=high");
    } finally {
      await run.pg.query(
        "delete from public.organization_slugs where slug = $1",
        [alias],
      );
    }
  });

  test("a person with no membership gets not-found", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), outsider);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    expect(response?.status()).toBe(404);
  });

  test("a signed-out visitor is sent to sign in with a safe return", async ({
    page,
  }) => {
    await page.goto(`/o/${orgSlug}/tickets`);

    await page.waitForURL("**/login?next=*");
    const address = new URL(page.url());
    expect(address.pathname).toBe("/login");
    expect(address.searchParams.get("next")).toBe(`/o/${orgSlug}/tickets`);
  });

  test("a populated 390 row keeps subject, key, status, priority, assignee and time", async ({
    page,
    request,
  }) => {
    const ticketId = "b5b00000-0000-4000-8000-000000000001";
    await run.pg.query(
      `insert into public.tickets
         (id, organization_id, number, customer_user_id, assignee_user_id, subject, status, priority, updated_at)
       values ($1, $2, 1, $3, $4, $5, 'in_progress', 'high', '2026-12-08T11:48:00Z')`,
      [
        ticketId,
        organizationId,
        customer.id,
        staff.id,
        "Card declined on renewal for the annual plan",
      ],
    );
    run.track("tickets", ticketId);
    await run.seedTicket({
      organizationId,
      number: 2,
      customerUserId: customer.id,
      subject: "Unassigned request",
      status: "open",
      priority: "normal",
    });

    try {
      await run.signIn(request, page.context(), staff);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/o/${orgSlug}/tickets`);

      // The whole row is the forward link to P-10, and the phone layout keeps
      // every field rather than hiding key and priority. `from` carries the
      // exact canonical queue URL the back link restores.
      const row = page.locator(`a[href^="/o/${orgSlug}/tickets/1?"]`);
      await expect(row).toBeVisible();
      const rowHref = await row.getAttribute("href");
      expect(rowHref).not.toBeNull();
      const rowAddress = new URL(rowHref ?? "", "http://localhost");
      expect(rowAddress.pathname).toBe(`/o/${orgSlug}/tickets/1`);
      expect(rowAddress.searchParams.get("from")).toBe(`/o/${orgSlug}/tickets`);
      await expect(row).toContainText(
        "Card declined on renewal for the annual plan",
      );
      await expect(row).toContainText("TCK-1");
      await expect(row).toContainText("In progress");
      await expect(row).toContainText("High");
      await expect(row).toContainText("Queue Staff");
      await expect(row.locator("time")).toHaveAttribute(
        "datetime",
        "2026-12-08T11:48:00.000Z",
      );

      // The assignee lane names the staff member, and an unassigned ticket
      // reads "Unassigned" rather than an empty lane.
      const unassignedRow = page.locator(`a[href^="/o/${orgSlug}/tickets/2?"]`);
      await expect(unassignedRow).toBeVisible();
      await expect(unassignedRow).toContainText("Unassigned");

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(overflow).toBe(390);
    } finally {
      await run.pg.query("delete from public.tickets where id = $1", [
        ticketId,
      ]);
    }
  });

  test("390 reflows to sheets and stays keyboard-operable", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets`);

    await expect(
      page.getByRole("navigation", { name: "Staff navigation" }),
    ).toBeHidden();
    await expect(
      page.getByRole("combobox", { name: "Filter by status" }),
    ).toBeHidden();
    const filters = page.getByRole("button", { name: "Filters" });
    await expect(filters).toBeVisible();
    const headerBox = await box(page.locator("header"));
    expect(Math.round(headerBox.height)).toBe(56);

    // Search and Filters share one toolbar row at 390.
    const searchBox = await box(
      page.getByRole("searchbox", { name: "Search tickets" }),
    );
    const filtersBox = await box(filters);
    expect(Math.round(searchBox.y)).toBe(Math.round(filtersBox.y));

    // The navigation trigger is 36px visually with a 44px hit area; the bell
    // and the account trigger are 44px.
    const menuBox = await box(
      page.getByRole("button", { name: "Open navigation" }),
    );
    expect(Math.round(menuBox.height)).toBe(36);
    const menuHitArea = await page.evaluate(() => {
      const element = document.querySelector(
        'button[aria-label="Open navigation"]',
      );
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      const points: [number, number][] = [
        [rect.left - 3, rect.top + rect.height / 2],
        [rect.right + 3, rect.top + rect.height / 2],
        [rect.left + rect.width / 2, rect.top - 3],
        [rect.left + rect.width / 2, rect.bottom + 3],
      ];
      return points.every(
        ([x, y]) => document.elementFromPoint(x, y) === element,
      );
    });
    expect(menuHitArea).toBe(true);
    const bellBox = await box(
      page.getByRole("button", { name: /^Notifications/ }),
    );
    expect(Math.round(bellBox.height)).toBe(44);
    const accountBox = await box(
      page.getByRole("button", { name: /Account menu/ }),
    );
    expect(Math.round(accountBox.height)).toBe(44);

    // The phone list is full-bleed to the frame: no 16px card inset.
    const panelBox = await box(
      page.locator('section[aria-labelledby="queue-heading"]'),
    );
    expect(Math.round(panelBox.width)).toBe(390);

    const invite = page.getByRole("link", { name: "Invite a customer" });
    const inviteBox = await box(invite);
    const slot = await box(page.locator('[data-slot="empty-content"]'));
    expect(inviteBox).not.toBeNull();
    expect(slot).not.toBeNull();
    expect(Math.round(inviteBox.width)).toBe(Math.round(slot.width));

    await expectNoBlockingAxe(page);

    const menu = page.getByRole("button", { name: "Open navigation" });
    await menu.focus();
    await page.keyboard.press("Enter");
    const navSheet = page.getByRole("dialog", { name: "Navigation" });
    await expect(navSheet).toBeVisible();
    await expect(
      navSheet.getByRole("link", { name: "Tcktr home" }),
    ).toBeVisible();
    await expect(navSheet.getByText(/E2E .* Queue/)).toBeVisible();
    await expect(
      navSheet.getByRole("navigation", { name: "Staff navigation" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(navSheet).toBeHidden();
    await expect(menu).toBeFocused();

    await filters.focus();
    await page.keyboard.press("Enter");
    const filterSheet = page.getByRole("dialog", { name: "Filters" });
    await expect(filterSheet).toBeVisible();
    // The sheet is the frame's grouped presentation, not a repeat of the
    // toolbar triggers, and every option is a link that applies its filter.
    for (const [groupName, option, suffix] of [
      ["Status", "Open", "?status=open"],
      ["Priority", "High", "?priority=high"],
      ["Assignee", "Anyone", ""],
    ] as const) {
      const group = filterSheet.getByRole("group", { name: groupName });
      await expect(group).toBeVisible();
      const choice = group.getByRole("link", { name: option, exact: true });
      await expect(choice).toHaveAttribute(
        "href",
        `/o/${orgSlug}/tickets${suffix}`,
      );
      // The sheet options are 44px at the phone width.
      const choiceBox = await box(choice);
      expect(Math.round(choiceBox.height)).toBe(44);
    }
    await page.keyboard.press("Escape");
    await expect(filterSheet).toBeHidden();
    await expect(filters).toBeFocused();
  });
});
