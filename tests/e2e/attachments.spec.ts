import type { Locator, Page } from "@playwright/test";
import { expectNoBlockingAxe } from "../support/axe";
import { waitForHydration } from "../support/hydration";
import { expect, test, type E2eUser, type Run } from "../support/run";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const PDF_BYTES = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
  "ascii",
);
const TXT_BYTES = Buffer.from("Hello from the attachment journey.\n", "utf8");

const UPLOAD_FAILED_NOTICE = "The file could not be uploaded. Try again.";
const TYPE_REJECTION_NOTICE =
  "This file type is not supported. Use PNG, JPEG, WebP, GIF, PDF, TXT, CSV or MD.";

type UploadPayload = {
  name: string;
  mimeType: string;
  buffer: Buffer;
};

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

async function selectFiles(input: Locator, files: UploadPayload[]) {
  await waitForHydration(input);
  await input.setInputFiles(files);
}

const VALID_NOTE: UploadPayload = {
  name: "note.txt",
  mimeType: "text/plain",
  buffer: TXT_BYTES,
};

const VALID_PNG: UploadPayload = {
  name: "pixel.png",
  mimeType: "image/png",
  buffer: PNG_1X1,
};

const VALID_PDF: UploadPayload = {
  name: "triage.pdf",
  mimeType: "application/pdf",
  buffer: PDF_BYTES,
};

test.describe("S-08 attachment journeys", () => {
  let run: Run;
  let owner: E2eUser;
  let agent: E2eUser;
  let customer: E2eUser;
  let otherCustomer: E2eUser;
  let orgSlug: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("attachment-owner", "Owen Owner");
    agent = await run.createUser("attachment-agent", "Ada Agent");
    customer = await run.createUser("attachment-customer", "Cara Customer");
    otherCustomer = await run.createUser(
      "attachment-other",
      "Nia Other Customer",
    );

    orgSlug = `e2e-${run.id}-attachments`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Attachments`,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: agent.id, role: "agent" },
        { userId: customer.id, role: "customer" },
        { userId: otherCustomer.id, role: "customer" },
      ],
    });
  });

  test("a customer uploads two files and a staff internal-note attachment stays staff-only", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/new`);

    await expect(
      page.getByRole("heading", { level: 1, name: "New request" }),
    ).toBeVisible();
    const fileInput = page.getByLabel("Add files");
    await selectFiles(fileInput, [VALID_NOTE, VALID_PNG]);

    await expect(attachmentRow(page, "note.txt")).toContainText("Uploaded");
    await expect(attachmentRow(page, "pixel.png")).toContainText("Uploaded");
    await expect(page.getByText("Uploading", { exact: false })).toHaveCount(0);

    await page.getByLabel("Subject").fill("Two files attached");
    await page
      .getByLabel("Description")
      .fill("Both files belong on the initial request.");
    await page.getByRole("button", { name: "Submit request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/1`);

    await expect(
      page.getByRole("heading", { level: 1, name: "Two files attached" }),
    ).toBeVisible();
    const publicNoteLink = downloadLink(page, "note.txt");
    const publicPngLink = downloadLink(page, "pixel.png");
    await expect(publicNoteLink).toBeVisible();
    await expect(publicPngLink).toBeVisible();

    const publicNoteHref = await publicNoteLink.getAttribute("href");
    const publicPngHref = await publicPngLink.getAttribute("href");
    expect(publicNoteHref).toMatch(
      /^\/api\/attachments\/[0-9a-f-]+\/download$/,
    );
    expect(publicPngHref).toMatch(/^\/api\/attachments\/[0-9a-f-]+\/download$/);

    const downloadPromise = page.waitForEvent("download");
    await publicNoteLink.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("note.txt");
    expect(await download.failure()).toBeNull();

    const redirect = await page
      .context()
      .request.get(publicNoteHref as string, { maxRedirects: 0 });
    expect(redirect.status()).toBe(302);
    expect(redirect.headers()["cache-control"]).toContain("no-store");
    const signedUrl = redirect.headers()["location"];
    expect(signedUrl).toBeTruthy();
    const signedResponse = await page
      .context()
      .request.get(signedUrl as string);
    expect(signedResponse.status()).toBe(200);
    expect(signedResponse.headers()["content-disposition"]).toMatch(
      /attachment/i,
    );
    expect(signedResponse.headers()["content-disposition"]).toContain(
      "note.txt",
    );
    expect((await signedResponse.body()).equals(TXT_BYTES)).toBe(true);

    for (const [href, expected] of [
      [publicNoteHref, TXT_BYTES],
      [publicPngHref, PNG_1X1],
    ] as const) {
      const response = await page.context().request.get(href as string);
      expect(response.status()).toBe(200);
      expect((await response.body()).equals(expected)).toBe(true);
    }

    await run.signIn(request, page.context(), agent);
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Two files attached" }),
    ).toBeVisible();
    await page.getByRole("tab", { name: "Internal note" }).click();
    const internalInput = page
      .locator("#reply-panel-internal")
      .getByLabel("Add files");
    await selectFiles(internalInput, [VALID_PDF]);
    await expect(
      attachmentRow(page.locator("#reply-panel-internal"), "triage.pdf"),
    ).toContainText("Uploaded");

    await page
      .locator("#reply-body-internal")
      .fill("Staff triage note with a file.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page
        .locator("[data-reply-composer-live]")
        .locator('[role="status"][aria-live="polite"]'),
    ).toHaveText("Internal note added");

    const internalEntry = page.locator(
      '[data-message-entry][data-visibility="internal"]',
    );
    await expect(internalEntry).toContainText("Staff triage note with a file.");
    await expect(internalEntry).toContainText("Only staff can see this");
    const internalLink = downloadLink(internalEntry, "triage.pdf");
    await expect(internalLink).toBeVisible();
    const internalHref = await internalLink.getAttribute("href");
    expect(internalHref).toMatch(/^\/api\/attachments\/[0-9a-f-]+\/download$/);
    const internalResponse = await page
      .context()
      .request.get(internalHref as string);
    expect(internalResponse.status()).toBe(200);
    expect((await internalResponse.body()).equals(PDF_BYTES)).toBe(true);

    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await expect(page.getByText("Staff triage note with a file.")).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("link", { name: /^Download triage\.pdf/ }),
    ).toHaveCount(0);
    await expect(page.locator(`a[href="${internalHref}"]`)).toHaveCount(0);
    await expect(downloadLink(page, "note.txt")).toBeVisible();
    await expect(downloadLink(page, "pixel.png")).toBeVisible();

    await run.signIn(request, page.context(), otherCustomer);
    const otherPublic = await page
      .context()
      .request.get(publicNoteHref as string);
    expect(otherPublic.status()).toBe(404);
    const otherInternal = await page
      .context()
      .request.get(internalHref as string);
    expect(otherInternal.status()).toBe(404);

    await run.signIn(request, page.context(), customer);
    const customerInternal = await page
      .context()
      .request.get(internalHref as string);
    expect(customerInternal.status()).toBe(404);
    const customerPublic = await page
      .context()
      .request.get(publicPngHref as string);
    expect(customerPublic.status()).toBe(200);
    expect((await customerPublic.body()).equals(PNG_1X1)).toBe(true);
  });

  test("a locally rejected file shows its notice, can be removed, and does not block submit", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/new`);

    const fileInput = page.getByLabel("Add files");
    await selectFiles(fileInput, [
      {
        name: "malware.exe",
        mimeType: "application/octet-stream",
        buffer: Buffer.from("MZ not an allowed attachment", "utf8"),
      },
    ]);

    const rejected = attachmentRow(page, "malware.exe");
    await expect(rejected).toContainText(TYPE_REJECTION_NOTICE);
    await expect(
      rejected.getByRole("button", { name: "Try again malware.exe" }),
    ).toHaveCount(0);
    const remove = page.getByRole("button", { name: "Remove malware.exe" });
    await expect(remove).toBeVisible();
    await remove.click();
    await expect(attachmentRow(page, "malware.exe")).toHaveCount(0);
    await expect(fileInput).toBeFocused();
    await expect(page.locator('input[name="attachmentIds"]')).toHaveCount(0);

    await page.getByLabel("Subject").fill("No attachment needed");
    await page
      .getByLabel("Description")
      .fill("Submitted after removing a file.");
    await page.getByRole("button", { name: "Submit request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/1`);
    await expect(
      page.getByRole("heading", { level: 1, name: "No attachment needed" }),
    ).toBeVisible();
    await expect(page.locator("[data-attachment-row]")).toHaveCount(0);

    const attachments = await run.pg.query<{ count: number }>(
      "select count(*)::int as count from public.message_attachments where organization_id = $1",
      [organizationId],
    );
    expect(attachments.rows[0].count).toBe(0);
  });

  test("a failed upload offers Try again and the retry succeeds", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/new`);

    let abortedFirstPut = false;
    const uploadRoute = /\/storage\/v1\/object\/attachments\//;
    await page.route(uploadRoute, async (route) => {
      if (route.request().method() === "POST" && !abortedFirstPut) {
        abortedFirstPut = true;
        await route.abort("failed");
        return;
      }
      await route.continue();
    });

    const fileInput = page.getByLabel("Add files");
    await selectFiles(fileInput, [VALID_NOTE]);

    const row = attachmentRow(page, "note.txt");
    await expect(row).toContainText(UPLOAD_FAILED_NOTICE);
    const retry = page.getByRole("button", { name: "Try again note.txt" });
    await expect(retry).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Remove note.txt" }),
    ).toBeVisible();
    await retry.click();

    await expect(row).toContainText("Uploaded");
    expect(abortedFirstPut).toBe(true);
    await page.unroute(uploadRoute);
  });

  test("an internal-note file never submits with a public reply and survives the switch", async ({
    page,
    request,
  }) => {
    const ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Attachment tab isolation",
      status: "open",
    });
    await run.seedMessage({
      ticketId,
      authorUserId: customer.id,
      visibility: "public",
      body: "Initial public message.",
    });

    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    await page.getByRole("tab", { name: "Internal note" }).click();
    const internalInput = page
      .locator("#reply-panel-internal")
      .getByLabel("Add files");
    await selectFiles(internalInput, [
      {
        name: "triage.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("Internal triage file.\n", "utf8"),
      },
    ]);
    const internalRow = attachmentRow(
      page.locator("#reply-panel-internal"),
      "triage.txt",
    );
    await expect(internalRow).toContainText("Uploaded");
    await expect(page.locator('input[name="attachmentIds"]')).toHaveCount(1);

    await page.getByRole("tab", { name: "Public reply" }).click();
    await expect(page.locator('input[name="attachmentIds"]')).toHaveCount(0);
    await page
      .locator("#reply-body-public")
      .fill("Public reply with no file attached.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page
        .locator("[data-reply-composer-live]")
        .locator('[role="status"][aria-live="polite"]'),
    ).toHaveText("Reply sent");

    const publicEntry = page.locator(
      '[data-message-entry][data-visibility="public"]',
      { hasText: "Public reply with no file attached." },
    );
    await expect(publicEntry).toBeVisible();
    await expect(publicEntry.locator("[data-attachment-row]")).toHaveCount(0);

    await page.getByRole("tab", { name: "Internal note" }).click();
    await expect(
      attachmentRow(page.locator("#reply-panel-internal"), "triage.txt"),
    ).toContainText("Uploaded");
    await expect(page.locator('input[name="attachmentIds"]')).toHaveCount(1);
    await page
      .locator("#reply-body-internal")
      .fill("Internal note with the kept file.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page
        .locator("[data-reply-composer-live]")
        .locator('[role="status"][aria-live="polite"]'),
    ).toHaveText("Internal note added");

    const internalEntry = page.locator(
      '[data-message-entry][data-visibility="internal"]',
      { hasText: "Internal note with the kept file." },
    );
    await expect(internalEntry).toBeVisible();
    await expect(downloadLink(internalEntry, "triage.txt")).toBeVisible();

    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await expect(
      page.getByText("Public reply with no file attached."),
    ).toBeVisible();
    await expect(page.locator("[data-attachment-row]")).toHaveCount(0);
    await expect(
      page.getByText("Internal note with the kept file."),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /^Download triage\.txt/ }),
    ).toHaveCount(0);
  });

  test("P-12, P-11 and P-10 pass axe with uploaded and rejected rows present", async ({
    page,
    request,
  }) => {
    const rejectedFile: UploadPayload = {
      name: "archive.zip",
      mimeType: "application/zip",
      buffer: Buffer.from("PK\u0003\u0004 not allowed", "utf8"),
    };

    await run.signIn(request, page.context(), customer);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/new`);

    const createInput = page.getByLabel("Add files");
    await selectFiles(createInput, [VALID_NOTE, rejectedFile]);
    await expect(attachmentRow(page, "note.txt")).toContainText("Uploaded");
    await expect(attachmentRow(page, "archive.zip")).toContainText(
      TYPE_REJECTION_NOTICE,
    );
    await expectNoBlockingAxe(page);

    await page.getByLabel("Subject").fill("Accessible attachments");
    await page.getByLabel("Description").fill("Created with a rejected row.");
    await page.getByRole("button", { name: "Submit request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/1`);

    const replyInput = page.getByLabel("Add files");
    await selectFiles(replyInput, [
      {
        name: "reply.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("A reply file.\n", "utf8"),
      },
      { ...rejectedFile, name: "reply.zip" },
    ]);
    await expect(attachmentRow(page, "reply.txt")).toContainText("Uploaded");
    await expect(attachmentRow(page, "reply.zip")).toContainText(
      TYPE_REJECTION_NOTICE,
    );
    await expect(downloadLink(page, "note.txt")).toBeVisible();
    await expectNoBlockingAxe(page);

    await run.signIn(request, page.context(), agent);
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await page.getByRole("tab", { name: "Internal note" }).click();
    const internalInput = page
      .locator("#reply-panel-internal")
      .getByLabel("Add files");
    await selectFiles(internalInput, [
      {
        name: "internal.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("An internal file.\n", "utf8"),
      },
      { ...rejectedFile, name: "internal.zip" },
    ]);
    const internalPanel = page.locator("#reply-panel-internal");
    await expect(attachmentRow(internalPanel, "internal.txt")).toContainText(
      "Uploaded",
    );
    await expect(attachmentRow(internalPanel, "internal.zip")).toContainText(
      TYPE_REJECTION_NOTICE,
    );
    await expectNoBlockingAxe(page);
  });
});
