import type { Locator, Page } from "@playwright/test";
import { expectNoBlockingAxe } from "../support/axe";
import { box } from "../support/geometry";
import { waitForHydration } from "../support/hydration";
import { expect, test, type E2eUser, type Run } from "../support/run";

const NOTE_BYTES = Buffer.from("Mobile attachment note.\n", "utf8");
const REPLY_BYTES = Buffer.from("Mobile reply attachment.\n", "utf8");

async function expectTouchTarget(locator: Locator) {
  const measured = await box(locator);
  expect(measured.height).toBeGreaterThanOrEqual(44);
  expect(measured.width).toBeGreaterThanOrEqual(44);
}

function attachmentRow(scope: Page | Locator, name: string): Locator {
  return scope
    .locator("[data-attachment-file]")
    .filter({ hasText: name })
    .first();
}

function downloadLink(scope: Page | Locator, name: string): Locator {
  return scope.getByRole("link", {
    name: new RegExp(
      `^Download ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\(`,
    ),
  });
}

test.describe("P-12 and P-11 attachments at 390 on a coarse pointer", () => {
  let run: Run;
  let customer: E2eUser;
  let orgSlug: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    customer = await run.createUser(
      "mobile-attachment-customer",
      "Mobile Attachment Customer",
    );
    orgSlug = `e2e-${run.id}-mobile-attachments`;
    await run.seedOrganization({
      name: `E2E ${run.id} Mobile Attachments`,
      slug: orgSlug,
      members: [{ userId: customer.id, role: "customer" }],
    });
  });

  test("upload and download fit 390 with 44px attachment targets", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets/new`);

    await expect(
      page.getByRole("heading", { level: 1, name: "New request" }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    const createAdd = page.locator("[data-attachment-add]");
    await expectTouchTarget(createAdd);

    const createInput = page.getByLabel("Add files");
    await waitForHydration(createInput);
    await createInput.setInputFiles({
      name: "mobile-note.txt",
      mimeType: "text/plain",
      buffer: NOTE_BYTES,
    });
    await expect(attachmentRow(page, "mobile-note.txt")).toContainText(
      "Uploaded",
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await expectTouchTarget(createAdd);
    await expectTouchTarget(
      page.getByRole("button", { name: "Remove mobile-note.txt" }),
    );

    await page.getByLabel("Subject").fill("Mobile attachment request");
    await page.getByLabel("Description").fill("Uploaded from a phone width.");
    await page.getByRole("button", { name: "Submit request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/1`);

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Mobile attachment request",
      }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);

    const publicLink = downloadLink(page, "mobile-note.txt");
    await expect(publicLink).toBeVisible();
    await expectTouchTarget(publicLink);
    const downloadPromise = page.waitForEvent("download");
    await publicLink.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("mobile-note.txt");

    const replyAdd = page.locator("[data-attachment-add]");
    await expectTouchTarget(replyAdd);
    const replyInput = page.getByLabel("Add files");
    await waitForHydration(replyInput);
    await replyInput.setInputFiles({
      name: "mobile-reply.txt",
      mimeType: "text/plain",
      buffer: REPLY_BYTES,
    });
    await expect(attachmentRow(page, "mobile-reply.txt")).toContainText(
      "Uploaded",
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await expectTouchTarget(replyAdd);
    await expectTouchTarget(
      page.getByRole("button", { name: "Remove mobile-reply.txt" }),
    );

    await page.getByLabel("Write a reply").fill("Reply with a mobile file.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page
        .locator("[data-request-composer-live]")
        .locator('[role="status"][aria-live="polite"]'),
    ).toHaveText("Reply sent");

    const replyEntry = page.locator("[data-message-entry]", {
      hasText: "Reply with a mobile file.",
    });
    await expect(replyEntry).toHaveCount(1);
    const replyLink = downloadLink(replyEntry, "mobile-reply.txt");
    await expect(replyLink).toBeVisible();
    await expectTouchTarget(replyLink);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);

    const replyDownloadPromise = page.waitForEvent("download");
    await replyLink.click();
    const replyDownload = await replyDownloadPromise;
    expect(replyDownload.suggestedFilename()).toBe("mobile-reply.txt");

    const publicResponse = await page
      .context()
      .request.get(`/o/${orgSlug}/tickets/1`);
    expect(publicResponse.status()).toBe(200);
    await expectNoBlockingAxe(page);
  });
});
