import { isolateLtr } from "@/lib/i18n/bidi";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import {
  attachmentRow,
  selectFiles,
  textPayload,
} from "@/tests/support/attachment-ui";
import { expectNoEnglishLeak } from "@/tests/support/english-leak";
import { createTestTranslator } from "@/tests/support/i18n";
import { expectNoHorizontalOverflow, setLocale } from "@/tests/support/rtl";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

// Real Arabic on a touch device (mobile-smoke): the same production build as
// the desktop Arabic spec, at Pixel 7 width, exercising the coarse-pointer
// attachment surface. `.env.test` sets I18N_ARABIC_ENABLED=1.
const ARABIC = "ar-u-ca-gregory-nu-latn";
const t = createTestTranslator(ARABIC);

test.describe("Phase 3 slice 4 Arabic customer requests on mobile", () => {
  let run: Run;
  let customer: E2eUser;
  let orgSlug: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    customer = await run.createUser("ar-mobile-request", "Cara Customer");
    orgSlug = `e2e-${run.id}-ar-mobile-requests`;
    await run.seedOrganization({
      name: `E2E ${run.id} Arabic Mobile Requests`,
      slug: orgSlug,
      members: [{ userId: customer.id, role: "customer" }],
    });
  });

  test("the create form is Arabic with 44px targets", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), customer);
    await setLocale(page.context(), baseURL, "ar");
    const width = page.viewportSize()?.width ?? 390;
    await page.goto(`/o/${orgSlug}/tickets/new`);

    await expect(
      page.getByRole("heading", { level: 1, name: t("Tickets.create.title") }),
    ).toBeVisible();

    const targets = [
      page.getByLabel(t("Tickets.create.subjectLabel")),
      page.getByLabel(t("Tickets.create.descriptionLabel")),
      page.locator("[data-attachment-dropzone]"),
      page.getByRole("link", { name: t("Tickets.create.cancel") }),
      page.getByRole("button", { name: t("Tickets.create.submit") }),
    ];
    for (const target of targets) {
      await expect(target).toBeVisible();
      const measured = await target.boundingBox();
      expect(measured?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    await expectNoEnglishLeak(page, {
      root: page.locator("main"),
      allow: [
        "CC",
        /[\d.]+\s?(B|KB|MB)/g,
        /\b(PNG|JPEG|WebP|GIF|PDF|TXT|CSV|MD)\b/g,
      ],
    });
    await expectNoHorizontalOverflow(page, width);
    await expectNoBlockingAxe(page);
  });
});

test.describe("Phase 3 slice 3 Arabic attachments on mobile", () => {
  let run: Run;
  let customer: E2eUser;
  let orgSlug: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    customer = await run.createUser("ar-mobile-attachment", "Cara Customer");
    orgSlug = `e2e-${run.id}-ar-mobile-attachments`;
    await run.seedOrganization({
      name: `E2E ${run.id} Arabic Mobile Attachments`,
      slug: orgSlug,
      members: [{ userId: customer.id, role: "customer" }],
    });
  });

  test("uploads and removes a file with Arabic labels and 44px targets", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), customer);
    await setLocale(page.context(), baseURL, "ar");
    await page.goto(`/o/${orgSlug}/tickets/new`);
    const width = page.viewportSize()?.width ?? 390;

    const field = page.locator("[data-attachment-field]");
    await expect(field).toBeVisible();
    await expect(
      field.getByText(t("Attachments.field.dropzoneLabel")),
    ).toBeVisible();

    const add = page.locator("[data-attachment-add]");
    const target = await add.boundingBox();
    expect(target?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(target?.width ?? 0).toBeGreaterThanOrEqual(44);

    await selectFiles(page.locator("#ticket-attachments-input"), [
      textPayload("arabic-mobile-note.txt", "Arabic mobile attachment.\n"),
    ]);
    await expect(attachmentRow(page, "arabic-mobile-note.txt")).toContainText(
      t("Attachments.field.uploadedStatus"),
    );
    const remove = page.getByRole("button", {
      name: t("Attachments.field.removeLabel", {
        name: isolateLtr("arabic-mobile-note.txt"),
      }),
    });
    await expect(remove).toBeVisible();
    const removeBox = await remove.boundingBox();
    expect(removeBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await expectNoEnglishLeak(page, {
      root: field,
      allow: [
        /[\d.]+\s?(B|KB|MB)/g,
        /\b(PNG|JPEG|WebP|GIF|PDF|TXT|CSV|MD)\b/g,
        "arabic-mobile-note.txt",
      ],
    });
    await expectNoHorizontalOverflow(page, width);
    await expectNoBlockingAxe(page);
  });
});
