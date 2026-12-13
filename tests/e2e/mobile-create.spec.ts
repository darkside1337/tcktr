import { type Locator } from "@playwright/test";
import { expectNoBlockingAxe } from "../support/axe";
import { box } from "../support/geometry";
import { expect, test, type E2eUser, type Run } from "../support/run";

async function expectTouchTarget(locator: Locator) {
  const measured = await box(locator);
  expect(measured.height).toBeGreaterThanOrEqual(44);
  expect(measured.width).toBeGreaterThanOrEqual(44);
}

test.describe("P-12 and P-11 at 390 on a coarse pointer", () => {
  let run: Run;
  let customer: E2eUser;
  let orgSlug: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    customer = await run.createUser(
      "mobile-create-customer",
      "Mobile Create Customer",
    );

    orgSlug = `e2e-${run.id}-mobile-create`;
    await run.seedOrganization({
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
      page.getByRole("link", { name: "Back to your requests" }),
    );
    await expectTouchTarget(page.getByLabel("Subject"));
    await expectTouchTarget(page.getByLabel("Description"));
    await expectTouchTarget(page.getByRole("link", { name: "Cancel" }));
    await expectTouchTarget(
      page.getByRole("button", { name: "Submit request" }),
    );
    await expectNoBlockingAxe(page);

    await page.getByLabel("Subject").fill("Mobile request");
    await page.getByLabel("Description").fill("Created at 390.");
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
      page.getByRole("link", { name: "Back to your requests" }),
    );
    const composer = page.getByLabel("Write a reply");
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
});
