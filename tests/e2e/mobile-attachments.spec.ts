import type { Locator, Page } from "@playwright/test";
import {
  attachmentRow,
  downloadLink,
  expectDownload,
  selectFiles,
  textPayload,
} from "@/tests/support/attachment-ui";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box } from "@/tests/support/geometry";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

async function expectTouchTarget(locator: Locator) {
  await expect(locator).toBeVisible();
  const measured = await box(locator);
  expect(measured.height).toBeGreaterThanOrEqual(44);
  expect(measured.width).toBeGreaterThanOrEqual(44);
}

async function expectNoHorizontalOverflow(page: Page, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    width,
  );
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
    await expectNoHorizontalOverflow(page, 390);
    const createAdd = page.locator("[data-attachment-add]");
    await expectTouchTarget(createAdd);

    const createInput = page.locator("#ticket-attachments-input");
    await selectFiles(createInput, [
      textPayload("mobile-note.txt", "Mobile attachment note.\n"),
    ]);
    await expect(attachmentRow(page, "mobile-note.txt")).toContainText(
      "Uploaded",
    );
    await expectNoHorizontalOverflow(page, 390);
    await expectTouchTarget(createAdd);
    await expectTouchTarget(
      page.getByRole("button", { name: "Remove mobile-note.txt" }),
    );

    await page
      .getByLabel("Subject (required)")
      .fill("Mobile attachment request");
    await page
      .getByLabel("Description (required)")
      .fill("Uploaded from a phone width.");
    await page.getByRole("button", { name: "Submit request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/1`);

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Mobile attachment request",
      }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page, 390);

    const publicLink = downloadLink(page, "mobile-note.txt");
    await expect(publicLink).toBeVisible();
    await expectTouchTarget(publicLink);
    await expectDownload(page, publicLink, "mobile-note.txt");

    const replyAdd = page.locator("[data-attachment-add]");
    await expectTouchTarget(replyAdd);
    const replyInput = page.locator("#request-attachments-input");
    await selectFiles(replyInput, [
      textPayload("mobile-reply.txt", "Mobile reply attachment.\n"),
    ]);
    await expect(attachmentRow(page, "mobile-reply.txt")).toContainText(
      "Uploaded",
    );
    await expectNoHorizontalOverflow(page, 390);
    await expectTouchTarget(replyAdd);
    await expectTouchTarget(
      page.getByRole("button", { name: "Remove mobile-reply.txt" }),
    );

    await page
      .getByRole("textbox", { name: "Reply" })
      .fill("Reply with a mobile file.");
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
    await expectNoHorizontalOverflow(page, 390);

    await expectDownload(page, replyLink, "mobile-reply.txt");

    const publicResponse = await page
      .context()
      .request.get(`/o/${orgSlug}/tickets/1`);
    expect(publicResponse.status()).toBe(200);
    await expectNoBlockingAxe(page);
  });

  test("a long filename truncates on one line instead of breaking mid-word", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/tickets/new`);

    const longName =
      "a-very-long-attachment-filename-for-the-wrapping-check-2026.txt";
    await selectFiles(page.locator("#ticket-attachments-input"), [
      textPayload(longName, "Long name file.\n"),
    ]);
    const row = attachmentRow(page, longName);
    await expect(row).toContainText("Uploaded");
    // The name cell truncates (scrollable overflow, one line) rather than
    // wrapping mid-word, and the page never gains a horizontal scrollbar.
    const nameTruncates = await row
      .locator(`p[title="${longName}"]`)
      .evaluate((name) => name.scrollWidth > name.clientWidth);
    expect(nameTruncates).toBe(true);
    await expectNoHorizontalOverflow(page, 390);
    await expectNoBlockingAxe(page);
  });
});
