import type { Page } from "@playwright/test";
import { expectNoBlockingAxe } from "../support/axe";
import { box } from "../support/geometry";
import { expect, test, type E2eUser, type Run } from "../support/run";
import type {
  TicketPriority,
  TicketStatus,
} from "../../features/tickets/schemas";

// The HTTP-surface exit test: every row over several pages exactly once in a
// stable order, and the filters and search applied through the URL.

async function queueNumbers(page: Page): Promise<number[]> {
  const rows = page.locator('ul[aria-labelledby="queue-list-heading"] a');
  // A client navigation swaps the list for its loading fallback, so wait for
  // the streamed rows before reading them.
  await expect(rows.first()).toBeVisible();
  const text = await rows.allTextContents();
  return text.map((value) => Number(/TCK-(\d+)/.exec(value)?.[1]));
}

async function requestNumbers(page: Page): Promise<number[]> {
  const rows = page.locator("[data-request-row]");
  await expect(rows.first()).toBeVisible();
  const text = await rows.allTextContents();
  return text.map((value) => Number(/TCK-(\d+)/.exec(value)?.[1]));
}

test.describe("S-04 live inbox and request list", () => {
  let run: Run;
  let owner: E2eUser;
  let agent: E2eUser;
  let customerA: E2eUser;
  let customerB: E2eUser;
  let orgSlug: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;

    owner = await run.createUser("inbox-owner", "Omar Owner");
    agent = await run.createUser("inbox-agent", "Ada Agent");
    customerA = await run.createUser("inbox-customer-a", "Cara Customer");
    customerB = await run.createUser("inbox-customer-b", "Nia Customer");

    orgSlug = `e2e-${run.id}-inbox`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Inbox`,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: agent.id, role: "agent" },
        { userId: customerA.id, role: "customer" },
        { userId: customerB.id, role: "customer" },
      ],
    });

    // 21 tickets for A in five blocks, then one for B: the blocks make the
    // exact filter sets checkable, and 22 rows cross three pages.
    for (let number = 1; number <= 21; number += 1) {
      let status: TicketStatus = "open";
      let priority: TicketPriority = "low";
      let assigneeUserId: string | undefined;

      if (number >= 6 && number <= 10) {
        priority = "high";
        assigneeUserId = agent.id;
      } else if (number >= 11 && number <= 15) {
        status = "in_progress";
        priority = "urgent";
        assigneeUserId = owner.id;
      } else if (number >= 16 && number <= 20) {
        status = "resolved";
        priority = "normal";
      } else if (number === 21) {
        status = "closed";
        priority = "normal";
        assigneeUserId = agent.id;
      }

      await run.seedTicket({
        organizationId,
        number,
        customerUserId: customerA.id,
        subject: `Request ${String(number).padStart(2, "0")}`,
        status,
        priority,
        assigneeUserId,
      });
    }

    await run.seedTicket({
      organizationId,
      number: 22,
      customerUserId: customerB.id,
      subject: "Other customer request",
      status: "open",
      priority: "normal",
    });
  });

  test("pagination returns every row once in a stable descending order", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);

    await expect(page.getByText("22 tickets", { exact: true })).toBeVisible();
    await expect(page.getByText("Showing 1–10 of 22")).toBeVisible();
    const first = await queueNumbers(page);
    expect(first).toEqual([22, 21, 20, 19, 18, 17, 16, 15, 14, 13]);

    await page.getByRole("link", { name: "2", exact: true }).click();
    await page.waitForURL((url) => url.searchParams.get("page") === "2");
    await expect(page.getByText("Showing 11–20 of 22")).toBeVisible();
    const second = await queueNumbers(page);
    expect(second).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);

    // A repeated request for the same page is byte-for-byte the same sequence.
    await page.reload();
    expect(await queueNumbers(page)).toEqual(second);
    await page.reload();
    expect(await queueNumbers(page)).toEqual(second);
    expect(new URL(page.url()).searchParams.get("page")).toBe("2");

    await page.getByRole("link", { name: "3", exact: true }).click();
    await page.waitForURL((url) => url.searchParams.get("page") === "3");
    await expect(page.getByText("Showing 21–22 of 22")).toBeVisible();
    const third = await queueNumbers(page);
    expect(third).toEqual([2, 1]);

    // Across the three pages: exactly 22…1, each number once.
    expect([...first, ...second, ...third]).toEqual(
      Array.from({ length: 22 }, (_, index) => 22 - index),
    );
  });

  test("status, priority and assignee narrow the queue through the URL", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.goto(`/o/${orgSlug}/tickets`);

    await page
      .getByRole("combobox", { name: "Filter by status" })
      .selectOption("open");
    await page.waitForURL((url) => url.search === "?status=open");
    await expect(page.getByText("11 tickets", { exact: true })).toBeVisible();
    await expect(page.getByText("Showing 1–10 of 11")).toBeVisible();
    expect(await queueNumbers(page)).toEqual([22, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    await page.getByRole("link", { name: "2", exact: true }).click();
    await page.waitForURL((url) => url.search === "?status=open&page=2");
    expect(await queueNumbers(page)).toEqual([1]);
    await page.getByRole("link", { name: "1", exact: true }).click();
    await page.waitForURL((url) => url.search === "?status=open");

    await page
      .getByRole("combobox", { name: "Filter by priority" })
      .selectOption("high");
    await page.waitForURL((url) => url.search === "?status=open&priority=high");
    expect(await queueNumbers(page)).toEqual([10, 9, 8, 7, 6]);
    await expect(page.getByText("5 tickets", { exact: true })).toBeVisible();

    await page
      .getByRole("combobox", { name: "Filter by assignee" })
      .selectOption(agent.id);
    await page.waitForURL(
      (url) => url.search === `?status=open&priority=high&assignee=${agent.id}`,
    );
    expect(await queueNumbers(page)).toEqual([10, 9, 8, 7, 6]);
    await expect(page.getByText("5 tickets", { exact: true })).toBeVisible();

    // Clear status and priority; the unassigned set spans every block.
    await page
      .getByRole("combobox", { name: "Filter by status" })
      .selectOption("");
    await page.waitForURL(
      (url) => url.search === `?priority=high&assignee=${agent.id}`,
    );
    await page
      .getByRole("combobox", { name: "Filter by priority" })
      .selectOption("");
    await page.waitForURL((url) => url.search === `?assignee=${agent.id}`);
    await page
      .getByRole("combobox", { name: "Filter by assignee" })
      .selectOption("unassigned");
    await page.waitForURL((url) => url.search === "?assignee=unassigned");
    await expect(page.getByText("11 tickets", { exact: true })).toBeVisible();
    expect(await queueNumbers(page)).toEqual([
      22, 20, 19, 18, 17, 16, 5, 4, 3, 2,
    ]);
    await page.getByRole("link", { name: "2", exact: true }).click();
    await page.waitForURL(
      (url) => url.search === "?assignee=unassigned&page=2",
    );
    expect(await queueNumbers(page)).toEqual([1]);
  });

  test("search matches subject and number and keeps the active filters", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.goto(`/o/${orgSlug}/tickets`);
    const search = page.getByRole("searchbox", { name: "Search tickets" });

    await search.fill("Request 07");
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.search === "?q=Request+07");
    expect(await queueNumbers(page)).toEqual([7]);
    await expect(page.getByText("1 ticket", { exact: true })).toBeVisible();

    await search.fill("TCK-7");
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.search === "?q=TCK-7");
    expect(await queueNumbers(page)).toEqual([7]);

    // The status filter joins the address, and the next search keeps it.
    await page
      .getByRole("combobox", { name: "Filter by status" })
      .selectOption("open");
    await page.waitForURL((url) => url.search === "?q=TCK-7&status=open");
    await search.fill("Request 08");
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.search === "?q=Request+08&status=open");
    expect(await queueNumbers(page)).toEqual([8]);
  });

  test("a customer gets only their own requests over three pages", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customerA);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);

    await expect(page.getByText("21 requests", { exact: true })).toBeVisible();
    await expect(page.getByText("Showing 1–10 of 21")).toBeVisible();
    expect(await requestNumbers(page)).toEqual([
      21, 20, 19, 18, 17, 16, 15, 14, 13, 12,
    ]);

    // The customer pager is compact: arrows plus the screen-reader page marker,
    // not numbered links.
    const pager = page.getByRole("navigation", { name: "Pagination" });
    await page.getByRole("link", { name: "Next page" }).click();
    await page.waitForURL((url) => url.searchParams.get("page") === "2");
    expect(await requestNumbers(page)).toEqual([
      11, 10, 9, 8, 7, 6, 5, 4, 3, 2,
    ]);
    await expect(pager.locator('[aria-current="page"]')).toHaveText(
      "Page 2 of 3",
    );

    await page.getByRole("link", { name: "Next page" }).click();
    await page.waitForURL((url) => url.searchParams.get("page") === "3");
    // Customer B's number 22 is never on A's list.
    expect(await requestNumbers(page)).toEqual([1]);
    await expect(pager.locator('[aria-current="page"]')).toHaveText(
      "Page 3 of 3",
    );

    await page.goto(`/o/${orgSlug}/tickets`);
    await page
      .getByRole("searchbox", { name: "Search requests" })
      .fill("other customer");
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.search === "?q=other+customer");
    await expect(
      page.getByText("No requests match these filters"),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Clear filters" }),
    ).toHaveAttribute("href", `/o/${orgSlug}/tickets`);
  });

  test("the second customer sees exactly their one request", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customerB);
    await page.goto(`/o/${orgSlug}/tickets`);

    await expect(page.getByText("1 request", { exact: true })).toBeVisible();
    await expect(page.getByText("Other customer request")).toBeVisible();
    expect(await requestNumbers(page)).toEqual([22]);
  });

  test("the populated and filtered queue keeps its geometry and passes axe", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);
    await expectNoBlockingAxe(page);

    await page.goto(`/o/${orgSlug}/tickets?status=open`);
    await expectNoBlockingAxe(page);

    expect(
      Math.round(
        (await box(page.getByRole("searchbox", { name: "Search tickets" })))
          .height,
      ),
    ).toBe(36);
    for (const name of [
      "Filter by status",
      "Filter by priority",
      "Filter by assignee",
    ]) {
      expect(
        Math.round((await box(page.getByRole("combobox", { name }))).height),
      ).toBe(36);
    }

    const row = page
      .locator('ul[aria-labelledby="queue-list-heading"] a')
      .first();
    expect(Math.round((await box(row)).height)).toBe(56);

    const foot = page
      .getByRole("navigation", { name: "Pagination" })
      .locator("..");
    expect(Math.round((await box(foot)).height)).toBe(56);
  });

  test("at 390 the filters sheet lists status links and applies one", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets`);

    await page.getByRole("button", { name: "Filters" }).click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await expect(sheet).toBeVisible();

    const status = sheet.getByRole("group", { name: "Status" });
    const open = status.getByRole("link", { name: "Open", exact: true });
    await expect(open).toHaveAttribute(
      "href",
      `/o/${orgSlug}/tickets?status=open`,
    );

    await open.click();
    await page.waitForURL((url) => url.search === "?status=open");
    await expect(sheet).toBeHidden();
  });
});
