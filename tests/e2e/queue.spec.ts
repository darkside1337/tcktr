import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { OrganisationFixtures, type E2eUser } from "./organisations-fixtures";

async function expectNoBlockingAxe(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );

  expect(
    blocking.map((violation) => ({
      id: violation.id,
      nodes: violation.nodes.length,
    })),
  ).toEqual([]);
}

test.describe("P-08 staff queue", () => {
  let fixtures: OrganisationFixtures;
  let staff: E2eUser;
  let customer: E2eUser;
  let outsider: E2eUser;
  let orgSlug: string;
  let organizationId: string;
  let postgres: pg.Client;

  test.beforeAll(async () => {
    fixtures = new OrganisationFixtures();
    await fixtures.start();
    const runId = fixtures.runId;

    staff = await fixtures.createUser("queue-staff", "Queue Staff");
    customer = await fixtures.createUser("queue-customer", "Queue Customer");
    outsider = await fixtures.createUser("queue-outsider", "Queue Outsider");

    orgSlug = `e2e-${runId}-queue`;
    organizationId = await fixtures.seedOrganization({
      name: `E2E ${runId} Queue`,
      slug: orgSlug,
      members: [
        { userId: staff.id, role: "owner" },
        { userId: customer.id, role: "customer" },
      ],
    });

    postgres = new pg.Client({
      connectionString: process.env.DIRECT_DATABASE_URL,
    });
    await postgres.connect();
  });

  test.afterAll(async () => {
    await postgres?.end();
    await fixtures?.cleanup();
  });

  test("renders the whole staff queue against the real empty query", async ({
    page,
    request,
  }) => {
    await fixtures.signIn(request, page.context(), staff);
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
      page.getByRole("button", { name: "All statuses" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "All priorities" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Anyone" })).toBeVisible();
    const pager = page.getByRole("navigation", { name: "Pagination" });
    await expect(pager).toBeVisible();
    // A disabled pager is not a set of anchors, so assistive-tech activation
    // cannot follow a stale href past the last page.
    await expect(pager.locator("a[href]")).toHaveCount(0);
    await expect(page.getByText("No tickets yet")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Invite a customer" }),
    ).toBeVisible();
    await expect(page.getByText("No tickets match")).toHaveCount(0);

    // Shell geometry from UI-REFERENCE §4: header 56, rail 200, 1176 content
    // with 32px gutters, 36px controls and a 56px foot band.
    const headerBox = await page.locator("header").boundingBox();
    expect(Math.round(headerBox!.height)).toBe(56);
    const railBox = await page.locator("aside").boundingBox();
    expect(Math.round(railBox!.width)).toBe(200);
    const panelBox = await page
      .locator('section[aria-labelledby="queue-heading"]')
      .boundingBox();
    expect(Math.round(panelBox!.width)).toBe(1176);
    const searchBox = await page
      .getByRole("searchbox", { name: "Search tickets" })
      .boundingBox();
    expect(Math.round(searchBox!.height)).toBe(36);
    const footBox = await page
      .getByRole("navigation", { name: "Pagination" })
      .locator("..")
      .boundingBox();
    expect(Math.round(footBox!.height)).toBe(56);

    // The bell is drawn, carries no placeholder number, and is not silently
    // inert: it is disabled with a reason.
    const bell = page.getByRole("button", { name: "Notifications" });
    await expect(bell).toBeVisible();
    await expect(bell).toHaveAccessibleName("Notifications");
    await expect(bell).toHaveAttribute("aria-disabled", "true");
    await expect(bell).toHaveAttribute(
      "aria-describedby",
      "notifications-reason",
    );

    await expectNoBlockingAxe(page);
  });

  test("every not-yet-built control is visibly disabled with a reason", async ({
    page,
    request,
  }) => {
    await fixtures.signIn(request, page.context(), staff);
    await page.goto(`/o/${orgSlug}/tickets`);

    for (const name of ["All statuses", "All priorities", "Anyone"]) {
      const control = page.getByRole("button", { name });
      await expect(control).toHaveAttribute("aria-disabled", "true");
      const describedBy = await control.getAttribute("aria-describedby");
      expect(describedBy).toBeTruthy();
      await expect(page.locator(`#${describedBy}`)).toContainText(
        "later release",
      );
    }

    const search = page.getByRole("searchbox", { name: "Search tickets" });
    await expect(search).toHaveAttribute("aria-disabled", "true");
    await expect(search).toHaveAttribute("readonly", "");

    const invite = page.getByRole("button", { name: "Invite a customer" });
    await expect(invite).toHaveAttribute("aria-disabled", "true");
    await expect(
      page.getByText("Inviting customers arrives in a later release."),
    ).toBeVisible();

    for (const label of [
      "Dashboard",
      "Members",
      "Invitations",
      "Audit log",
      "Settings",
    ]) {
      const item = page.getByRole("button", { name: label });
      await expect(item).toHaveAttribute("aria-disabled", "true");
    }
  });

  test("no matches keeps the filters visible and offers clear filters", async ({
    page,
    request,
  }) => {
    await fixtures.signIn(request, page.context(), staff);
    await page.goto(`/o/${orgSlug}/tickets?q=zzz`);

    await expect(
      page.getByText("No tickets match these filters"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "All statuses" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Clear filters" }),
    ).toBeVisible();
  });

  test("a page past the end returns to the last page", async ({
    page,
    request,
  }) => {
    await fixtures.signIn(request, page.context(), staff);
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
    const alias = `e2e-${fixtures.runId}-old`;
    await postgres!.query(
      "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
      [alias, organizationId],
    );

    try {
      await fixtures.signIn(request, page.context(), staff);
      await page.goto(`/o/${alias}/tickets?q=csv&status=open&priority=high`);

      await page.waitForURL(
        `**/o/${orgSlug}/tickets?q=csv&status=open&priority=high`,
      );
      const address = new URL(page.url());
      expect(address.pathname).toBe(`/o/${orgSlug}/tickets`);
      expect(address.search).toBe("?q=csv&status=open&priority=high");
    } finally {
      await postgres!.query(
        "delete from public.organization_slugs where slug = $1",
        [alias],
      );
    }
  });

  test("a person with no membership gets not-found", async ({
    page,
    request,
  }) => {
    await fixtures.signIn(request, page.context(), outsider);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    expect(response?.status()).toBe(404);
  });

  test("a customer gets not-found in S-00", async ({ page, request }) => {
    await fixtures.signIn(request, page.context(), customer);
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

  test("a populated 390 row keeps subject, key, status, priority and time", async ({
    page,
    request,
  }) => {
    const ticketId = "b5b00000-0000-4000-8000-000000000001";
    await postgres!.query(
      `insert into public.tickets
         (id, organization_id, number, customer_user_id, subject, status, priority, updated_at)
       values ($1, $2, 1, $3, $4, 'in_progress', 'high', '2026-12-08T11:48:00Z')`,
      [
        ticketId,
        organizationId,
        customer.id,
        "Card declined on renewal for the annual plan",
      ],
    );

    try {
      await fixtures.signIn(request, page.context(), staff);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/o/${orgSlug}/tickets`);

      // The whole row is the forward link to P-10, and the phone layout keeps
      // every field rather than hiding key and priority.
      const row = page.locator(`a[href="/o/${orgSlug}/tickets/1"]`);
      await expect(row).toBeVisible();
      await expect(row).toContainText(
        "Card declined on renewal for the annual plan",
      );
      await expect(row).toContainText("TCK-1");
      await expect(row).toContainText("In progress");
      await expect(row).toContainText("High");
      await expect(row.locator("time")).toHaveAttribute(
        "datetime",
        "2026-12-08T11:48:00.000Z",
      );

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(overflow).toBe(390);
    } finally {
      await postgres!.query("delete from public.tickets where id = $1", [
        ticketId,
      ]);
    }
  });

  test("390 reflows to sheets and stays keyboard-operable", async ({
    page,
    request,
  }) => {
    await fixtures.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets`);

    await expect(
      page.getByRole("navigation", { name: "Staff navigation" }),
    ).toBeHidden();
    await expect(
      page.getByRole("button", { name: "All statuses" }),
    ).toBeHidden();
    const filters = page.getByRole("button", { name: "Filters" });
    await expect(filters).toBeVisible();
    const headerBox = await page.locator("header").boundingBox();
    expect(Math.round(headerBox!.height)).toBe(56);

    // Search and Filters share one toolbar row at 390.
    const searchBox = await page
      .getByRole("searchbox", { name: "Search tickets" })
      .boundingBox();
    const filtersBox = await filters.boundingBox();
    expect(Math.round(searchBox!.y)).toBe(Math.round(filtersBox!.y));

    // Compact header controls are 44px, matching the frame's hit areas.
    for (const name of ["Open navigation", "Notifications"]) {
      const control = await page.getByRole("button", { name }).boundingBox();
      expect(Math.round(control!.height)).toBe(44);
    }
    const accountBox = await page
      .getByRole("button", { name: /Account menu/ })
      .boundingBox();
    expect(Math.round(accountBox!.height)).toBe(44);

    const panelBox = await page
      .locator('section[aria-labelledby="queue-heading"]')
      .boundingBox();
    expect(Math.round(panelBox!.width)).toBe(358);

    const invite = page.getByRole("button", { name: "Invite a customer" });
    const box = await invite.boundingBox();
    const slot = await page
      .locator('[data-slot="empty-content"]')
      .boundingBox();
    expect(box).not.toBeNull();
    expect(slot).not.toBeNull();
    expect(Math.round(box!.width)).toBe(Math.round(slot!.width));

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
    // toolbar triggers, and every option stays disabled with its reason.
    for (const [groupName, option] of [
      ["Status", "Open"],
      ["Priority", "High"],
      ["Assignee", "Anyone"],
    ]) {
      const group = filterSheet.getByRole("group", { name: groupName });
      await expect(group).toBeVisible();
      await expect(group.getByRole("button", { name: option })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    }
    await page.keyboard.press("Escape");
    await expect(filterSheet).toBeHidden();
    await expect(filters).toBeFocused();
  });
});
