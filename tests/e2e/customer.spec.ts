import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box } from "@/tests/support/geometry";
import { waitForPageHydration } from "@/tests/support/hydration";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

const P21_HEADING = "This page does not exist";

test.describe("P-09 customer landing and customer shell", () => {
  let run: Run;
  let owner: E2eUser;
  let customer: E2eUser;
  let otherCustomer: E2eUser;
  let outsider: E2eUser;
  let agent: E2eUser;
  let orgSlug: string;
  let orgName: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("customer-owner", "Customer Owner");
    customer = await run.createUser("customer-customer", "Customer Person");
    otherCustomer = await run.createUser("customer-other", "Customer Other");
    outsider = await run.createUser("customer-outsider", "Customer Outsider");
    agent = await run.createUser("customer-agent", "Customer Agent");

    orgSlug = `e2e-${run.id}-customer`;
    orgName = `E2E ${run.id} Customer`;
    organizationId = await run.seedOrganization({
      name: orgName,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: customer.id, role: "customer" },
        { userId: otherCustomer.id, role: "customer" },
        { userId: agent.id, role: "agent" },
      ],
    });
  });

  test("the customer lands on the whole P-09 screen with no staff chrome", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    const response = await page.goto(`/o/${orgSlug}/tickets`);

    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { level: 1, name: "Your requests" }),
    ).toBeVisible();
    await expect(page.getByText("0 requests", { exact: true })).toBeVisible();

    // The customer shell: the organisation switch, the current "My requests"
    // link, the bell, the account menu and the role chip; never the staff rail
    // or its navigation.
    const myRequests = page.getByRole("link", {
      name: "My requests",
      exact: true,
    });
    await expect(myRequests).toBeVisible();
    await expect(myRequests).toHaveAttribute("aria-current", "page");
    await expect(
      page.locator("header").getByText("Customer", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Skip to requests" }),
    ).toHaveAttribute("href", "#main-content");
    await expect(page.locator("aside")).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "Staff navigation" }),
    ).toHaveCount(0);

    // New request is in the page header, not the customer header, and is a
    // live link to the create route.
    const newRequest = page.getByRole("link", { name: "New request" });
    await expect(newRequest).toHaveAttribute(
      "href",
      `/o/${orgSlug}/tickets/new`,
    );

    // The live toolbar: one search field and one status filter, both backed
    // by the URL.
    const search = page.getByRole("searchbox", { name: "Search requests" });
    await expect(search).toBeVisible();
    await expect(search).not.toHaveAttribute("readonly", "");
    await expect(
      page.getByRole("combobox", { name: "Filter by status" }),
    ).toBeVisible();

    // With no requests there is nothing to page to, so the bounds stay spans.
    const pager = page.getByRole("navigation", { name: "Pagination" });
    await expect(pager).toBeVisible();
    await expect(pager.locator("a[href]")).toHaveCount(0);

    // The empty state is the real query's zero result.
    await expect(page.getByText("No requests yet")).toBeVisible();
    await expect(
      page.getByText("When you write in, your request appears here."),
    ).toBeVisible();
    const start = page.getByRole("link", { name: "Start a request" });
    await expect(start).toHaveAttribute("href", `/o/${orgSlug}/tickets/new`);

    // UI-REFERENCE P-09: 56px header, 880px centred column at 1440.
    expect(Math.round((await box(page.locator("header"))).height)).toBe(56);
    expect(
      Math.round((await box(page.locator("main#main-content"))).width),
    ).toBe(880);
    expect(
      Math.round(
        (await box(page.locator('section[aria-labelledby="requests-heading"]')))
          .width,
      ),
    ).toBe(880);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(1440);

    await expectNoBlockingAxe(page);
  });

  test("My requests is current on the list only, never on a request or the create form", async ({
    page,
    request,
  }) => {
    await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Invoice question",
    });

    await run.signIn(request, page.context(), customer);
    // The banner, not `header`: request pages nest a page-level <header> in
    // main with its own "My requests" back link, so a bare header locator is
    // ambiguous once the row navigates to the request.
    const myRequests = page
      .getByRole("banner")
      .getByRole("link", { name: "My requests", exact: true });

    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);
    await expect(myRequests).toHaveAttribute("aria-current", "page");

    // A client navigation keeps the shared layout mounted, so the marker has
    // to follow the URL, not a value captured on the first render.
    await page.locator("[data-request-row] a[href]").click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/1`);
    await expect(myRequests).toBeVisible();
    await expect(myRequests).not.toHaveAttribute("aria-current");

    await page.goto(`/o/${orgSlug}/tickets/new`);
    await expect(myRequests).toBeVisible();
    await expect(myRequests).not.toHaveAttribute("aria-current");
  });

  test("the account menu opens with the signed-in identity and sign out", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);

    await page.getByRole("button", { name: /Account menu for/ }).click();

    await expect(
      page.getByRole("menuitem", { name: "Sign out" }),
    ).toBeVisible();
    await expect(page.getByText(customer.email)).toBeVisible();
  });

  test("390 reflows to a full-bleed list with the search stacked over the status filter", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);

    expect(Math.round((await box(page.locator("header"))).height)).toBe(56);
    // The phone list is full-bleed: no side inset and no card corners.
    const section = box(
      page.locator('section[aria-labelledby="requests-heading"]'),
    );
    expect(Math.round((await section).width)).toBe(390);
    expect(Math.round((await section).x)).toBe(0);
    await expect(page.locator("aside")).toHaveCount(0);

    // The status control is visible at the phone width, and the sheet trigger
    // is gone; the search sits above it at the full column width.
    const search = page.getByRole("searchbox", { name: "Search requests" });
    const status = page.getByRole("combobox", { name: "Filter by status" });
    await expect(status).toBeVisible();
    await expect(page.getByRole("button", { name: "Filters" })).toHaveCount(0);
    expect(Math.round((await box(search)).width)).toBe(358);
    expect(Math.round((await box(search)).y)).toBeLessThan(
      Math.round((await box(status)).y),
    );

    // Compact header controls keep the 44px coarse-pointer hit areas.
    expect(
      Math.round(
        (await box(page.getByRole("button", { name: /^Notifications/ })))
          .height,
      ),
    ).toBe(44);
    expect(
      Math.round(
        (await box(page.getByRole("button", { name: /Account menu/ }))).height,
      ),
    ).toBe(44);

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await expectNoBlockingAxe(page);

    await status.selectOption("open");
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/tickets` &&
        url.search === "?status=open",
    );
  });

  test("a page past the end redirects before the empty decision", async ({
    page,
    request,
  }) => {
    await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Invoice question",
    });

    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets?page=99`);

    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/tickets` &&
        !url.searchParams.has("page"),
    );
    await expect(page.getByText("1 request", { exact: true })).toBeVisible();
    await expect(
      page.locator("[data-request-row]", { hasText: "Invoice question" }),
    ).toBeVisible();
    await expect(page.getByText("No requests yet")).toHaveCount(0);
  });

  test("the real list shows only this customer's tickets, closed ones included", async ({
    page,
    request,
  }) => {
    const otherOrgSlug = `e2e-${run.id}-customer-other`;
    const otherOrgId = await run.seedOrganization({
      name: `E2E ${run.id} Customer Other`,
      slug: otherOrgSlug,
      members: [
        { userId: outsider.id, role: "owner" },
        { userId: otherCustomer.id, role: "customer" },
      ],
    });

    await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "My invoice is wrong",
      status: "open",
      priority: "high",
    });
    await run.seedTicket({
      organizationId,
      number: 2,
      customerUserId: customer.id,
      subject: "Closed request",
      status: "closed",
    });
    await run.seedTicket({
      organizationId,
      number: 3,
      customerUserId: otherCustomer.id,
      subject: "Another customer secret",
    });
    await run.seedTicket({
      organizationId: otherOrgId,
      number: 1,
      customerUserId: otherCustomer.id,
      subject: "Other org secret",
    });

    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets`);

    await expect(page.getByText("2 requests", { exact: true })).toBeVisible();
    await expect(page.locator("[data-request-row]")).toHaveCount(2);

    const own = page.locator("[data-request-row]", {
      hasText: "My invoice is wrong",
    });
    await expect(own).toBeVisible();
    await expect(own).toContainText("TCK-1");
    await expect(own).toContainText("Open");
    // Customer vocabulary: no priority or assignee, and the whole row is one
    // live link to the request.
    await expect(own).not.toContainText("High");
    await expect(
      own.getByRole("link", { name: /My invoice is wrong/ }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets/1`);
    await expect(own.locator("a[href]")).toHaveCount(1);

    const closed = page.locator("[data-request-row]", {
      hasText: "Closed request",
    });
    await expect(closed).toBeVisible();
    await expect(closed).toContainText("Closed");

    await expect(page.getByText("Another customer secret")).toHaveCount(0);
    await expect(page.getByText("Other org secret")).toHaveCount(0);
  });

  test("no matches keeps the toolbar and clear filters returns the list", async ({
    page,
    request,
  }) => {
    await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Invoice question",
    });

    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets?q=zzz`);

    await expect(
      page.getByText("No requests match these filters"),
    ).toBeVisible();
    const search = page.getByRole("searchbox", { name: "Search requests" });
    await expect(search).toHaveValue("zzz");
    await expect(
      page.getByRole("combobox", { name: "Filter by status" }),
    ).toBeVisible();
    const clear = page.getByRole("link", { name: "Clear filters" });
    await expect(clear).toHaveAttribute("href", `/o/${orgSlug}/tickets`);

    await clear.click();
    await page.waitForURL(`**/o/${orgSlug}/tickets`);
    await expect(
      page.locator("[data-request-row]", { hasText: "Invoice question" }),
    ).toBeVisible();
  });

  test("the status filter submits the live toolbar and restores the full list", async ({
    page,
    request,
  }) => {
    await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Open request",
      status: "open",
    });
    await run.seedTicket({
      organizationId,
      number: 2,
      customerUserId: customer.id,
      subject: "Closed request",
      status: "closed",
    });
    await run.seedTicket({
      organizationId,
      number: 3,
      customerUserId: otherCustomer.id,
      subject: "Other customer secret",
      status: "open",
    });

    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);

    await expect(page.getByText("2 requests", { exact: true })).toBeVisible();
    await expect(page.locator("[data-request-row]")).toHaveCount(2);

    const status = page.getByRole("combobox", { name: "Filter by status" });
    await status.selectOption("open");
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/tickets` &&
        url.search === "?status=open",
    );

    await expect(page.getByText("1 request", { exact: true })).toBeVisible();
    await expect(
      page.locator("[data-request-row]", { hasText: "Open request" }),
    ).toBeVisible();
    await expect(page.getByText("Closed request")).toHaveCount(0);
    await expect(page.getByText("Other customer secret")).toHaveCount(0);
    await expectNoBlockingAxe(page);

    await status.selectOption("");
    await page.waitForURL(
      (url) => url.pathname === `/o/${orgSlug}/tickets` && url.search === "",
    );

    await expect(page.getByText("2 requests", { exact: true })).toBeVisible();
  });

  test("the customer gets P-23 in the customer shell on settings and invitations", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });

    const settings = await page.goto(`/o/${orgSlug}/settings`);
    expect(settings?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { level: 1, name: "Organisation settings" }),
    ).toHaveCount(1);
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
      page.getByText("Ask an owner or admin if you need something changed."),
    ).toBeVisible();
    await expect(page.locator("form")).toHaveCount(0);
    await expect(page.getByText("Customer", { exact: true })).toBeVisible();
    await expect(page.locator("aside")).toHaveCount(0);
    const back = page.getByRole("link", { name: "Back to your requests" });
    await expect(back).toHaveAttribute("href", `/o/${orgSlug}/tickets`);
    await expectNoBlockingAxe(page);

    const invitations = await page.goto(`/o/${orgSlug}/invitations`);
    expect(invitations?.status()).toBe(200);
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Only staff can use this screen",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Back to your requests" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets`);
    await expect(page.locator("[data-invitation-create]")).toHaveCount(0);
    await expect(page.locator("aside")).toHaveCount(0);
  });

  test("an agent still gets P-23 in the staff shell on invitations", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    const response = await page.goto(`/o/${orgSlug}/invitations`);

    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Only owners and admins can manage invitations",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Back to queue" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets`);
    await expect(
      page.getByRole("navigation", { name: "Staff navigation" }),
    ).toBeVisible();
    await expect(page.locator("[data-invitation-create]")).toHaveCount(0);
  });

  test("a non-member still gets P-21", async ({ page, request }) => {
    await run.signIn(request, page.context(), outsider);
    const response = await page.goto(`/o/${orgSlug}/tickets`);

    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { level: 1, name: P21_HEADING }),
    ).toBeVisible();
    await expect(page.locator("header")).toHaveCount(0);
  });

  test("joined=1 shows the customer confirmation, strips the flag and keeps filters", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets?joined=1&q=zzz`);

    await expect(
      page.getByText(`You've joined ${orgName}`, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Your requests are now available."),
    ).toBeVisible();

    await page.waitForURL(
      (url) =>
        !url.searchParams.has("joined") && url.searchParams.get("q") === "zzz",
    );
    await page.reload();
    await expect(page.getByText(`You've joined ${orgName}`)).toHaveCount(0);
    await expect(
      page.getByText("No requests match these filters"),
    ).toBeVisible();
  });

  test("the P-08 invite action and rail Invitations are live for owners", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);

    const invite = page.getByRole("link", { name: "Invite a customer" });
    await expect(invite).toHaveAttribute("href", `/o/${orgSlug}/invitations`);

    const rail = page.getByRole("navigation", { name: "Staff navigation" });
    const invitations = rail.getByRole("link", {
      name: "Invitations",
      exact: true,
    });
    await expect(invitations).toHaveAttribute(
      "href",
      `/o/${orgSlug}/invitations`,
    );

    await invitations.click();
    await page.waitForURL(`**/o/${orgSlug}/invitations`);
    await expect(invitations).toHaveAttribute("aria-current", "page");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await waitForPageHydration(page);
    await page.getByRole("button", { name: "Open navigation" }).click();
    const sheet = page.getByRole("dialog", { name: "Navigation" });
    const sheetInvitations = sheet.getByRole("link", {
      name: "Invitations",
      exact: true,
    });
    await expect(sheetInvitations).toHaveAttribute(
      "href",
      `/o/${orgSlug}/invitations`,
    );
    await expect(sheetInvitations).toHaveAttribute("aria-current", "page");
  });

  test("agents see the invite and rail role reasons instead", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);

    const invite = page.getByRole("button", { name: "Invite a customer" });
    await expect(invite).toHaveAttribute("aria-disabled", "true");
    await expect(
      page.getByText("Only owners and admins can invite customers."),
    ).toBeVisible();

    const rail = page.getByRole("navigation", { name: "Staff navigation" });
    const railInvitations = rail.getByRole("button", {
      name: "Invitations",
      exact: true,
    });
    await expect(railInvitations).toHaveAttribute("aria-disabled", "true");
    const railReason = await railInvitations.getAttribute("aria-describedby");
    expect(railReason).toBeTruthy();
    await expect(page.locator(`#${railReason}`)).toContainText(
      "Only owners and admins can manage invitations.",
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await waitForPageHydration(page);
    await page.getByRole("button", { name: "Open navigation" }).click();
    const sheet = page.getByRole("dialog", { name: "Navigation" });
    const sheetInvitations = sheet.getByRole("button", {
      name: "Invitations",
      exact: true,
    });
    await expect(sheetInvitations).toHaveAttribute("aria-disabled", "true");
    const sheetReason = await sheetInvitations.getAttribute("aria-describedby");
    expect(sheetReason).toBeTruthy();
    await expect(page.locator(`#${sheetReason}`)).toContainText(
      "Only owners and admins can manage invitations.",
    );
  });
});
