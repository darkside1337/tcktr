import { randomUUID } from "node:crypto";
import type { Locator } from "@playwright/test";
import { expectNoBlockingAxe } from "../support/axe";
import { box } from "../support/geometry";
import { expect, test, type E2eUser, type Run } from "../support/run";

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
}: {
  run: Run;
  organizationId: string;
  ticketId: string;
  count: number;
  authorId: string;
  staffId: string;
  internalAt?: number[];
  baseIso: string;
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
        : `Reply ${number}.`,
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

    const publicTicket = await run.seedTicket({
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

    const internalTicket = await run.seedTicket({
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
});
