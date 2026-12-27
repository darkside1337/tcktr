import { type Locator } from "@playwright/test";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box } from "@/tests/support/geometry";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

async function expectTouchTarget(locator: Locator) {
  // A revalidated row can be attached before it is visible; measuring then
  // yields a null box, not a small one.
  await expect(locator).toBeVisible();
  const measured = await box(locator);
  expect(measured.height).toBeGreaterThanOrEqual(44);
  expect(measured.width).toBeGreaterThanOrEqual(44);
}

test.describe("P-12 and P-11 at 390 on a coarse pointer", () => {
  let run: Run;
  let customer: E2eUser;
  let orgSlug: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    customer = await run.createUser(
      "mobile-create-customer",
      "Mobile Create Customer",
    );

    orgSlug = `e2e-${run.id}-mobile-create`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Mobile Create`,
      slug: orgSlug,
      members: [{ userId: customer.id, role: "customer" }],
    });
  });

  test("the create form and the detail fit 390 and keep 44px targets", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets`);

    await page.getByRole("link", { name: "New request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/new`);
    await expect(
      page.getByRole("heading", { level: 1, name: "New request" }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);

    await expectTouchTarget(
      page.locator("main").getByRole("link", { name: "My requests" }),
    );
    await expectTouchTarget(page.getByLabel("Subject (required)"));
    await expectTouchTarget(page.getByLabel("Description (required)"));
    await expectTouchTarget(page.locator("[data-attachment-dropzone]"));
    await expectTouchTarget(page.getByRole("link", { name: "Cancel" }));
    await expectTouchTarget(
      page.getByRole("button", { name: "Submit request" }),
    );
    await expectNoBlockingAxe(page);

    await page.getByLabel("Subject (required)").fill("Mobile request");
    await page.getByLabel("Description (required)").fill("Created at 390.");
    await page.getByRole("button", { name: "Submit request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/1`);

    await expect(
      page.getByRole("heading", { level: 1, name: "Mobile request" }),
    ).toBeVisible();
    await expect(page.getByText("TCK-1", { exact: true })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);

    await expectTouchTarget(
      page.locator("main").getByRole("link", { name: "My requests" }),
    );
    const composer = page.getByRole("textbox", { name: "Reply" });
    await expect(composer).toBeEnabled();
    await expectTouchTarget(composer);
    await expectTouchTarget(page.getByRole("button", { name: "Send reply" }));

    await composer.fill("A reply from 390.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page.locator('[role="status"][aria-live="polite"]', {
        hasText: "Reply sent",
      }),
    ).toHaveText("Reply sent");
    await expect(
      page.locator("[data-message-entry]", { hasText: "A reply from 390." }),
    ).toHaveCount(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await expectNoBlockingAxe(page);
  });

  test("the phone thread windows older replies behind Load earlier replies", async ({
    page,
    request,
  }) => {
    const ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Long phone thread",
      status: "open",
    });
    const baseIso = "2026-12-10T10:00:00.000Z";
    for (let index = 1; index <= 7; index += 1) {
      await run.seedMessage({
        ticketId,
        authorUserId: customer.id,
        visibility: "public",
        body: `Reply number ${index}.`,
        createdAt: new Date(
          Date.parse(baseIso) + (index - 1) * 1000,
        ).toISOString(),
      });
    }

    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);
    // Desktop always shows the full thread with no truncation control.
    await expect(page.getByText("Reply number 1.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Load earlier replies" }),
    ).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    const loadEarlier = page.getByRole("button", {
      name: "Load earlier replies",
    });
    await expect(loadEarlier).toBeVisible();
    await expectTouchTarget(loadEarlier);
    const oldest = page.locator("[data-message-entry]", {
      hasText: "Reply number 1.",
    });
    await expect(oldest).toBeHidden();
    await expect(page.getByText("Reply number 7.")).toBeVisible();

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
