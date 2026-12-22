import { isolateAuto, isolateLtr } from "@/lib/i18n/bidi";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import {
  attachmentRow,
  expectDownload,
  selectFiles,
  textPayload,
} from "@/tests/support/attachment-ui";
import { expectNoEnglishLeak } from "@/tests/support/english-leak";
import { createTestTranslator } from "@/tests/support/i18n";
import { expectNoHorizontalOverflow, setLocale } from "@/tests/support/rtl";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

// Arabic runs in the normal production-build project: `.env.test` sets
// I18N_ARABIC_ENABLED=1`, so the `ar` cookie is honored. Copy is resolved
// through the catalog helper; no Arabic prose is written in this file.

const ARABIC = "ar-u-ca-gregory-nu-latn";
const t = createTestTranslator(ARABIC);
const WIDTHS = [390, 1440] as const;

test.describe("Phase 3 slice 1 Arabic", () => {
  let run: Run;
  let owner: E2eUser;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("ar-owner", "Rana Owner");
  });

  test("login renders Arabic copy, notices and no English leak at 390 and 1440", async ({
    page,
    baseURL,
  }) => {
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/login?reason=provider-error");

      await expect(page.locator("html")).toHaveAttribute("lang", "ar");
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(
        page.getByRole("heading", { level: 1, name: t("Auth.login.title") }),
      ).toBeVisible();
      await expect(
        page.getByText(t("Auth.login.reasons.provider-error.title")),
      ).toBeVisible();
      await expect(
        page.getByText(t("Auth.login.reasons.provider-error.body")),
      ).toBeVisible();
      await expectNoEnglishLeak(page);
      await expectNoHorizontalOverflow(page, width);
    }

    await expectNoBlockingAxe(page);
  });

  test("invite acceptance is Arabic, isolates the invited address and does not leak", async ({
    page,
    request,
    baseURL,
    run: fixture,
  }) => {
    const invitee = await fixture.createUser("ar-invitee", "Nada Invitee");
    const organizationName = `E2E ${fixture.id} Arabic Org`;
    const organizationId = await fixture.seedOrganization({
      name: organizationName,
      slug: `e2e-${fixture.id}-ar`,
      members: [{ userId: owner.id, role: "owner" }],
    });
    const invitation = await fixture.seedInvitation({
      organizationId,
      email: invitee.email,
      role: "agent",
      invitedBy: owner.id,
    });

    await run.signIn(request, page.context(), invitee);
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/invite/${invitation.token}`);

      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      // The organisation name is user content inside the translated heading:
      // the resolved copy carries it auto-isolated, so a mixed-direction name
      // cannot reorder the Arabic sentence around it.
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t("InviteAcceptance.join.title", {
            organizationName: isolateAuto(organizationName),
          }),
        }),
      ).toBeVisible();

      // The invited address is Latin: it must be an explicit LTR isolate.
      const address = page.locator("dd bdi[dir='ltr']", {
        hasText: invitee.email,
      });
      await expect(address).toBeVisible();

      // The bell is shared chrome, so its Arabic accessible name comes from
      // the catalog instead of an English allowance.
      const bell = page.getByRole("button", {
        name: t("Notifications.bell.unread", { count: 0 }),
      });
      await expect(bell).toBeVisible();
      await expect(bell).toHaveAccessibleName(
        t("Notifications.bell.unread", { count: 0 }),
      );

      // Opening the bell must not reintroduce English chrome: the panel's
      // title, meta, empty state, footer and (on the sheet) close label all
      // come from the catalog, with no panel-specific allowance.
      await bell.click();
      await expect(
        page.getByRole("heading", { name: t("Notifications.panel.title") }),
      ).toBeVisible();
      await expect(
        page.getByText(t("Notifications.panel.meta.none")),
      ).toBeVisible();
      await expect(
        page.getByText(t("Notifications.panel.empty.title")),
      ).toBeVisible();
      await expect(
        page.getByText(t("Notifications.panel.empty.body")),
      ).toBeVisible();
      await expect(
        page.getByText(t("Notifications.panel.footer")),
      ).toBeVisible();
      const close = page.getByRole("button", {
        name: t("Notifications.panel.close"),
      });
      if (width === 390) {
        await expect(close).toBeVisible();
      }

      // The seeded organisation name is the only user content on the page;
      // the open panel contributes no allowance of its own.
      await expectNoEnglishLeak(page, { allow: [organizationName] });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);

      if (width === 390) {
        await close.click();
      } else {
        await page.keyboard.press("Escape");
      }
      await expect(
        page.getByText(t("Notifications.panel.footer")),
      ).toBeHidden();
    }
  });

  test("invite account mismatch isolates both addresses", async ({
    page,
    request,
    baseURL,
    run: fixture,
  }) => {
    const invitee = await fixture.createUser("ar-invitee", "Nada Invitee");
    const other = await fixture.createUser("ar-other", "Omar Other");
    const organizationId = await fixture.seedOrganization({
      name: `E2E ${fixture.id} Arabic Org`,
      slug: `e2e-${fixture.id}-ar-mismatch`,
      members: [{ userId: owner.id, role: "owner" }],
    });
    const invitation = await fixture.seedInvitation({
      organizationId,
      email: invitee.email,
      role: "agent",
      invitedBy: owner.id,
    });

    await run.signIn(request, page.context(), other);
    await setLocale(page.context(), baseURL, "ar");
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(`/invite/${invitation.token}`);

    // Both addresses are Latin tokens inside Arabic sentences: the invited
    // address in the title is LTR-isolated, and so is the signed-in one.
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: t("InviteAcceptance.accountMismatch.title", {
          email: isolateLtr(invitee.email),
        }),
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        t("InviteAcceptance.accountMismatch.lead", {
          signedInEmail: isolateLtr(other.email),
        }),
      ),
    ).toBeVisible();

    await expectNoEnglishLeak(page);
    await expectNoHorizontalOverflow(page, 390);
    await expectNoBlockingAxe(page);
  });

  test("the P-21 document title and surface are Arabic", async ({
    page,
    baseURL,
  }) => {
    await setLocale(page.context(), baseURL, "ar");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/this-page-does-not-exist");

    await expect(page).toHaveTitle(t("Common.notFound.documentTitle.page"));
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: t("Common.notFound.title"),
      }),
    ).toBeVisible();
    await expectNoEnglishLeak(page);
    await expectNoHorizontalOverflow(page, 1440);
    await expectNoBlockingAxe(page);
  });
});

test.describe("Phase 3 slice 2 Arabic organisations", () => {
  let run: Run;
  let owner: E2eUser;
  let agent: E2eUser;
  let orgSlug: string;
  let orgName: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("ar-org-owner", "Rana Owner");
    agent = await run.createUser("ar-org-agent", "Amina Agent");
    orgSlug = `e2e-${run.id}-ar-org`;
    orgName = `E2E ${run.id} Arabic Org`;
    await run.seedOrganization({
      name: orgName,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: agent.id, role: "agent" },
      ],
    });
    // A second membership keeps the picker from redirecting straight through.
    await run.seedOrganization({
      name: `E2E ${run.id} Arabic Org Two`,
      slug: `e2e-${run.id}-ar-org-two`,
      members: [{ userId: owner.id, role: "customer" }],
    });
  });

  test("the organisation picker and create dialog are Arabic at 390 and 1440", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/organisations");

      await expect(page.locator("html")).toHaveAttribute("lang", "ar");
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t("Organizations.picker.title"),
        }),
      ).toBeVisible();
      await expect(
        page.getByText(t("Organizations.picker.lead")),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: new RegExp(orgName) }).first(),
      ).toBeVisible();
      await expect(
        page.getByText(t("Common.roles.owner"), { exact: true }),
      ).toBeVisible();

      await page
        .getByRole("button", { name: t("Organizations.create.trigger") })
        .click();
      const dialog = page.getByRole("dialog", {
        name: t("Organizations.create.title"),
      });
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByText(t("Organizations.create.description")),
      ).toBeVisible();
      await expect(
        dialog.getByLabel(t("Organizations.create.nameLabel")),
      ).toBeVisible();
      await expect(
        dialog.getByLabel(t("Organizations.create.slugLabel")),
      ).toBeVisible();
      await expect(
        dialog.getByText(t("Organizations.create.slugHint")),
      ).toBeVisible();

      // The slug example is Latin by nature; the name placeholder is Arabic.
      await expectNoEnglishLeak(page, { allow: ["northwind"] });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);

      await dialog
        .getByRole("button", { name: t("Organizations.create.cancel") })
        .click();
      await expect(dialog).toBeHidden();
    }
  });

  test("organisation settings render Arabic chrome and form at 390 and 1440", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, "ar");
    const initials = "RO";

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/settings`);

      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t("Organizations.settings.title"),
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", {
          level: 2,
          name: t("Organizations.settings.form.sectionTitle"),
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", {
          level: 2,
          name: t("Organizations.settings.yourRole"),
        }),
      ).toBeVisible();
      await expect(
        page.getByText(t("Common.roles.owner"), { exact: true }).first(),
      ).toBeVisible();

      if (width === 1440) {
        const nav = page.getByRole("navigation", {
          name: t("Common.nav.staffNavigation"),
        });
        await expect(nav).toBeVisible();
        await expect(
          nav.getByRole("link", {
            name: t("Common.nav.settings"),
            exact: true,
          }),
        ).toBeVisible();
      }

      // The seeded organisation name and the account initials are user
      // content; everything else on the page resolves through the catalog.
      await expectNoEnglishLeak(page, { allow: [orgName, initials] });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }

    // Changing the address names the consequence in a dialog whose addresses
    // are explicit LTR isolates.
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/settings`);
      await page
        .getByLabel(t("Organizations.settings.form.slugLabel"))
        .fill(`${orgSlug}-ar`);
      await page
        .getByRole("button", { name: t("Organizations.settings.form.save") })
        .click();
      const dialog = page.getByRole("alertdialog", {
        name: t("Organizations.settings.form.addressDialogTitle"),
      });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(`${orgSlug}-ar`);
      await expect(
        dialog.getByRole("button", {
          name: t("Organizations.settings.form.changeAddress"),
        }),
      ).toBeVisible();
      await expectNoEnglishLeak(page, { allow: [orgName, initials] });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
      await dialog
        .getByRole("button", { name: t("Organizations.settings.form.cancel") })
        .click();
    }
  });

  test("the settings refusal is Arabic for an agent", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), agent);
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/settings`);

      await expect(
        page.getByRole("heading", {
          level: 2,
          name: t("Organizations.settings.forbidden.staffTitle"),
        }),
      ).toBeVisible();
      await expect(
        page.getByText(
          t("Organizations.settings.forbidden.staffExplanation", {
            organizationName: isolateAuto(orgName),
          }),
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("link", {
          name: t("Organizations.settings.forbidden.staffAction"),
        }),
      ).toHaveAttribute("href", `/o/${orgSlug}/tickets`);

      await expectNoEnglishLeak(page, { allow: [orgName, "AA"] });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }
  });
});

test.describe("Phase 3 slice 3 Arabic attachments", () => {
  let run: Run;
  let customer: E2eUser;
  let orgSlug: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    customer = await run.createUser("ar-attachment-customer", "Cara Customer");
    orgSlug = `e2e-${run.id}-ar-attachments`;
    await run.seedOrganization({
      name: `E2E ${run.id} Arabic Attachments`,
      slug: orgSlug,
      members: [{ userId: customer.id, role: "customer" }],
    });
  });

  // Latin tokens that are not English copy: a filename, byte units and the
  // MIME type names. Everything else inside the field must be Arabic.
  const ATTACHMENT_ALLOW = [
    /[\d.]+\s?(B|KB|MB)/g,
    /\b(PNG|JPEG|WebP|GIF|PDF|TXT|CSV|MD)\b/g,
    "arabic-note.txt",
    "bad.zip",
  ];

  test("the attachment field is Arabic through upload, held and rejection states at 390 and 1440", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), customer);
    await setLocale(page.context(), baseURL, "ar");
    // Hold the storage upload briefly so the uploading summary, the
    // progressbar and the held helper are observable instead of racing.
    await page.route("**/storage/v1/object/**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      await route.continue();
    });

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets/new`);

      const field = page.locator("[data-attachment-field]");
      await expect(field).toBeVisible();
      await expect(
        field.getByText(t("Attachments.field.dropzoneLabel")),
      ).toBeVisible();
      await expect(
        field.getByText(t("Attachments.field.limitsWithTypes")),
      ).toBeVisible();
      await expect(
        field.getByText(t("Attachments.field.dropzoneHint")),
      ).toBeVisible();

      const input = page.locator("#ticket-attachments-input");
      await expect(input).toHaveAttribute(
        "aria-label",
        t("Attachments.field.chooseFiles"),
      );

      // A rejected type renders the Arabic rejection line and tag surface.
      await selectFiles(input, [
        {
          name: "bad.zip",
          mimeType: "application/zip",
          buffer: Buffer.from("not a supported type"),
        },
      ]);
      await expect(page.locator("[data-attachment-rejection]")).toContainText(
        t("Attachments.Errors.fileType"),
      );

      // A valid file enters the uploading state first: the summary is an
      // Arabic ICU plural, the progressbar has an Arabic name, and the
      // submit helper is the Arabic held line.
      await selectFiles(input, [
        textPayload("arabic-note.txt", "Arabic attachment note.\n"),
      ]);
      await expect(page.locator("[data-attachment-summary]")).toHaveText(
        t("Attachments.field.uploading", { count: 1 }),
      );
      await expect(page.locator("progress").first()).toHaveAttribute(
        "aria-label",
        t("Attachments.field.uploadingLabel", {
          name: isolateLtr("arabic-note.txt"),
        }),
      );
      await expect(page.locator("#ticket-submit-held-helper")).toHaveText(
        t("Attachments.field.heldHelper"),
      );

      const row = attachmentRow(page, "arabic-note.txt");
      await expect(row).toContainText(t("Attachments.field.uploadedStatus"));
      await expect(
        page.getByRole("button", {
          name: t("Attachments.field.removeLabel", {
            name: isolateLtr("arabic-note.txt"),
          }),
        }),
      ).toBeVisible();

      await expectNoEnglishLeak(page, {
        root: field,
        allow: ATTACHMENT_ALLOW,
      });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }
  });

  test("an uploaded attachment downloads from an Arabic-labelled row", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), customer);
    await setLocale(page.context(), baseURL, "ar");

    let ticketNumber = 0;
    for (const width of WIDTHS) {
      ticketNumber += 1;
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets/new`);

      await selectFiles(page.locator("#ticket-attachments-input"), [
        textPayload("arabic-note.txt", "Arabic attachment note.\n"),
      ]);
      await expect(attachmentRow(page, "arabic-note.txt")).toContainText(
        t("Attachments.field.uploadedStatus"),
      );

      await page.getByLabel("Subject (required)").fill("Arabic attachment");
      await page
        .getByLabel("Description (required)")
        .fill("Uploaded from the Arabic field.");
      await page.getByRole("button", { name: "Submit request" }).click();
      await page.waitForURL(`**/o/${orgSlug}/tickets/${ticketNumber}`);

      const row = page.locator("[data-attachment-row]").first();
      await expect(row).toBeVisible();
      const size = (
        await row.locator("span.tabular-nums").first().innerText()
      ).trim();
      await expect(row).toHaveAttribute(
        "aria-label",
        t("Attachments.download.label", {
          name: isolateLtr("arabic-note.txt"),
          size,
        }),
      );
      await expectNoEnglishLeak(page, {
        root: row,
        allow: ["arabic-note.txt", size],
      });
      await expectDownload(page, row, "arabic-note.txt");
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }
  });
});

// The helper's own contract: dir=auto is a bidi hint, not an exclusion. Only
// bdi and explicitly marked user-content slots are skipped.
test.describe("English-leak scan", () => {
  test("reads dir=auto copy but skips bdi and user-content slots", async ({
    page,
  }) => {
    await page.setContent(
      [
        '<div dir="auto">Untranslated English</div>',
        '<bdi dir="auto">Rana Owner</bdi>',
        "<div data-user-content>Seeded user copy</div>",
      ].join(""),
    );
    await expect(expectNoEnglishLeak(page)).rejects.toThrow(
      /Untranslated English/,
    );

    await page.setContent(
      [
        '<bdi dir="auto">Rana Owner</bdi>',
        "<div data-user-content>Seeded user copy</div>",
      ].join(""),
    );
    await expectNoEnglishLeak(page);
  });

  test("checks the scope element's own attributes too", async ({ page }) => {
    await page.setContent('<div aria-label="Untranslated English"></div>');
    await expect(
      expectNoEnglishLeak(page, { root: page.locator("[aria-label]") }),
    ).rejects.toThrow(/aria-label: Untranslated English/);

    // The root still honors the exclusion rules: a bdi is user content.
    await page.setContent('<bdi aria-label="Rana Owner"></bdi>');
    await expectNoEnglishLeak(page, { root: page.locator("bdi") });
  });
});
