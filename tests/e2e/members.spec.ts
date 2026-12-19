import { box } from "@/tests/support/geometry";
import { waitForPageHydration } from "@/tests/support/hydration";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

test.describe("P-13 members", () => {
  let run: Run;
  let owner: E2eUser;
  let admin: E2eUser;
  let agent: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let organizationId: string;
  let organizationName: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("members-owner", "Zed Owner");
    admin = await run.createUser("members-admin", "Alice Admin");
    agent = await run.createUser("members-agent", "Bob Agent");
    customer = await run.createUser("members-customer", "Cara Customer");

    orgSlug = `e2e-${run.id}-members`;
    organizationName = `E2E ${run.id} Members`;
    organizationId = await run.seedOrganization({
      name: organizationName,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: admin.id, role: "admin" },
        { userId: agent.id, role: "agent" },
        { userId: customer.id, role: "customer" },
      ],
    });
  });

  async function open(page: import("@playwright/test").Page, query = "") {
    await page.goto(`/o/${orgSlug}/members${query}`);
    await waitForPageHydration(page);
  }

  async function seedExtraMembers(count = 6) {
    for (let index = 0; index < count; index += 1) {
      const user = await run.createUser(
        `members-extra-${index}`,
        `Extra ${String(index).padStart(2, "0")}`,
      );
      await run.seedMembership(organizationId, {
        userId: user.id,
        role: "agent",
      });
    }
  }

  function row(page: import("@playwright/test").Page, name: string) {
    return page.locator("[data-member-row]", { hasText: name });
  }

  async function openRowMenu(
    page: import("@playwright/test").Page,
    name: string,
  ) {
    await page.getByRole("button", { name: `Actions for ${name}` }).click();
  }

  function menu(page: import("@playwright/test").Page, name: string) {
    return page.getByRole("dialog", { name: `Actions for ${name}` });
  }

  test("an owner sees the ordered list, owner protection, count and no email column", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);

    await expect(
      page.getByRole("heading", { level: 1, name: "Members" }),
    ).toBeVisible();
    await expect(page.getByText("4 members", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Invite member" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/invitations`);

    const rows = page.locator("[data-member-row]");
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText("Zed Owner");
    await expect(rows.nth(1)).toContainText("Alice Admin");
    await expect(rows.nth(2)).toContainText("Bob Agent");
    await expect(rows.nth(3)).toContainText("Cara Customer");

    const ownerRow = row(page, "Zed Owner");
    await expect(ownerRow).toContainText("Owner");
    await expect(ownerRow).toContainText("Active");
    await expect(ownerRow).toContainText(
      "The owner cannot be removed, suspended, or demoted.",
    );
    await expect(
      ownerRow.getByRole("button", { name: /^Actions for / }),
    ).toHaveCount(0);

    const header = page.locator("[data-members-list] [data-admin-header]");
    for (const label of ["Member", "Role", "Status", "Added", "Last active"]) {
      await expect(header.getByText(label, { exact: true })).toBeVisible();
    }
    expect(await page.locator("[data-member-row] time").count()).toBe(8);
    expect(await page.locator("[data-members-list]").innerText()).not.toContain(
      "@",
    );

    const nav = page.getByRole("navigation", { name: "Staff navigation" });
    const membersLink = nav.getByRole("link", { name: "Members", exact: true });
    await expect(membersLink).toHaveAttribute("href", `/o/${orgSlug}/members`);
    await expect(membersLink).toHaveAttribute("aria-current", "page");
  });

  test("an agent sees a read-only list with no invite or actions", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);

    await expect(
      page.getByRole("heading", { level: 1, name: "Members" }),
    ).toBeVisible();
    await expect(page.getByText("4 members", { exact: true })).toBeVisible();
    await expect(page.locator("[data-member-row]")).toHaveCount(4);
    await expect(page.getByRole("link", { name: "Invite member" })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("button", { name: /^Actions for / }),
    ).toHaveCount(0);
    await expect(page.getByText("Suspend member")).toHaveCount(0);
    await expect(row(page, "Zed Owner")).toContainText(
      "The owner cannot be removed, suspended, or demoted.",
    );

    const nav = page.getByRole("navigation", { name: "Staff navigation" });
    await expect(
      nav.getByRole("link", { name: "Members", exact: true }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("a customer gets P-23 in the customer shell with no staff nav", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);

    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Only staff can use this screen",
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        `You are a customer in ${organizationName}. This screen belongs to owners, admins and agents. Your requests are still available.`,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Back to your requests" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets`);
    await expect(
      page.getByText("Ask an owner or admin if you need something changed."),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Staff navigation" }),
    ).toHaveCount(0);
    await expect(page.locator("aside")).toHaveCount(0);
    await expect(page.locator("[data-members-list]")).toHaveCount(0);
  });

  test("search, role and status filters live in the URL, combine, escape and clear", async ({
    page,
    request,
  }) => {
    const suspended = await run.createUser(
      "members-suspended",
      "Suspended Sam",
    );
    await run.seedMembership(organizationId, {
      userId: suspended.id,
      role: "agent",
      status: "suspended",
    });

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);

    const search = page.getByRole("searchbox", { name: "Search members" });
    const role = page.getByRole("combobox", { name: "Filter by role" });
    const status = page.getByRole("combobox", { name: "Filter by status" });

    await expect(search).toHaveAttribute("placeholder", "Search members");
    await expect(page.getByText("5 members", { exact: true })).toBeVisible();

    // A reserved character is searched literally, never as a wildcard.
    await search.fill("%");
    await search.press("Enter");
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/members` && url.search === "?q=%25",
    );
    await expect(page.getByText("No members match")).toBeVisible();
    await expect(
      page.getByText(
        "No one matches this search and filter. Clear them to see everyone.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Pagination" }),
    ).toHaveCount(0);
    const clear = page.getByRole("link", { name: "Clear filters" });
    await expect(clear).toHaveAttribute("href", `/o/${orgSlug}/members`);
    await clear.click();
    await page.waitForURL(
      (url) => url.pathname === `/o/${orgSlug}/members` && url.search === "",
    );
    await expect(search).toHaveValue("");
    await expect(page.locator("[data-member-row]")).toHaveCount(5);

    await search.fill("Bob");
    await search.press("Enter");
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/members` && url.search === "?q=Bob",
    );
    await expect(row(page, "Bob Agent")).toBeVisible();
    await expect(row(page, "Alice Admin")).toHaveCount(0);

    await role.selectOption("agent");
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/members` &&
        url.search === "?q=Bob&role=agent",
    );
    await expect(role).toHaveValue("agent");
    await expect(search).toHaveValue("Bob");

    await status.selectOption("active");
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/members` &&
        url.search === "?q=Bob&role=agent&status=active",
    );
    await expect(row(page, "Bob Agent")).toBeVisible();

    await role.selectOption("customer");
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/members` &&
        url.search === "?q=Bob&role=customer&status=active",
    );
    await expect(page.getByText("No members match")).toBeVisible();

    await page.getByRole("link", { name: "Clear filters" }).click();
    await page.waitForURL(
      (url) => url.pathname === `/o/${orgSlug}/members` && url.search === "",
    );
    await status.selectOption("suspended");
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/members` &&
        url.search === "?status=suspended",
    );
    await expect(row(page, "Suspended Sam")).toBeVisible();
    await expect(row(page, "Bob Agent")).toHaveCount(0);
    await expect(status).toHaveValue("suspended");

    await status.selectOption("");
    await page.waitForURL(
      (url) => url.pathname === `/o/${orgSlug}/members` && url.search === "",
    );
    await expect(page.locator("[data-member-row]")).toHaveCount(5);
  });

  test("pager shows eight rows per page with owner-first order and keeps filters", async ({
    page,
    request,
  }) => {
    for (const [key, name] of [
      ["extra-a", "Aaa Extra"],
      ["extra-b", "Bbb Extra"],
      ["extra-c", "Ccc Extra"],
      ["extra-d", "Ddd Extra"],
      ["extra-e", "Eee Extra"],
      ["extra-f", "Fff Extra"],
    ] as const) {
      const user = await run.createUser(key, name);
      await run.seedMembership(organizationId, {
        userId: user.id,
        role: "agent",
      });
    }

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);

    await expect(page.getByText("10 members", { exact: true })).toBeVisible();
    const rows = page.locator("[data-member-row]");
    await expect(rows).toHaveCount(8);
    await expect(rows.nth(0)).toContainText("Zed Owner");
    await expect(rows.nth(1)).toContainText("Aaa Extra");
    await expect(rows.nth(7)).toContainText("Ddd Extra");
    await expect(page.getByText("Showing 1–8 of 10 members")).toBeVisible();

    const pager = page.getByRole("navigation", { name: "Pagination" });
    const pageTwo = pager.getByRole("link", { name: "2", exact: true });
    await expect(pageTwo).toHaveAttribute(
      "href",
      `/o/${orgSlug}/members?page=2`,
    );
    await pageTwo.click();
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/members` && url.search === "?page=2",
    );
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("Eee Extra");
    await expect(rows.nth(1)).toContainText("Fff Extra");
    await expect(page.getByText("Showing 9–10 of 10 members")).toBeVisible();

    await pager.getByRole("link", { name: "1", exact: true }).click();
    await page.waitForURL(
      (url) => url.pathname === `/o/${orgSlug}/members` && url.search === "",
    );
    await expect(rows).toHaveCount(8);

    await pager.getByRole("link", { name: "2", exact: true }).click();
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/members` && url.search === "?page=2",
    );
    await page
      .getByRole("combobox", { name: "Filter by role" })
      .selectOption("agent");
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/members` &&
        url.search === "?role=agent",
    );
    await expect(page.getByText("7 members", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Pagination" }),
    ).toHaveCount(0);
    await expect(rows).toHaveCount(7);
  });

  test("a page past the end offers a way back instead of an empty match state", async ({
    page,
    request,
  }) => {
    await seedExtraMembers();

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, "?page=99");

    await expect(page.getByText("No members match")).toHaveCount(0);
    await expect(page.getByText("This page has no members")).toBeVisible();
    const lastPage = page.getByRole("link", { name: "Go to page 2" });
    await expect(lastPage).toHaveAttribute(
      "href",
      `/o/${orgSlug}/members?page=2`,
    );
    await lastPage.click();
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/members` && url.search === "?page=2",
    );
    await expect(page.locator("[data-member-row]")).toHaveCount(2);
    await expect(page.getByText("Showing 9–10 of 10 members")).toBeVisible();

    // A filtered out-of-range page keeps the filters on the way back and still
    // offers the full clear action.
    await open(page, "?role=agent&page=99");
    await expect(page.getByText("No members match")).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Clear filters" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/members`);
    await page.getByRole("link", { name: "Go to page 1" }).click();
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/members` &&
        url.search === "?role=agent",
    );
    await expect(page.locator("[data-member-row]")).toHaveCount(7);
  });

  test("an admin promotes and demotes an agent with exact confirmations and success copy", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);

    const trigger = page.getByRole("button", {
      name: "Actions for Bob Agent",
    });

    await trigger.click();
    let sheet = menu(page, "Bob Agent");
    await sheet.getByRole("button", { name: "Promote to admin" }).click();

    let dialog = page.getByRole("alertdialog", {
      name: "Change Bob Agent's role?",
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(
      "Bob Agent becomes an admin. Admins can manage members, invitations, settings and the audit log, and assign any active staff.",
    );
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    sheet = menu(page, "Bob Agent");
    await sheet.getByRole("button", { name: "Promote to admin" }).click();
    dialog = page.getByRole("alertdialog", {
      name: "Change Bob Agent's role?",
    });
    await dialog.getByRole("button", { name: "Change to admin" }).click();

    const success = page
      .getByRole("status")
      .filter({ hasText: "Role changed" });
    await expect(success).toBeVisible();
    await expect(
      page.getByText(
        "Bob Agent is now an admin. The change is in the audit log.",
      ),
    ).toBeVisible();
    await expect(
      page.locator("[data-members-list]").getByText("Role changed"),
    ).toHaveCount(0);
    await expect(row(page, "Bob Agent")).toContainText("Admin");

    await trigger.click();
    sheet = menu(page, "Bob Agent");
    await expect(
      sheet.getByRole("button", { name: "Demote to agent" }),
    ).toBeVisible();
    await sheet.getByRole("button", { name: "Demote to agent" }).click();
    dialog = page.getByRole("alertdialog", {
      name: "Change Bob Agent's role?",
    });
    await expect(dialog).toContainText(
      "Agents see the queue and the staff list. They cannot invite, manage members, open settings or read the audit log.",
    );
    await dialog.getByRole("button", { name: "Change to agent" }).click();
    await expect(
      page.getByText(
        "Bob Agent is now an agent. The change is in the audit log.",
      ),
    ).toBeVisible();

    await trigger.click();
    sheet = menu(page, "Bob Agent");
    await expect(
      sheet.getByRole("button", { name: "Promote to admin" }),
    ).toBeVisible();
  });

  test("an admin suspends, removes and reactivates a member with exact copy and restore note", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);

    const trigger = page.getByRole("button", {
      name: "Actions for Bob Agent",
    });

    await trigger.click();
    let sheet = menu(page, "Bob Agent");
    await sheet.getByRole("button", { name: "Suspend member" }).click();
    let dialog = page.getByRole("alertdialog", {
      name: "Suspend Bob Agent?",
    });
    await expect(dialog).toContainText(
      "Bob Agent loses access immediately. Assigned open tickets become unassigned. History and past replies stay.",
    );
    await dialog.getByRole("button", { name: "Suspend member" }).click();
    await expect(
      page.getByText(
        "Bob Agent no longer has access. Assigned open tickets are unassigned; history and past replies stay.",
      ),
    ).toBeVisible();
    await expect(row(page, "Bob Agent")).toContainText("Suspended");

    await trigger.click();
    sheet = menu(page, "Bob Agent");
    await expect(
      sheet.getByRole("button", { name: "Reactivate member" }),
    ).toBeVisible();
    await sheet.getByRole("button", { name: "Remove member" }).click();
    dialog = page.getByRole("alertdialog", {
      name: "Remove Bob Agent?",
    });
    await expect(dialog).toContainText(
      "Bob Agent loses access immediately. Assigned tickets become unassigned. History and past replies stay. Inviting their email address again restores the record.",
    );
    await dialog.getByRole("button", { name: "Remove Bob Agent" }).click();
    await expect(
      page.getByText(
        "Bob Agent no longer has access. Assigned tickets are unassigned; history and past replies stay.",
      ),
    ).toBeVisible();
    const removedRow = row(page, "Bob Agent");
    await expect(removedRow).toContainText("Removed");
    await expect(removedRow).toContainText(
      "Inviting the address again restores the record.",
    );

    await trigger.click();
    sheet = menu(page, "Bob Agent");
    await expect(
      sheet.getByRole("button", { name: "Remove member" }),
    ).toHaveCount(0);
    await sheet.getByRole("button", { name: "Reactivate member" }).click();
    dialog = page.getByRole("alertdialog", {
      name: "Reactivate Bob Agent?",
    });
    await expect(dialog).toContainText(
      "Bob Agent regains access immediately. Their history and past replies are unchanged.",
    );
    await dialog.getByRole("button", { name: "Reactivate member" }).click();
    await expect(
      page.getByText(
        "Bob Agent now has access again. Their history and past replies are unchanged.",
      ),
    ).toBeVisible();
    const activeRow = row(page, "Bob Agent");
    await expect(activeRow).toContainText("Active");
    await expect(activeRow).not.toContainText(
      "Inviting the address again restores the record.",
    );
  });

  test("a stale role change shows the conflict panel and reloads the latest with filters", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, "?q=Bob&status=active");

    await expect(row(page, "Bob Agent")).toContainText("Agent");

    await run.pg.query(
      "update public.memberships set role = 'admin' where organization_id = $1 and user_id = $2",
      [organizationId, agent.id],
    );

    await openRowMenu(page, "Bob Agent");
    await menu(page, "Bob Agent")
      .getByRole("button", { name: "Promote to admin" })
      .click();
    const dialog = page.getByRole("alertdialog", {
      name: "Change Bob Agent's role?",
    });
    await dialog.getByRole("button", { name: "Change to admin" }).click();

    await expect(
      page.getByText("This changed while you were working"),
    ).toBeVisible();
    await expect(
      page
        .locator("[data-members-list]")
        .getByText("This changed while you were working"),
    ).toHaveCount(0);
    await expect(
      page.getByText(
        "A teammate updated this member after you loaded the page. Review the latest before changing access.",
      ),
    ).toBeVisible();
    const reload = page.getByRole("link", { name: "Review the latest" });
    const expectedHref = `/o/${orgSlug}/members?q=Bob&status=active`;
    await expect(reload).toHaveAttribute("href", expectedHref);

    await reload.click();
    await expect(row(page, "Bob Agent")).toContainText("Admin");
    await expect(
      page.getByRole("searchbox", { name: "Search members" }),
    ).toHaveValue("Bob");
    await expect(
      page.getByRole("combobox", { name: "Filter by status" }),
    ).toHaveValue("active");
  });

  test("a deleted member row shows Deleted User and Deleted with no actions or restore note", async ({
    page,
    request,
  }) => {
    const deleted = await run.createUser("members-deleted", "Deleted Person");
    await run.seedMembership(organizationId, {
      userId: deleted.id,
      role: "customer",
      status: "deleted_user",
    });
    await run.markProfileDeleted(deleted.id);

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, "?status=deleted_user");

    await expect(
      page.getByRole("combobox", { name: "Filter by status" }),
    ).toHaveValue("deleted_user");
    await expect(page.getByText("1 member", { exact: true })).toBeVisible();
    const deletedRow = row(page, "Deleted User");
    await expect(deletedRow).toContainText("Deleted");
    await expect(deletedRow).not.toContainText("Deleted Person");
    await expect(
      deletedRow.getByRole("button", { name: /^Actions for / }),
    ).toHaveCount(0);
    await expect(deletedRow).not.toContainText(
      "Inviting the address again restores the record.",
    );
    await expect(
      page.getByRole("navigation", { name: "Pagination" }),
    ).toHaveCount(0);
    expect(await page.locator("[data-members-list]").innerText()).not.toContain(
      "@",
    );
  });

  test("first load keeps the header, toolbar and table header and announces the loader once", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    const response = await page.goto(`/o/${orgSlug}/members`);
    if (!response) throw new Error("members page did not respond");
    expect(response.status()).toBe(200);

    const html = (await response.text()) ?? "";
    expect(
      html.match(
        /<p role="status" aria-live="polite" class="sr-only">Loading members<\/p>/g,
      ) ?? [],
    ).toHaveLength(1);
    expect(html.match(/data-slot="members-loading"/g) ?? []).toHaveLength(1);
    expect(html).toContain("Invite member");
    expect(html).toContain("Search members");
    expect(html).toContain("Last active");

    await expect(
      page.getByRole("heading", { level: 1, name: "Members" }),
    ).toBeVisible();
    await expect(
      page.getByRole("searchbox", { name: "Search members" }),
    ).toBeVisible();
    await expect(page.getByText("Loading members")).toHaveCount(0);
    await expect(page.locator("[data-member-row]")).toHaveCount(4);
  });

  test("1440 keeps the six-column grid, 64px rows, the 1176 panel and a toolbar above it", async ({
    page,
    request,
  }) => {
    await seedExtraMembers();
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);

    const panel = page.locator("[data-members-list]");
    const panelBox = await box(panel);
    expect(Math.round(panelBox.width)).toBe(1176);
    expect(Math.round(panelBox.y)).toBe(218);
    expect(Math.round(panelBox.height)).toBeGreaterThanOrEqual(600);
    expect(Math.round(panelBox.height)).toBeLessThanOrEqual(625);

    const searchBox = await box(
      page.getByRole("searchbox", { name: "Search members" }),
    );
    expect(Math.round(searchBox.width)).toBe(320);
    expect(searchBox.y + searchBox.height).toBeLessThan(panelBox.y);

    const rowBox = await box(page.locator("[data-member-row]").first());
    expect(Math.round(rowBox.height)).toBe(64);

    const rowGrid = await page
      .locator("[data-member-row]")
      .first()
      .evaluate((element) => getComputedStyle(element).gridTemplateColumns);
    expect(rowGrid.trim().split(/\s+/)).toHaveLength(6);

    await expect(
      page
        .locator("[data-members-list] [data-admin-header]")
        .getByText("Member", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Pagination" }),
    ).toBeVisible();
    const railBox = await box(page.locator("aside"));
    expect(Math.round(railBox.width)).toBe(200);
  });

  test("834 stacks record cards with no table header and no horizontal overflow", async ({
    page,
    request,
  }) => {
    await seedExtraMembers();
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 834, height: 900 });
    await open(page);

    await expect(
      page.locator("[data-members-list] [data-admin-header]"),
    ).toBeHidden();
    const row = page.locator("[data-member-row]").first();
    await expect(row).toBeVisible();
    expect(
      await row.evaluate((element) => getComputedStyle(element).display),
    ).toBe("flex");
    const card = await row.evaluate((element) => {
      const parent = element.parentElement;
      if (!parent) throw new Error("missing member card");
      const style = getComputedStyle(parent);
      return {
        radius: style.borderRadius,
        borderWidth: style.borderTopWidth,
        background: style.backgroundColor,
      };
    });
    expect(card.radius).toBe("12px");
    expect(card.borderWidth).toBe("1px");
    expect(card.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(
      await page
        .locator("[data-members-list] ul")
        .evaluate((element) => getComputedStyle(element).rowGap),
    ).toBe("8px");
    await expect(row).toContainText(/Added\s+\d/);
    await expect(row).toContainText(/Last active\s+\d/);
    await expect(
      page.getByRole("navigation", { name: "Pagination" }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(834);
  });

  test("390 stacks record cards, keeps Invite member inline, opens the row menu as a sheet and keeps the pager at the foot", async ({
    page,
    request,
  }) => {
    await seedExtraMembers();
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);

    await expect(
      page.locator("[data-members-list] [data-admin-header]"),
    ).toBeHidden();
    const headingBox = await box(
      page.getByRole("heading", { level: 1, name: "Members" }),
    );
    const inviteBox = await box(
      page.getByRole("link", { name: "Invite member" }),
    );
    expect(inviteBox.width).toBeLessThan(200);
    expect(inviteBox.x).toBeGreaterThan(headingBox.x + headingBox.width);
    expect(inviteBox.y).toBeLessThan(headingBox.y + headingBox.height);
    await expect(
      page.getByRole("navigation", { name: "Staff navigation" }),
    ).toBeHidden();
    await expect(page.getByRole("button", { name: "Filters" })).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Filter by role" }),
    ).toBeHidden();
    const rows = page.locator("[data-member-row]");
    await expect(rows.first()).toBeVisible();
    expect(
      await rows
        .first()
        .evaluate((element) => getComputedStyle(element).display),
    ).toBe("flex");
    const card = await rows.first().evaluate((element) => {
      const parent = element.parentElement;
      if (!parent) throw new Error("missing member card");
      const style = getComputedStyle(parent);
      return { radius: style.borderRadius, borderWidth: style.borderTopWidth };
    });
    expect(card.radius).toBe("12px");
    expect(card.borderWidth).toBe("1px");
    expect(
      await page
        .locator("[data-members-list] ul")
        .evaluate((element) => getComputedStyle(element).rowGap),
    ).toBe("8px");
    await expect(rows.first()).toContainText(/Added\s+\d/);
    await expect(rows.first()).toContainText(/Last active\s+\d/);

    const pager = page.getByRole("navigation", { name: "Pagination" });
    await expect(pager).toBeVisible();
    const panelBox = await box(page.locator("[data-members-list]"));
    const pagerBox = await box(pager);
    expect(pagerBox.y + pagerBox.height).toBeLessThanOrEqual(
      panelBox.y + panelBox.height + 1,
    );

    const trigger = page.getByRole("button", {
      name: "Actions for Bob Agent",
    });
    await trigger.click();
    const sheet = menu(page, "Bob Agent");
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute("data-slot", "sheet-content");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("320 keeps the suspend confirmation inside the viewport gutter", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), admin);
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page);

    await page.getByRole("button", { name: "Actions for Bob Agent" }).click();
    await menu(page, "Bob Agent")
      .getByRole("button", { name: "Suspend member" })
      .click();

    const dialog = page.getByRole("alertdialog", {
      name: "Suspend Bob Agent?",
    });
    await expect(dialog).toBeVisible();

    const dialogBox = await box(dialog);
    expect(Math.round(dialogBox.x)).toBe(16);
    expect(Math.round(dialogBox.width)).toBe(288);
    expect(Math.round(dialogBox.x + dialogBox.width)).toBe(304);
    expect(Math.round(dialogBox.y)).toBeGreaterThanOrEqual(0);
    expect(Math.round(dialogBox.y + dialogBox.height)).toBeLessThanOrEqual(568);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);

    await page.keyboard.press("Escape");
  });
});
