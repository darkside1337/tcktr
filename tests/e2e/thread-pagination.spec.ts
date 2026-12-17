import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expectNoBlockingAxe } from "../support/axe";
import { box } from "../support/geometry";
import { waitForPageHydration } from "../support/hydration";
import { expect, test, type E2eUser, type Run } from "../support/run";

type ServerReference = { filename?: string; exportedName?: string };
type ServerReferenceManifest = { node: Record<string, ServerReference> };

const LOAD_EARLIER_ACTION =
  "features/conversations/thread-actions.ts#loadEarlierRepliesAction";

let loadEarlierActionIds: Set<string> | undefined;

function loadEarlierIds(): Set<string> {
  if (loadEarlierActionIds) {
    return loadEarlierActionIds;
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
      .filter(
        ([, reference]) =>
          `${reference.filename ?? ""}#${reference.exportedName ?? ""}` ===
          LOAD_EARLIER_ACTION,
      )
      .map(([id]) => id),
  );
  if (ids.size === 0) {
    throw new Error(
      `No load-earlier action id found in ${manifestPath}; the manifest may be stale or the ticket route not yet compiled.`,
    );
  }
  loadEarlierActionIds = ids;
  return loadEarlierActionIds;
}

async function messageBodies(page: Page): Promise<(string | null)[]> {
  return page
    .locator("[data-message-entry]")
    .evaluateAll((entries) =>
      entries.map((entry) => entry.querySelector("p")?.textContent ?? null),
    );
}

async function expectTouchTarget(locator: Locator) {
  const measured = await box(locator);
  expect(measured.height).toBeGreaterThanOrEqual(44);
  expect(measured.width).toBeGreaterThanOrEqual(44);
}

async function seedThread({
  run,
  organizationId,
  ticketId,
  count,
  authorId,
  staffId,
  internalAt = [],
  baseIso,
  bodyPrefix = "Reply",
}: {
  run: Run;
  organizationId: string;
  ticketId: string;
  count: number;
  authorId: string;
  staffId: string;
  internalAt?: number[];
  baseIso: string;
  bodyPrefix?: string;
}): Promise<void> {
  const internal = new Set(internalAt);
  const rows = Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    const id = randomUUID();
    run.track("messages", id);
    return {
      id,
      visibility: internal.has(number) ? "internal" : "public",
      authorId: internal.has(number) ? staffId : authorId,
      body: internal.has(number)
        ? `Internal note ${number}.`
        : `${bodyPrefix} ${number}.`,
      createdAt: new Date(Date.parse(baseIso) + index * 1000).toISOString(),
    };
  });

  await run.pg.query(
    `insert into public.messages
       (id, organization_id, ticket_id, author_user_id, visibility, body, created_at)
     select id, $1::uuid, $2::uuid, author_id, visibility, body, created_at
       from unnest(
         $3::uuid[], $4::uuid[], $5::text[], $6::text[], $7::timestamptz[]
       ) as t(id, author_id, visibility, body, created_at)`,
    [
      organizationId,
      ticketId,
      rows.map((row) => row.id),
      rows.map((row) => row.authorId),
      rows.map((row) => row.visibility),
      rows.map((row) => row.body),
      rows.map((row) => row.createdAt),
    ],
  );
}

test.describe("S-05 thread pagination", () => {
  let run: Run;
  let staff: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let organizationId: string;
  let publicTicket: string;
  let internalTicket: string;
  let longTicket: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    staff = await run.createUser("thread-pagination-staff", "Ada Agent");
    customer = await run.createUser(
      "thread-pagination-customer",
      "Cara Customer",
    );

    orgSlug = `e2e-${run.id}-thread-pagination`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Thread Pagination`,
      slug: orgSlug,
      members: [
        { userId: staff.id, role: "owner" },
        { userId: customer.id, role: "customer" },
      ],
    });

    publicTicket = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Long public thread",
      status: "open",
    });
    await seedThread({
      run,
      organizationId,
      ticketId: publicTicket,
      count: 60,
      authorId: customer.id,
      staffId: staff.id,
      baseIso: "2026-12-10T10:00:00.000Z",
    });

    internalTicket = await run.seedTicket({
      organizationId,
      number: 2,
      customerUserId: customer.id,
      subject: "Long mixed thread",
      status: "open",
    });
    await seedThread({
      run,
      organizationId,
      ticketId: internalTicket,
      count: 60,
      authorId: customer.id,
      staffId: staff.id,
      internalAt: [3, 55],
      baseIso: "2026-12-10T11:00:00.000Z",
    });

    longTicket = await run.seedTicket({
      organizationId,
      number: 3,
      customerUserId: customer.id,
      subject: "Very long public thread",
      status: "open",
    });
    await seedThread({
      run,
      organizationId,
      ticketId: longTicket,
      count: 120,
      authorId: customer.id,
      staffId: staff.id,
      baseIso: "2026-12-10T12:00:00.000Z",
    });
  });

  test("customer desktop loads the older page and a reply keeps it", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    await expect(page.getByText("Reply 60.", { exact: true })).toBeVisible();
    await expect(page.getByText("Reply 1.", { exact: true })).toHaveCount(0);
    const loadEarlier = page.getByRole("button", {
      name: "Load earlier replies",
    });
    await expect(loadEarlier).toBeVisible();

    await loadEarlier.click();
    await expect(page.getByText("Reply 1.", { exact: true })).toBeVisible();
    await expect(page.locator("[data-message-entry]")).toHaveCount(60);
    await expect(loadEarlier).toHaveCount(0);
    await expect(page.locator("[data-thread-status]")).toHaveText(
      "Earlier replies loaded",
    );

    await page.getByRole("textbox", { name: "Reply" }).fill("After paging.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page.locator("[data-message-entry]", { hasText: "After paging." }),
    ).toHaveCount(1);
    await expect(page.getByText("Reply 1.", { exact: true })).toBeVisible();
    await expect(page.locator("[data-message-entry]")).toHaveCount(61);
    await expectNoBlockingAxe(page);
  });

  test("customer phone loads and reveals the older page at 390", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    const loadEarlier = page.getByRole("button", {
      name: "Load earlier replies",
    });
    await expect(loadEarlier).toBeVisible();
    await expectTouchTarget(loadEarlier);
    const oldest = page.locator("[data-message-entry]", {
      hasText: "Reply 1.",
    });
    await expect(oldest).toBeHidden();
    await expect(page.getByText("Reply 60.", { exact: true })).toBeVisible();

    await loadEarlier.click();
    await expect(oldest).toBeVisible();
    await expect(page.locator("[data-message-entry]")).toHaveCount(60);
    await expect(loadEarlier).toHaveCount(0);
    await expect(oldest).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await expectNoBlockingAxe(page);
  });

  test("staff loads an older page containing an internal note", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/2`);

    await expect(page.getByText("Internal note 55.")).toBeVisible();
    await expect(page.getByText("Internal note 3.")).toHaveCount(0);
    const loadEarlier = page.getByRole("button", {
      name: "Load earlier messages",
    });
    await expect(loadEarlier).toBeVisible();

    await loadEarlier.click();
    await expect(page.getByText("Internal note 3.")).toBeVisible();
    await expect(page.locator("[data-message-entry]")).toHaveCount(60);
    await expect(loadEarlier).toHaveCount(0);
    await expect(page.locator("[data-staff-thread]")).toHaveCount(1);
    await expect(page.locator("[data-thread-status]")).toHaveText(
      "Earlier replies loaded",
    );
    await expectNoBlockingAxe(page);
  });

  test("customer never receives internal notes on any loaded page", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/2`);

    await expect(page.locator("[data-message-entry]")).toHaveCount(50);
    await page.getByRole("button", { name: "Load earlier replies" }).click();
    await expect(page.getByText("Reply 1.", { exact: true })).toBeVisible();
    await expect(page.locator("[data-message-entry]")).toHaveCount(58);
    await expect(page.getByText("Internal note 3.")).toHaveCount(0);
    await expect(page.getByText("Internal note 55.")).toHaveCount(0);
    await expectNoBlockingAxe(page);
  });

  test("staff keeps focus on the control until the final page loads", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/3`);
    await waitForPageHydration(page);

    const loadEarlier = page.getByRole("button", {
      name: "Load earlier messages",
    });
    await expect(loadEarlier).toBeVisible();
    await loadEarlier.click();

    await expect(page.locator("[data-message-entry]")).toHaveCount(100);
    await expect(loadEarlier).toBeVisible();
    await expect(loadEarlier).toHaveAttribute("aria-disabled", "false");
    await expect(loadEarlier).toBeFocused();
    await expect(page.getByText("Reply 120.", { exact: true })).toBeVisible();

    await loadEarlier.click();
    await expect(loadEarlier).toHaveCount(0);
    await expect(page.locator("[data-message-entry]")).toHaveCount(120);
    const oldest = page.locator("[data-message-entry]").first();
    await expect(oldest).toContainText("Reply 1.");
    await expect(oldest).toBeFocused();
    await expectNoBlockingAxe(page);
  });

  test("customer keeps focus on the control until the final page loads", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/3`);
    await waitForPageHydration(page);

    const loadEarlier = page.getByRole("button", {
      name: "Load earlier replies",
    });
    await expect(loadEarlier).toBeVisible();
    await loadEarlier.click();

    await expect(page.locator("[data-message-entry]")).toHaveCount(100);
    await expect(loadEarlier).toBeVisible();
    await expect(loadEarlier).toHaveAttribute("aria-disabled", "false");
    await expect(loadEarlier).toBeFocused();

    await loadEarlier.click();
    await expect(loadEarlier).toHaveCount(0);
    await expect(page.locator("[data-message-entry]")).toHaveCount(120);
    const oldest = page.locator("[data-message-entry]").first();
    await expect(oldest).toContainText("Reply 1.");
    await expect(oldest).toBeFocused();
    await expectNoBlockingAxe(page);
  });

  test("a failed earlier load clears its scroll anchor before a later refresh", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), staff);
    await page.setViewportSize({ width: 1440, height: 900 });

    let blocked = true;
    let aborted = 0;
    await page.route(`**/o/${orgSlug}/tickets/2`, async (route) => {
      const posted = route.request();
      const action = posted.headers()["next-action"];
      if (
        blocked &&
        posted.method() === "POST" &&
        action &&
        loadEarlierIds().has(action)
      ) {
        aborted += 1;
        await route.abort("failed");
        return;
      }
      await route.continue();
    });

    await page.goto(`/o/${orgSlug}/tickets/2`);
    await waitForPageHydration(page);

    const list = page.locator("[data-staff-thread]");
    expect(
      await list.evaluate(
        (element) => element.scrollHeight > element.clientHeight + 200,
      ),
    ).toBe(true);
    await list.evaluate((element) => {
      element.scrollTop = 100;
    });

    const loadEarlier = page.getByRole("button", {
      name: "Load earlier messages",
    });
    await loadEarlier.click();
    await expect(page.locator("[data-thread-status]")).toHaveText(
      "Earlier replies could not be loaded. Try again.",
    );
    expect(aborted).toBe(1);
    await expect(loadEarlier).toBeFocused();
    await list.evaluate((element) => {
      element.scrollTop = 120;
    });

    await run.seedMessage({
      ticketId: internalTicket,
      authorUserId: staff.id,
      visibility: "public",
      body: "Fresh after failed load.",
    });
    await page
      .locator("[data-ticket-rail]")
      .getByRole("button", { name: "Change Priority" })
      .click();
    const priorityEditor = page.locator('[data-rail-editor="priority"]');
    await expect(priorityEditor).toBeVisible();
    await priorityEditor
      .locator(
        '[data-detail-radiogroup="priority"] label[data-detail-choice]',
        {
          hasText: "High",
        },
      )
      .click();

    await expect(
      page.locator("[data-message-entry]", {
        hasText: "Fresh after failed load.",
      }),
    ).toHaveCount(1);
    await expect(page.locator("[data-message-entry]")).toHaveCount(51);
    await expect
      .poll(() => list.evaluate((element) => Math.round(element.scrollTop)))
      .toBe(120);
    await expectNoBlockingAxe(page);
  });

  test("a held earlier load anchors its page before a later reply refresh", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });

    let releaseLoad = () => {};
    const loadGate = new Promise<void>((resolve) => {
      releaseLoad = resolve;
    });
    let held = false;
    await page.route(`**/o/${orgSlug}/tickets/3`, async (route) => {
      const posted = route.request();
      const action = posted.headers()["next-action"];
      if (
        !held &&
        posted.method() === "POST" &&
        action &&
        loadEarlierIds().has(action)
      ) {
        held = true;
        await loadGate;
      }
      await route.continue();
    });

    await page.goto(`/o/${orgSlug}/tickets/3`);
    await waitForPageHydration(page);

    const list = page.locator("[data-customer-thread]");
    expect(
      await list.evaluate(
        (element) => element.scrollHeight > element.clientHeight + 200,
      ),
    ).toBe(true);
    await list.evaluate((element) => {
      element.scrollTop = 100;
    });
    const preloadHeight = await list.evaluate(
      (element) => element.scrollHeight,
    );

    const loadEarlier = page.getByRole("button", {
      name: "Load earlier replies",
    });
    await loadEarlier.click();
    await expect.poll(() => held).toBe(true);
    await expect(loadEarlier).toHaveAttribute("aria-disabled", "true");
    await expect(loadEarlier).toBeFocused();

    // The Next action queue serializes replies behind the held load, so the
    // race is exercised as a held load released into a reply refresh. The
    // earlier page must keep the boundary row and only the unseen reply is
    // merged into the newest window afterwards.
    releaseLoad();
    await expect(page.locator("[data-message-entry]")).toHaveCount(100);
    await expect(loadEarlier).toBeVisible();
    await expect(loadEarlier).toBeFocused();
    await expect
      .poll(() => list.evaluate((element) => Math.round(element.scrollTop)))
      .toBe(
        Math.round(
          100 +
            (await list.evaluate((element) => element.scrollHeight)) -
            preloadHeight,
        ),
      );
    await expect(page.getByText("Reply 21.", { exact: true })).toHaveCount(1);

    await page.getByRole("textbox", { name: "Reply" }).fill("After race.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page.locator("[data-message-entry]", { hasText: "After race." }),
    ).toHaveCount(1);
    await expect(page.locator("[data-message-entry]")).toHaveCount(101);
    await expect(page.getByText("Reply 21.", { exact: true })).toHaveCount(1);
    const bodies = await messageBodies(page);
    expect(bodies).toHaveLength(101);
    expect(new Set(bodies).size).toBe(101);
    expect(bodies[0]).toBe("Reply 21.");
    expect(bodies).toContain("Reply 71.");
    expect(bodies.at(-1)).toBe("After race.");
    await expectNoBlockingAxe(page);
  });

  test("a refresh with more than a page of new messages resets without gaps or duplicates", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await waitForPageHydration(page);

    await page.getByRole("button", { name: "Load earlier replies" }).click();
    await expect(page.locator("[data-message-entry]")).toHaveCount(60);
    await expect(page.getByText("Reply 1.", { exact: true })).toBeVisible();

    await seedThread({
      run,
      organizationId,
      ticketId: publicTicket,
      count: 55,
      authorId: customer.id,
      staffId: staff.id,
      baseIso: "2026-12-11T10:00:00.000Z",
      bodyPrefix: "New reply",
    });

    await page
      .getByRole("textbox", { name: "Reply" })
      .fill("After bulk refresh.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page.locator("[data-message-entry]", { hasText: "After bulk refresh." }),
    ).toHaveCount(1);

    const loadEarlier = page.getByRole("button", {
      name: "Load earlier replies",
    });
    await expect(page.locator("[data-message-entry]")).toHaveCount(50);
    await expect(loadEarlier).toBeVisible();
    await expect(page.getByText("New reply 7.", { exact: true })).toBeVisible();
    await expect(page.getByText("New reply 6.", { exact: true })).toHaveCount(
      0,
    );
    await expect(page.getByText("Reply 60.", { exact: true })).toHaveCount(0);

    await loadEarlier.click();
    await expect(page.locator("[data-message-entry]")).toHaveCount(100);
    await expect(page.getByText("New reply 6.", { exact: true })).toBeVisible();
    await expect(page.getByText("Reply 60.", { exact: true })).toBeVisible();
    await expect(page.getByText("Reply 17.", { exact: true })).toBeVisible();

    await loadEarlier.click();
    await expect(page.locator("[data-message-entry]")).toHaveCount(116);
    await expect(loadEarlier).toHaveCount(0);
    const bodies = await messageBodies(page);
    expect(bodies).toHaveLength(116);
    expect(new Set(bodies).size).toBe(116);
    expect(bodies[0]).toBe("Reply 1.");
    expect(bodies).toContain("New reply 1.");
    expect(bodies.at(-1)).toBe("After bulk refresh.");
    await expectNoBlockingAxe(page);
  });
});
