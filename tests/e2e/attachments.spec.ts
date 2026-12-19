import type { Page } from "@playwright/test";
import pg from "pg";
import {
  attachmentRow,
  downloadLink,
  expectAttachmentHref,
  expectDownload,
  selectFiles,
  textPayload,
  type UploadPayload,
} from "@/tests/support/attachment-ui";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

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

// The rail status editor used by the closed-attachments journey below:
// hydration proxy, Change expansion, and one tile click.
async function chooseRailStatus(page: Page, label: string) {
  await expect
    .poll(
      () =>
        page.locator("main").evaluate((root) => {
          const hasHandler = (element: Element) =>
            Object.entries(element).some(([key, value]) => {
              if (
                !key.startsWith("__reactProps$") ||
                value === null ||
                typeof value !== "object"
              ) {
                return false;
              }
              const props = value as Record<string, unknown>;
              return (
                typeof props.onClick === "function" ||
                typeof props.onChange === "function" ||
                typeof props.onSubmit === "function"
              );
            });
          return (
            hasHandler(root) ||
            Array.from(root.querySelectorAll("*")).some(hasHandler)
          );
        }),
      { timeout: 15_000 },
    )
    .toBe(true);
  await page
    .locator("[data-ticket-rail]")
    .getByRole("button", { name: "Change Status" })
    .click();
  await page
    .locator('[data-detail-radiogroup="status"] label[data-detail-choice]', {
      hasText: label,
    })
    .click();
}

test.describe("S-08 attachment journeys", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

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
    await page.goto(`/o/${orgSlug}/tickets/new`);

    await expect(
      page.getByRole("heading", { level: 1, name: "New request" }),
    ).toBeVisible();
    const fileInput = page.getByLabel("Choose files");
    await selectFiles(fileInput, [VALID_NOTE, VALID_PNG]);

    await expect(attachmentRow(page, "note.txt")).toContainText("Uploaded");
    await expect(attachmentRow(page, "pixel.png")).toContainText("Uploaded");
    await expect(page.getByText("Uploading", { exact: false })).toHaveCount(0);

    await page.getByLabel("Subject (required)").fill("Two files attached");
    await page
      .getByLabel("Description (required)")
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
    expectAttachmentHref(publicNoteHref);
    expectAttachmentHref(publicPngHref);

    await expectDownload(page, publicNoteLink, "note.txt");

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
    const internalInput = page.locator("#reply-attachments-internal-input");
    await selectFiles(internalInput, [VALID_PDF]);
    await expect(
      attachmentRow(page.locator("[data-reply-composer]"), "triage.pdf"),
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

    // The staff rail lists every ticket attachment (public and internal)
    // and the requester's count in this organisation.
    const railAttachments = page.locator(
      "[data-ticket-rail] [data-ticket-attachments]",
    );
    await expect(
      page.locator("[data-ticket-rail]").getByText("Attachments", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(downloadLink(railAttachments, "triage.pdf")).toBeVisible();
    await expect(downloadLink(railAttachments, "note.txt")).toBeVisible();
    await expect(downloadLink(railAttachments, "pixel.png")).toBeVisible();
    await expect(page.locator("[data-ticket-rail]")).toContainText("1 request");

    const internalHref = await internalLink.getAttribute("href");
    expectAttachmentHref(internalHref);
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
    // The internal filename itself and any storage path stay out of the
    // customer's P-11 DOM entirely.
    await expect(page.getByText("triage.pdf")).toHaveCount(0);
    expect(await page.content()).not.toContain("/object/attachments/");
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
    await page.goto(`/o/${orgSlug}/tickets/new`);

    const fileInput = page.getByLabel("Choose files");
    await selectFiles(fileInput, [
      {
        name: "malware.exe",
        mimeType: "application/octet-stream",
        buffer: Buffer.from("MZ not an allowed attachment", "utf8"),
      },
    ]);

    const rejected = attachmentRow(page, "malware.exe");
    // Reasoned rejections render as an error line above the list, not as
    // inline text inside the row.
    await expect(
      page.locator("[data-attachment-rejection]", {
        hasText: TYPE_REJECTION_NOTICE,
      }),
    ).toBeVisible();
    await expect(rejected).not.toContainText(TYPE_REJECTION_NOTICE);
    await expect(
      rejected.getByRole("button", { name: "Try again malware.exe" }),
    ).toHaveCount(0);
    const remove = page.getByRole("button", { name: "Remove malware.exe" });
    await expect(remove).toBeVisible();
    await remove.click();
    await expect(attachmentRow(page, "malware.exe")).toHaveCount(0);
    await expect(fileInput).toBeFocused();
    await expect(page.locator('input[name="attachmentIds"]')).toHaveCount(0);

    await page.getByLabel("Subject (required)").fill("No attachment needed");
    await page
      .getByLabel("Description (required)")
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

    const fileInput = page.getByLabel("Choose files");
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
    await page.goto(`/o/${orgSlug}/tickets/1`);

    await page.getByRole("tab", { name: "Internal note" }).click();
    const internalInput = page.locator("#reply-attachments-internal-input");
    await selectFiles(internalInput, [
      textPayload("triage.txt", "Internal triage file.\n"),
    ]);
    const internalRow = attachmentRow(
      page.locator("[data-reply-composer]"),
      "triage.txt",
    );
    await expect(internalRow).toContainText("Uploaded");
    await expect(page.locator('input[name="attachmentIds"]')).toHaveCount(1);

    await page.getByRole("tab", { name: "Reply" }).click();
    await expect(page.locator('input[name="attachmentIds"]')).toHaveCount(0);
    await page
      .locator("#reply-body-public")
      .fill("Reply with no file attached.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page
        .locator("[data-reply-composer-live]")
        .locator('[role="status"][aria-live="polite"]'),
    ).toHaveText("Reply sent");

    const publicEntry = page.locator(
      '[data-message-entry][data-visibility="public"]',
      { hasText: "Reply with no file attached." },
    );
    await expect(publicEntry).toBeVisible();
    await expect(publicEntry.locator("[data-attachment-row]")).toHaveCount(0);

    await page.getByRole("tab", { name: "Internal note" }).click();
    await expect(
      attachmentRow(page.locator("[data-reply-composer]"), "triage.txt"),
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
    await expect(page.getByText("Reply with no file attached.")).toBeVisible();
    await expect(page.locator("[data-attachment-row]")).toHaveCount(0);
    await expect(
      page.getByText("Internal note with the kept file."),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /^Download triage\.txt/ }),
    ).toHaveCount(0);
  });

  test("a draft attachment older than 24 hours is pruned with a notice before the next upload", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets/new`);

    const fileInput = page.getByLabel("Choose files");
    const hiddenIds = page.locator('input[name="attachmentIds"]');

    await selectFiles(fileInput, [
      textPayload("stale.txt", "Expired draft file.\n"),
    ]);
    await expect(attachmentRow(page, "stale.txt")).toContainText("Uploaded");
    await expect(hiddenIds).toHaveCount(1);
    const staleId = await hiddenIds.first().inputValue();

    // Age the uploaded row past the 24h draft TTL behind the open draft. The
    // lifecycle trigger makes created_at immutable, so this fixture update
    // disables triggers for its own transaction only on a dedicated connection.
    const db = new pg.Client({
      connectionString: process.env.DIRECT_DATABASE_URL,
    });
    await db.connect();
    let committed = false;
    try {
      await db.query("begin");
      await db.query("set local session_replication_role = replica");
      const aged = await db.query(
        "update public.message_attachments set created_at = now() - interval '25 hours' where id = $1",
        [staleId],
      );
      expect(aged.rowCount).toBe(1);
      await db.query("commit");
      committed = true;
    } finally {
      if (!committed) {
        await db.query("rollback").catch(() => undefined);
      }
      await db.end().catch(() => undefined);
    }

    await selectFiles(fileInput, [
      textPayload("fresh.txt", "Fresh draft file.\n"),
    ]);

    // The next intent drops the stale id, prunes its chip and says so.
    await expect(attachmentRow(page, "stale.txt")).toHaveCount(0);
    await expect(page.locator("[data-attachment-draft-notice]")).toHaveText(
      "1 attachment expired and was removed, please re-add it.",
    );
    await expect(attachmentRow(page, "fresh.txt")).toContainText("Uploaded");
    await expect(hiddenIds).toHaveCount(1);
    const freshId = await hiddenIds.first().inputValue();
    expect(freshId).not.toBe(staleId);
    const freshRow = await run.pg.query<{ original_filename: string }>(
      "select original_filename from public.message_attachments where id = $1",
      [freshId],
    );
    expect(freshRow.rows[0]?.original_filename).toBe("fresh.txt");

    await page.getByLabel("Subject (required)").fill("Only the fresh file");
    await page
      .getByLabel("Description (required)")
      .fill("The stale draft attachment was pruned before sending.");
    await page.getByRole("button", { name: "Submit request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/1`);

    const entry = page
      .locator('[data-message-entry][data-visibility="public"]')
      .first();
    await expect(entry.locator("[data-attachment-row]")).toHaveCount(1);
    await expect(downloadLink(entry, "fresh.txt")).toBeVisible();
    await expect(entry.getByText("stale.txt")).toHaveCount(0);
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
    await page.goto(`/o/${orgSlug}/tickets/new`);

    const createInput = page.getByLabel("Choose files");
    await selectFiles(createInput, [VALID_NOTE, rejectedFile]);
    await expect(attachmentRow(page, "note.txt")).toContainText("Uploaded");
    await expect(
      page.locator("[data-attachment-rejection]", {
        hasText: TYPE_REJECTION_NOTICE,
      }),
    ).toBeVisible();
    await expectNoBlockingAxe(page);

    await page.getByLabel("Subject (required)").fill("Accessible attachments");
    await page
      .getByLabel("Description (required)")
      .fill("Created with a rejected row.");
    await page.getByRole("button", { name: "Submit request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/1`);

    const replyInput = page.locator("#request-attachments-input");
    await selectFiles(replyInput, [
      textPayload("reply.txt", "A reply file.\n"),
      { ...rejectedFile, name: "reply.zip" },
    ]);
    await expect(attachmentRow(page, "reply.txt")).toContainText("Uploaded");
    await expect(
      page.locator("[data-attachment-rejection]", {
        hasText: TYPE_REJECTION_NOTICE,
      }),
    ).toBeVisible();
    await expect(downloadLink(page, "note.txt")).toBeVisible();
    await expectNoBlockingAxe(page);

    await run.signIn(request, page.context(), agent);
    await page.goto(`/o/${orgSlug}/tickets/1`);
    await page.getByRole("tab", { name: "Internal note" }).click();
    const internalInput = page.locator("#reply-attachments-internal-input");
    await selectFiles(internalInput, [
      textPayload("internal.txt", "An internal file.\n"),
      { ...rejectedFile, name: "internal.zip" },
    ]);
    const internalPanel = page.locator("[data-reply-composer]");
    await expect(attachmentRow(internalPanel, "internal.txt")).toContainText(
      "Uploaded",
    );
    await expect(
      page.locator("[data-attachment-rejection]", {
        hasText: TYPE_REJECTION_NOTICE,
      }),
    ).toBeVisible();
    await expectNoBlockingAxe(page);
  });

  test("an oversize file shows the Too large row, rejection line and counted summary", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets/new`);

    await selectFiles(page.getByLabel("Choose files"), [
      {
        name: "big.txt",
        mimeType: "text/plain",
        buffer: Buffer.alloc(11 * 1024 * 1024, 0x61),
      },
    ]);

    // The frame error state: named rejection line above the list, the
    // row tagged Too large, and the dropzone in its error treatment.
    await expect(
      page.locator("[data-attachment-rejection]", {
        hasText: "big.txt is 11 MB. Each file must be 10 MB or less.",
      }),
    ).toBeVisible();
    await expect(attachmentRow(page, "big.txt")).toContainText("Too large");
    await expect(page.locator("[data-attachment-dropzone]")).toHaveClass(
      /border-error/,
    );

    // A failed submit counts the rejected row as the Attachments field
    // alongside the empty subject: Check 2 fields, with field links.
    await page
      .getByLabel("Description (required)")
      .fill("Submitted with an oversize file still attached.");
    await page.getByRole("button", { name: "Submit request" }).click();
    await expect(
      page.getByText("Check 2 fields before you submit."),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Subject", exact: true }),
    ).toHaveAttribute("href", "#ticket-subject");
    await expect(
      page.getByRole("link", { name: "Attachments", exact: true }),
    ).toHaveAttribute("href", "#ticket-attachments-input");
    await expectNoBlockingAxe(page);
  });

  test("P-12 uploading replaces the dropzone with the progress summary", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets/new`);

    const uploadRoute = /\/storage\/v1\/object\/attachments\//;
    let releaseUpload!: () => void;
    const uploadHeld = new Promise<void>((resolve) => {
      releaseUpload = resolve;
    });
    await page.route(uploadRoute, async (route) => {
      if (route.request().method() === "POST") {
        await uploadHeld;
      }
      await route.continue();
    });

    await selectFiles(page.getByLabel("Choose files"), [VALID_NOTE]);
    await expect(page.locator("[data-attachment-summary]")).toContainText(
      "Uploading 1 file",
    );
    await expect(page.locator("[data-attachment-dropzone]")).toHaveCount(0);
    await expect(attachmentRow(page, "note.txt")).toHaveAttribute(
      "data-status",
      "uploading",
    );

    releaseUpload();
    await expect(attachmentRow(page, "note.txt")).toContainText("Uploaded");
    await page.unroute(uploadRoute);
  });

  test("the staff rail and sheet list attachments, and the rail keeps them when closed", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), customer);
    await page.goto(`/o/${orgSlug}/tickets/new`);
    await selectFiles(page.getByLabel("Choose files"), [VALID_NOTE]);
    await expect(attachmentRow(page, "note.txt")).toContainText("Uploaded");
    await page.getByLabel("Subject (required)").fill("Rail attachments");
    await page
      .getByLabel("Description (required)")
      .fill("Created to exercise the rail list.");
    await page.getByRole("button", { name: "Submit request" }).click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/1`);

    await run.signIn(request, page.context(), agent);
    await page.goto(`/o/${orgSlug}/tickets/1`);
    const railAttachments = page.locator(
      "[data-ticket-rail] [data-ticket-attachments]",
    );
    await expect(downloadLink(railAttachments, "note.txt")).toBeVisible();
    await expect(page.locator("[data-ticket-rail]")).toContainText("1 request");

    // The phone/tablet sheet carries the same section.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Ticket details" }).click();
    const sheet = page.getByRole("dialog", { name: "Ticket details" });
    await expect(sheet).toBeVisible();
    await expect(
      downloadLink(sheet.locator("[data-ticket-attachments]"), "note.txt"),
    ).toBeVisible();
    await expect(sheet).toContainText("1 request");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    // Close it resolved -> closed through the rail; after a reload the
    // rail is read-only and the attachments section remains listed.
    await page.setViewportSize({ width: 1440, height: 900 });
    await chooseRailStatus(page, "Resolved");
    await expect(
      page
        .locator('[data-rail-editor="status"]')
        .locator('[role="status"][aria-live="polite"]'),
    ).toHaveText("Status changed to Resolved");
    await page
      .locator('[data-rail-editor="status"]')
      .getByRole("button", { name: "Cancel" })
      .click();
    await page
      .locator("[data-rail-close-ticket]")
      .getByRole("button", { name: "Close ticket" })
      .click();
    // Wait for the close to land before reloading over it.
    await expect(
      page
        .locator("[data-staff-closed-notice-live]")
        .getByText("This ticket is closed"),
    ).toBeVisible();
    await page.reload();
    await expect(downloadLink(railAttachments, "note.txt")).toBeVisible();
    await expect(
      page
        .locator("[data-ticket-rail]")
        .getByRole("button", { name: "Change Status" }),
    ).toHaveCount(0);
    await expect(
      page
        .locator("[data-staff-closed-notice-live]")
        .getByText("This ticket is closed"),
    ).toBeVisible();
  });
});
