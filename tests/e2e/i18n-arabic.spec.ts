import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import { isolateAuto, isolateLtr } from "@/lib/i18n/bidi";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import {
  attachmentRow,
  expectDownload,
  selectFiles,
  textPayload,
} from "@/tests/support/attachment-ui";
import { expectNoEnglishLeak } from "@/tests/support/english-leak";
import { waitForPageHydration } from "@/tests/support/hydration";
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

      await page
        .getByLabel(t("Tickets.create.subjectLabel"))
        .fill("Arabic attachment");
      await page
        .getByLabel(t("Tickets.create.descriptionLabel"))
        .fill("Uploaded from the Arabic field.");
      await page
        .getByRole("button", { name: t("Tickets.create.submit") })
        .click();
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

test.describe("Phase 3 slice 4 Arabic customer requests", () => {
  let run: Run;
  let customer: E2eUser;
  let orgSlug: string;
  let orgName: string;
  let organizationId: string;

  const CUSTOMER_NAME = "Cara Customer";
  // Latin tokens that are not English copy: byte units and MIME type names.
  const ATTACHMENT_ALLOW = [
    /[\d.]+\s?(B|KB|MB)/g,
    /\b(PNG|JPEG|WebP|GIF|PDF|TXT|CSV|MD)\b/g,
  ];

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    customer = await run.createUser("ar-request-customer", CUSTOMER_NAME);
    orgSlug = `e2e-${run.id}-ar-requests`;
    orgName = `E2E ${run.id} Arabic Requests`;
    organizationId = await run.seedOrganization({
      name: orgName,
      slug: orgSlug,
      members: [{ userId: customer.id, role: "customer" }],
    });
  });

  test("the request list is Arabic with rows and an empty state at 390 and 1440", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), customer);
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets`);

      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t("Tickets.list.title"),
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: t("Tickets.list.newRequest") }),
      ).toHaveAttribute("href", `/o/${orgSlug}/tickets/new`);
      await expect(
        page.getByRole("searchbox", {
          name: t("Tickets.list.toolbar.searchLabel"),
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("combobox", {
          name: t("Tickets.list.toolbar.statusLabel"),
        }),
      ).toBeVisible();

      const pager = page.getByRole("navigation", {
        name: t("Common.pagination.label"),
      });
      await expect(pager).toBeVisible();
      await expect(
        page.getByText(
          t("Common.pagination.noItems", { noun: t("Tickets.list.noun") }),
        ),
      ).toBeVisible();

      await expect(
        page.getByText(t("Tickets.list.empty.noneTitle")),
      ).toBeVisible();
      await expect(
        page.getByText(t("Tickets.list.empty.noneDescription")),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: t("Tickets.list.empty.start") }),
      ).toBeVisible();

      await expectNoEnglishLeak(page, {
        allow: [orgName, CUSTOMER_NAME, "CC", ...ATTACHMENT_ALLOW],
      });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }

    // One seeded request renders the Arabic count, key, status and subject.
    const subject = "Invoice question";
    await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject,
      status: "waiting_for_customer",
    });
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);

    await expect(
      page.getByText(t("Tickets.list.count", { count: 1 }), { exact: true }),
    ).toBeVisible();
    const row = page.locator("[data-request-row]").first();
    await expect(row).toBeVisible();
    await expect(row.getByText(subject)).toBeVisible();
    await expect(
      row.getByText(t("Tickets.requestStatus.waiting_for_customer")),
    ).toBeVisible();
    // The request key is a Latin token inside Arabic: an explicit LTR isolate.
    await expect(
      row.locator("bdi[dir='ltr']", { hasText: "TCK-1" }),
    ).toBeVisible();
    await expectNoEnglishLeak(page, {
      allow: [orgName, CUSTOMER_NAME, "CC", subject, ...ATTACHMENT_ALLOW],
    });
    await expectNoHorizontalOverflow(page, 390);
    await expectNoBlockingAxe(page);
  });

  test("the request detail, thread and composer are Arabic and keep bidi tokens isolated", async ({
    page,
    request,
    baseURL,
  }) => {
    const subject = "English subject with a printer problem";
    const body = "راسلنا على support@example.test أو https://example.test/help";
    const ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject,
      status: "open",
    });
    await run.seedMessage({
      ticketId,
      authorUserId: customer.id,
      visibility: "public",
      body,
    });

    await run.signIn(request, page.context(), customer);
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets/1`);

      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      const heading = page.getByRole("heading", { level: 1, name: subject });
      await expect(heading).toBeVisible();
      // User-generated subject: it picks its own direction and isolates.
      await expect(heading).toHaveAttribute("dir", "auto");

      await expect(
        page.locator("header bdi[dir='ltr']", { hasText: "TCK-1" }),
      ).toBeVisible();
      await expect(page.locator("[data-request-status-badge]")).toContainText(
        t("Tickets.requestStatus.open"),
      );
      await expect(
        page.getByText(t("Tickets.detail.requested"), { exact: false }),
      ).toBeVisible();

      await expect(
        page
          .locator("main")
          .getByRole("link", { name: t("Common.nav.myRequests") }),
      ).toBeVisible();

      const messageBody = page.locator("[data-message-entry] p[dir='auto']", {
        hasText: "support@example.test",
      });
      await expect(messageBody).toBeVisible();
      await expect(messageBody).toContainText("https://example.test/help");

      const composer = page.getByRole("textbox", {
        name: t("Tickets.composer.replyLabel"),
      });
      await expect(composer).toBeVisible();
      await expect(
        page.getByRole("button", { name: t("Tickets.composer.send") }),
      ).toBeVisible();

      await expectNoEnglishLeak(page, {
        allow: [
          orgName,
          CUSTOMER_NAME,
          "CC",
          subject,
          body,
          ...ATTACHMENT_ALLOW,
        ],
        exclude: ["[data-history-event]"],
      });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }
  });

  test("sending a reply announces and renders in Arabic", async ({
    page,
    request,
    baseURL,
  }) => {
    const ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Resolved question",
      status: "resolved",
    });
    await run.seedMessage({
      ticketId,
      authorUserId: customer.id,
      visibility: "public",
      body: "An earlier message.",
    });

    await run.signIn(request, page.context(), customer);
    await setLocale(page.context(), baseURL, "ar");
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    await expect(
      page.getByText(
        t("Tickets.detail.resolved", {
          organizationName: isolateAuto(orgName),
        }),
      ),
    ).toBeVisible();

    const reply = "هذا رد من العميل.";
    await page
      .getByRole("textbox", { name: t("Tickets.composer.replyLabel") })
      .fill(reply);
    await page
      .getByRole("button", { name: t("Tickets.composer.send") })
      .click();

    await expect(
      page
        .locator('[role="status"][aria-live="polite"]')
        .filter({ hasText: t("Tickets.composer.sentReopened") }),
    ).toHaveText(t("Tickets.composer.sentReopened"));
    await expect(
      page.locator("[data-message-entry]", { hasText: reply }),
    ).toHaveCount(1);
    await expectNoHorizontalOverflow(page, 390);
    await expectNoBlockingAxe(page);
  });

  test("the saved reply after session expiry explains the request in Arabic", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Expired reply",
      status: "open",
    });

    await run.signIn(request, page.context(), customer);
    await setLocale(page.context(), baseURL, "ar");
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets/1`);

    await page
      .getByRole("textbox", { name: t("Tickets.composer.replyLabel") })
      .fill("123");
    await page.context().clearCookies();
    await page
      .getByRole("button", { name: t("Tickets.composer.send") })
      .click();

    await expect(
      page.getByRole("heading", {
        level: 2,
        name: t("Conversations.saved.title"),
      }),
    ).toBeVisible();
    // The customer surface speaks about a request (masculine), not a ticket.
    await expect(
      page.getByText(t("Conversations.saved.requestExplanation")),
    ).toBeVisible();
    await expect(
      page.getByText(t("Conversations.saved.explanation")),
    ).toHaveCount(0);
    await expectNoHorizontalOverflow(page, 390);
    await expectNoBlockingAxe(page);
  });

  test("the create form validates and submits in Arabic at 390 and 1440", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), customer);
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets/new`);

      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t("Tickets.create.title"),
        }),
      ).toBeVisible();
      await expect(page.getByText(t("Tickets.create.lead"))).toBeVisible();
      await expect(
        page.getByLabel(t("Tickets.create.subjectLabel")),
      ).toBeVisible();
      await expect(
        page.getByLabel(t("Tickets.create.descriptionLabel")),
      ).toBeVisible();

      // An empty submit round-trips through the action and returns the
      // catalog's validation copy, not an English sentence.
      await page
        .getByRole("button", { name: t("Tickets.create.submit") })
        .click();
      await expect(
        page.getByText(t("Tickets.create.summary", { count: 2 })),
      ).toBeVisible();
      await expect(
        page.getByText(t("Tickets.Validation.subjectRequired")),
      ).toBeVisible();
      await expect(
        page.getByText(t("Tickets.Validation.descriptionRequired")),
      ).toBeVisible();

      await expectNoEnglishLeak(page, {
        allow: [orgName, CUSTOMER_NAME, "CC", ...ATTACHMENT_ALLOW],
      });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }

    const subject = "طلب من الاختبار";
    await page.getByLabel(t("Tickets.create.subjectLabel")).fill(subject);
    await page
      .getByLabel(t("Tickets.create.descriptionLabel"))
      .fill("وصف الطلب من الاختبار.");
    await page
      .getByRole("button", { name: t("Tickets.create.submit") })
      .click();
    await page.waitForURL(`**/o/${orgSlug}/tickets/1`);
    await expect(
      page.getByRole("heading", { level: 1, name: subject }),
    ).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: t("Tickets.composer.replyLabel") }),
    ).toBeVisible();
  });

  test("the customer header is Arabic", async ({ page, request, baseURL }) => {
    await run.signIn(request, page.context(), customer);
    await setLocale(page.context(), baseURL, "ar");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);

    const header = page.getByRole("banner");
    await expect(
      header.getByRole("link", { name: t("Common.header.home") }),
    ).toBeVisible();
    await expect(
      header.getByRole("link", { name: t("Common.nav.myRequests") }),
    ).toBeVisible();
    await expect(
      header.getByText(t("Common.roles.customer"), { exact: true }),
    ).toBeVisible();
    await expect(
      header.getByRole("button", {
        name: t("Notifications.bell.unread", { count: 0 }),
      }),
    ).toBeVisible();
    await expectNoEnglishLeak(page, {
      allow: [orgName, CUSTOMER_NAME, "CC", ...ATTACHMENT_ALLOW],
    });
    await expectNoHorizontalOverflow(page, 1440);
    await expectNoBlockingAxe(page);
  });
});

test.describe("Phase 3 slice 5 Arabic notifications", () => {
  let run: Run;
  let customer: E2eUser;
  let orgSlug: string;
  let organizationId: string;
  let ticketId: string;

  const TICKET_NUMBER = 7;
  const ticketReference = isolateLtr(`TCK-${TICKET_NUMBER}`);

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    customer = await run.createUser("ar-notify-customer", "Cara Customer");
    orgSlug = `e2e-${run.id}-ar-notify`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Arabic Notify`,
      slug: orgSlug,
      members: [{ userId: customer.id, role: "customer" }],
    });
    ticketId = await run.seedTicket({
      organizationId,
      number: TICKET_NUMBER,
      customerUserId: customer.id,
      subject: "Printer is offline",
    });
  });

  async function seedNotification(type: string): Promise<string> {
    const id = randomUUID();
    run.track("notifications", id);
    await run.pg.query(
      `insert into public.notifications
         (id, recipient_user_id, organization_id, ticket_id, type, payload, read_at)
       values ($1, $2, $3, $4, $5, $6::jsonb, null)`,
      [
        id,
        customer.id,
        organizationId,
        ticketId,
        type,
        JSON.stringify({ ticketId, eventId: randomUUID() }),
      ],
    );
    return id;
  }

  function bell(page: Page, count: number) {
    return page.getByRole("button", {
      name: t("Notifications.bell.unread", { count }),
    });
  }

  test("the panel resolves Arabic titles for every type and an unknown fallback at 390 and 1440", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), customer);
    await setLocale(page.context(), baseURL, "ar");
    const ids = {
      assigned: await seedNotification("ticket.assigned"),
      replyCustomer: await seedNotification("ticket.reply_public_customer"),
      replyStaff: await seedNotification("ticket.reply_public_staff"),
      status: await seedNotification("ticket.status_changed"),
      unknown: await seedNotification("ticket.legacy_mystery"),
    };

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets`);
      await waitForPageHydration(page);

      await bell(page, 5).click();
      const panel = page.getByRole("dialog", {
        name: t("Notifications.panel.title"),
      });
      await expect(panel).toBeVisible();

      const title = (id: string) =>
        panel.locator(
          `a[data-notification-id="${id}"] [data-notification-title]`,
        );
      await expect(title(ids.assigned)).toHaveText(
        t("Notifications.item.title.assigned.ticket", {
          ticket: ticketReference,
        }),
      );
      await expect(title(ids.replyCustomer)).toHaveText(
        t("Notifications.item.title.reply.ticket", { ticket: ticketReference }),
      );
      await expect(title(ids.replyStaff)).toHaveText(
        t("Notifications.item.title.reply.ticket", { ticket: ticketReference }),
      );
      await expect(title(ids.status)).toHaveText(
        t("Notifications.item.title.statusChanged.ticket", {
          ticket: ticketReference,
        }),
      );
      // Unknown historical types get the generic title; the raw column is
      // never rendered or translated.
      await expect(title(ids.unknown)).toHaveText(
        t("Notifications.item.title.generic.ticket", {
          ticket: ticketReference,
        }),
      );
      await expect(panel.getByText("ticket.legacy_mystery")).toHaveCount(0);
      await expect(
        panel.getByText(t("Notifications.panel.meta.unread", { count: 5 })),
      ).toBeVisible();

      await expectNoEnglishLeak(page, { root: panel });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);

      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
    }
  });

  test("marking one alert read and mark-all update the Arabic bell", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), customer);
    await setLocale(page.context(), baseURL, "ar");
    await page.setViewportSize({ width: 1440, height: 900 });
    const first = await seedNotification("ticket.assigned");
    await seedNotification("ticket.reply_public_staff");

    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);
    await expect(bell(page, 2)).toBeVisible();

    await bell(page, 2).click();
    const panel = page.getByRole("dialog", {
      name: t("Notifications.panel.title"),
    });
    await panel.locator(`a[data-notification-id="${first}"]`).click();
    await expect(panel).toBeHidden();
    await expect(bell(page, 1)).toBeVisible();

    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);
    await bell(page, 1).click();
    await expect(panel).toBeVisible();
    await panel
      .getByRole("button", { name: t("Notifications.panel.markAll") })
      .click();

    await expect(
      panel.getByText(t("Notifications.panel.meta.none")),
    ).toBeVisible();
    await expect(bell(page, 0)).toBeVisible();
  });

  test("a live arrival announces in Arabic through the catalog", async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(60_000);
    await run.signIn(request, page.context(), customer);
    await setLocale(page.context(), baseURL, "ar");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);

    await seedNotification("ticket.assigned");

    const live = page.locator("[data-notification-live]");
    const title = t("Notifications.item.title.assigned.ticket", {
      ticket: ticketReference,
    });
    // The title has no terminal stop, so the catalog's punctuated sentence is
    // selected and the whole sentence is Arabic.
    await expect(live).toHaveText(
      t("Notifications.live.newAlertWithStop", { title }),
      { timeout: 30_000 },
    );
    await expect(bell(page, 1)).toBeVisible();
  });
});

test.describe("Phase 3 slice 6 Arabic account", () => {
  let run: Run;
  const PNG_BYTES = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ]);

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
  });

  test("account sections, memberships and theme render Arabic at 390 and 1440", async ({
    page,
    request,
    baseURL,
  }) => {
    const user = await run.createUser("ar-account-member", "Rana Member");
    const orgName = `E2E ${run.id} Arabic Account Org`;
    await run.seedOrganization({
      name: orgName,
      slug: `e2e-${run.id}-ar-account`,
      members: [{ userId: user.id, role: "agent" }],
    });
    await run.signIn(request, page.context(), user);
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/account");
      await waitForPageHydration(page);

      await expect(page.locator("html")).toHaveAttribute("lang", "ar");
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t("Account.page.title"),
        }),
      ).toBeVisible();
      await expect(page.getByText(t("Account.page.lead"))).toBeVisible();
      await expect(page.locator("[data-settings-section] h2")).toHaveText([
        t("Account.profile.title"),
        t("Account.appearance.title"),
        t("Account.memberships.title"),
        t("Account.section.title"),
      ]);
      await expect(
        page.getByText(t("Account.appearance.colourTheme")),
      ).toBeVisible();
      await expect(
        page.getByText(t("Account.appearance.themeHelp")),
      ).toBeVisible();
      await expect(
        page.getByRole("radio", { name: t("Account.appearance.dark") }),
      ).toBeVisible();
      await expect(
        page.getByRole("radio", { name: t("Account.appearance.light") }),
      ).toBeVisible();

      const row = page.locator("[data-membership-row]");
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(orgName);
      await expect(row).toContainText(t("Common.roles.agent"));
      await expect(row).toContainText(t("Account.memberships.active"));
      await expect(
        page.getByText(t("Account.memberships.rolesNote")),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: t("Account.section.delete") }),
      ).toHaveAttribute("href", "/account/delete");

      await expectNoEnglishLeak(page, { allow: ["RM"] });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('[data-theme-choice="light"]').click();
    await expect(
      page.getByRole("radio", { name: t("Account.appearance.light") }),
    ).toBeChecked();
    await page.reload();
    await expect(
      page.getByRole("radio", { name: t("Account.appearance.light") }),
    ).toBeChecked();
  });

  test("avatar upload and removal are Arabic", async ({
    page,
    request,
    baseURL,
  }) => {
    const user = await run.createUser("ar-account-avatar", "Rana Member");
    await run.signIn(request, page.context(), user);
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/account");
      await waitForPageHydration(page);

      const upload = page.getByLabel(t("Account.profile.uploadPhoto"));
      await expect(
        page.getByRole("button", { name: t("Account.profile.removePhoto") }),
      ).toHaveCount(0);

      await upload.setInputFiles({
        name: "avatar.png",
        mimeType: "image/png",
        buffer: PNG_BYTES,
      });
      const avatar = page.locator('img[src^="/api/avatars/"]');
      await expect(avatar).toHaveAttribute(
        "alt",
        t("Account.profile.currentPhoto"),
      );
      const remove = page.getByRole("button", {
        name: t("Account.profile.removePhoto"),
      });
      await expect(remove).toBeVisible();
      await remove.click();
      await expect(page.locator('img[src^="/api/avatars/"]')).toHaveCount(0);

      await expectNoEnglishLeak(page, { allow: ["RM"] });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }
  });

  test("the owner block refuses deletion in Arabic on both account screens", async ({
    page,
    request,
    baseURL,
  }) => {
    const owner = await run.createUser("ar-account-owner", "Rana Owner");
    const orgName = `E2E ${run.id} Arabic Owned`;
    await run.seedOrganization({
      name: orgName,
      slug: `e2e-${run.id}-ar-owned`,
      members: [{ userId: owner.id, role: "owner" }],
    });
    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, "ar");
    await page.setViewportSize({ width: 1440, height: 900 });

    const names = new Intl.ListFormat(ARABIC, {
      style: "long",
      type: "conjunction",
    }).format([isolateAuto(orgName)]);
    const sentence = t("Account.ownerBlock.sentence", { names });

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });

      await page.goto("/account");
      await expect(page.getByText(t("Account.ownerBlock.title"))).toBeVisible();
      await expect(page.getByText(sentence)).toBeVisible();
      await expect(
        page.getByRole("link", { name: t("Account.section.delete") }),
      ).toHaveCount(0);
      await expectNoEnglishLeak(page, { allow: [orgName, "RO"] });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);

      await page.goto("/account/delete");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t("Account.delete.title"),
        }),
      ).toBeVisible();
      await expect(
        page.getByText(t("Account.delete.warningBody")),
      ).toBeVisible();
      await expect(
        page.getByText(t("Account.delete.historyBody")),
      ).toBeVisible();
      await expect(page.getByText(t("Account.ownerBlock.title"))).toBeVisible();
      await expect(page.getByText(sentence)).toBeVisible();
      await expect(page.locator('input[name="confirmation"]')).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: t("Account.delete.deleteButton") }),
      ).toHaveCount(0);

      const back = page.getByRole("link", {
        name: t("Account.delete.backToAccount"),
      });
      await expect(back).toHaveAttribute("href", "/account");
      await expectNoEnglishLeak(page, { allow: [orgName, "RO"] });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);

      await back.click();
      await page.waitForURL("**/account");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t("Account.page.title"),
        }),
      ).toBeVisible();
    }
  });

  test("the delete confirmation validates on the server in Arabic, then deletes", async ({
    page,
    request,
    baseURL,
  }) => {
    const user = await run.createUser("ar-account-delete", "Rana Deleted");
    await run.signIn(request, page.context(), user);
    await setLocale(page.context(), baseURL, "ar");

    const label = t("Account.delete.confirmationLabel", {
      email: isolateLtr(user.email),
    });
    const input = page.getByLabel(label);
    const del = page.getByRole("button", {
      name: t("Account.delete.deleteButton"),
    });

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.goto("/account/delete");
      await waitForPageHydration(page);

      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t("Account.delete.title"),
        }),
      ).toBeVisible();
      await expect(
        page.getByText(t("Account.delete.warningBody")),
      ).toBeVisible();
      await expect(
        page.getByText(t("Account.delete.historyBody")),
      ).toBeVisible();

      await expect(input).toHaveAttribute("dir", "ltr");
      await expect(
        page.getByText(t("Account.delete.confirmationHelp")),
      ).toBeVisible();
      await expect(del).toBeDisabled();

      await input.fill("wrong@example.test");
      await expect(del).toBeDisabled();
      // The disabled button normally holds the form; requestSubmit exercises the
      // server action's own validation under Arabic.
      await page
        .locator("form")
        .evaluate((form) => (form as HTMLFormElement).requestSubmit());
      await expect(
        page
          .getByRole("alert")
          .filter({ hasText: t("Account.Errors.deleteMismatch") }),
      ).toBeVisible();

      await input.fill(user.email);
      await expect(del).toBeEnabled();

      await expectNoEnglishLeak(page);
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }

    await del.click();

    await page.waitForURL(/\/login\?reason=account-deleted$/);
    await expect(
      page.getByText(t("Auth.login.reasons.account-deleted.title")),
    ).toBeVisible();
    await expect(
      page.getByText(t("Auth.login.reasons.account-deleted.body")),
    ).toBeVisible();
    await expectNoEnglishLeak(page);
    await expectNoBlockingAxe(page);
  });
});

// The helper's own contract: dir=auto is a bidi hint, not an exclusion. Only
// bdi and explicitly marked user-content slots are skipped.
test.describe("Phase 3 slice 7 Arabic staff tickets", () => {
  let run: Run;
  let owner: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let orgName: string;
  let organizationId: string;

  const STAFF_NAME = "Sami Staff";
  const CUSTOMER_NAME = "Cara Customer";

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("ar-staff-owner", STAFF_NAME);
    customer = await run.createUser("ar-staff-customer", CUSTOMER_NAME);
    orgSlug = `e2e-${run.id}-ar-staff`;
    orgName = `E2E ${run.id} Arabic Staff`;
    organizationId = await run.seedOrganization({
      name: orgName,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: customer.id, role: "customer" },
      ],
    });
  });

  test("the staff queue, filters, pager and row are Arabic at 390 and 1440", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets`);

      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t("Tickets.queue.title"),
        }),
      ).toBeVisible();
      await expect(
        page.getByText(t("Tickets.queue.count", { count: 0 }), {
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("searchbox", { name: t("Common.search.ticketsLabel") }),
      ).toBeVisible();

      if (width === 1440) {
        for (const label of [
          t("Tickets.queue.toolbar.statusLabel"),
          t("Tickets.queue.toolbar.priorityLabel"),
          t("Tickets.queue.toolbar.assigneeLabel"),
        ]) {
          await expect(
            page.getByRole("combobox", { name: label }),
          ).toBeVisible();
        }
        await expect(
          page.getByText(t("Tickets.queue.toolbar.sortedByLastActivity")),
        ).toBeVisible();
      } else {
        await expect(
          page.getByRole("button", {
            name: t("Tickets.queue.toolbar.filters"),
          }),
        ).toBeVisible();
      }

      const pager = page.getByRole("navigation", {
        name: t("Common.pagination.label"),
      });
      await expect(pager).toBeVisible();
      await expect(
        page.getByText(
          t("Common.pagination.noItems", {
            noun: t("Common.pagination.tickets"),
          }),
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        page.getByText(t("Tickets.queue.empty.noneTitle")),
      ).toBeVisible();
      await expect(
        page.getByText(t("Tickets.queue.empty.noneDescription")),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: t("Tickets.queue.inviteCustomer") }),
      ).toHaveAttribute("href", `/o/${orgSlug}/invitations`);

      await expectNoEnglishLeak(page, {
        allow: [orgName, STAFF_NAME, "SS"],
      });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }
  });

  test("a queue row carries Arabic vocabulary and isolated Latin tokens", async ({
    page,
    request,
    baseURL,
  }) => {
    const subject = "Printer is offline in the office";
    await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject,
      status: "waiting_for_customer",
      priority: "high",
      assigneeUserId: owner.id,
    });

    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, "ar");
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);

    const row = page.locator(`a[href^="/o/${orgSlug}/tickets/1?"]`);
    await expect(row).toBeVisible();
    await expect(row).toContainText(subject);
    await expect(row).toContainText(
      t("Tickets.queueStatus.waiting_for_customer"),
    );
    await expect(row).toContainText(t("Tickets.queuePriority.high"));
    await expect(row).toContainText(STAFF_NAME);
    // The ticket key is a Latin token inside Arabic: an explicit LTR isolate.
    await expect(
      row.locator("bdi[dir='ltr']", { hasText: "TCK-1" }),
    ).toBeVisible();

    // The 390 filter sheet groups and options are Arabic and apply a filter.
    await page
      .getByRole("button", { name: t("Tickets.queue.toolbar.filters") })
      .click();
    const sheet = page.getByRole("dialog", {
      name: t("Tickets.queue.toolbar.filters"),
    });
    await expect(sheet).toBeVisible();
    for (const legend of [
      t("Tickets.queue.toolbar.statusLegend"),
      t("Tickets.queue.toolbar.priorityLegend"),
      t("Tickets.queue.toolbar.assigneeLegend"),
    ]) {
      await expect(sheet.getByRole("group", { name: legend })).toBeVisible();
    }
    await sheet
      .getByRole("group", { name: t("Tickets.queue.toolbar.priorityLegend") })
      .getByRole("link", { name: t("Tickets.queuePriority.high"), exact: true })
      .click();
    await page.waitForURL((url) => url.search === "?priority=high");

    await expectNoEnglishLeak(page, {
      allow: [orgName, STAFF_NAME, CUSTOMER_NAME, subject, "SS"],
    });
    await expectNoHorizontalOverflow(page, 390);
    await expectNoBlockingAxe(page);
  });

  test("the staff ticket detail, thread and rail are Arabic with bidi tokens", async ({
    page,
    request,
    baseURL,
  }) => {
    const subject = "English subject with a printer problem";
    const body = "راسلنا على support@example.test أو https://example.test/help";
    const ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject,
      status: "open",
      priority: "normal",
      assigneeUserId: owner.id,
    });
    await run.seedMessage({
      ticketId,
      authorUserId: customer.id,
      visibility: "public",
      body,
    });

    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets/1`);

      const heading = page.getByRole("heading", { level: 1, name: subject });
      await expect(heading).toBeVisible();
      await expect(heading).toHaveAttribute("dir", "auto");
      await expect(
        page.locator("header bdi[dir='ltr']", { hasText: "TCK-1" }),
      ).toBeVisible();

      const summary =
        width === 1440
          ? page.locator("[data-ticket-rail]")
          : page.locator("[data-ticket-summary]");
      await expect(summary).toBeVisible();
      for (const label of [
        t("Tickets.staffDetail.fact.assignee"),
        t("Tickets.staffDetail.fact.priority"),
        t("Tickets.staffDetail.fact.status"),
      ]) {
        await expect(summary.getByText(label, { exact: true })).toBeVisible();
      }
      await expect(
        summary.getByText(t("Tickets.queueStatus.open"), { exact: true }),
      ).toBeVisible();
      await expect(
        summary.getByText(t("Tickets.queuePriority.normal"), { exact: true }),
      ).toBeVisible();

      await expect(page.locator("[data-staff-thread]")).toBeVisible();
      const messageBody = page.locator("[data-message-entry] p[dir='auto']", {
        hasText: "support@example.test",
      });
      await expect(messageBody).toBeVisible();
      await expect(messageBody).toContainText("https://example.test/help");
      await expect(
        page.getByRole("textbox", {
          name: t("Conversations.composer.messageLabel"),
        }),
      ).toBeVisible();

      await expectNoEnglishLeak(page, {
        allow: [orgName, STAFF_NAME, CUSTOMER_NAME, subject, body, "SS", "CC"],
        exclude: ["[data-history-event]"],
      });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }
  });

  test("assignee, status and priority controls announce in Arabic", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, "ar");

    const subject = "Controls ticket";
    let ticketNumber = 0;
    for (const width of WIDTHS) {
      // A fresh ticket per width: each run changes status, priority and
      // assignee, and the next width must start from the seeded state.
      ticketNumber += 1;
      await run.seedTicket({
        organizationId,
        number: ticketNumber,
        customerUserId: customer.id,
        subject,
        status: "open",
        priority: "normal",
      });

      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets/${ticketNumber}`);

      if (width === 1440) {
        const rail = page.locator("[data-ticket-rail]");
        const change = (label: string) =>
          rail.getByRole("button", {
            name: t("Tickets.staffDetail.changeLabel", { label }),
          });

        await change(t("Tickets.staffDetail.fact.status")).click();
        const statusEditor = page.locator('[data-rail-editor="status"]');
        await expect(
          statusEditor.getByRole("radio", {
            name: t("Tickets.queueStatus.open"),
          }),
        ).toBeChecked();
        await statusEditor
          .locator("label[data-detail-choice]", {
            hasText: t("Tickets.queueStatus.in_progress"),
          })
          .click();
        await expect(
          page.locator("[data-status-control] [role='status']"),
        ).toHaveText(
          t("Conversations.staff.controls.statusChanged", {
            status: t("Tickets.queueStatus.in_progress"),
          }),
        );
        await page.keyboard.press("Escape");

        await change(t("Tickets.staffDetail.fact.priority")).click();
        const priorityEditor = page.locator('[data-rail-editor="priority"]');
        await priorityEditor
          .locator("label[data-detail-choice]", {
            hasText: t("Tickets.queuePriority.high"),
          })
          .click();
        await expect(
          page.locator("[data-priority-control] [role='status']"),
        ).toHaveText(
          t("Conversations.staff.controls.priorityChanged", {
            priority: t("Tickets.queuePriority.high"),
          }),
        );
        await page.keyboard.press("Escape");

        await change(t("Tickets.staffDetail.fact.assignee")).click();
        const assigneeEditor = page.locator('[data-rail-editor="assignee"]');
        await assigneeEditor
          .locator("label[data-detail-choice]", { hasText: STAFF_NAME })
          .click();
        await expect(
          page.locator("[data-assignee-control] [role='status']"),
        ).toHaveText(
          t("Conversations.staff.controls.assigned", { name: STAFF_NAME }),
        );
      } else {
        // Below xl the rail is hidden and the details sheet carries the same
        // controls, always open.
        await page
          .getByRole("button", {
            name: t("Tickets.staffDetail.ticketDetails"),
          })
          .click();
        const sheet = page.getByRole("dialog", {
          name: t("Tickets.staffDetail.ticketDetails"),
        });
        await expect(sheet).toBeVisible();

        await expect(
          sheet.getByRole("radio", { name: t("Tickets.queueStatus.open") }),
        ).toBeChecked();
        await sheet
          .locator("label[data-detail-choice]", {
            hasText: t("Tickets.queueStatus.in_progress"),
          })
          .click();
        await expect(
          sheet.locator("[data-status-control] [role='status']"),
        ).toHaveText(
          t("Conversations.staff.controls.statusChanged", {
            status: t("Tickets.queueStatus.in_progress"),
          }),
        );

        await sheet
          .locator("label[data-detail-choice]", {
            hasText: t("Tickets.queuePriority.high"),
          })
          .click();
        await expect(
          sheet.locator("[data-priority-control] [role='status']"),
        ).toHaveText(
          t("Conversations.staff.controls.priorityChanged", {
            priority: t("Tickets.queuePriority.high"),
          }),
        );

        await sheet
          .locator("label[data-detail-choice]", { hasText: STAFF_NAME })
          .click();
        await expect(
          sheet.locator("[data-assignee-control] [role='status']"),
        ).toHaveText(
          t("Conversations.staff.controls.assigned", { name: STAFF_NAME }),
        );
      }

      await expectNoEnglishLeak(page, {
        allow: [orgName, STAFF_NAME, CUSTOMER_NAME, subject, "SS", "CC"],
        // Ticket history lines are the audit slice's (10) surface.
        exclude: ["[data-history-event]"],
      });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }
  });

  test("a server-action error resolves its Arabic notice", async ({
    page,
    request,
    baseURL,
  }) => {
    const subject = "Expired controls ticket";
    let ticketNumber = 0;
    for (const width of WIDTHS) {
      ticketNumber += 1;
      await run.seedTicket({
        organizationId,
        number: ticketNumber,
        customerUserId: customer.id,
        subject,
        status: "open",
        priority: "normal",
      });

      // The previous width cleared the session cookies, so sign in again.
      await run.signIn(request, page.context(), owner);
      await setLocale(page.context(), baseURL, "ar");
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets/${ticketNumber}`);

      let editor: Locator;
      if (width === 1440) {
        const rail = page.locator("[data-ticket-rail]");
        await rail
          .getByRole("button", {
            name: t("Tickets.staffDetail.changeLabel", {
              label: t("Tickets.staffDetail.fact.status"),
            }),
          })
          .click();
        editor = page.locator('[data-rail-editor="status"]');
      } else {
        await page
          .getByRole("button", {
            name: t("Tickets.staffDetail.ticketDetails"),
          })
          .click();
        const sheet = page.getByRole("dialog", {
          name: t("Tickets.staffDetail.ticketDetails"),
        });
        await expect(sheet).toBeVisible();
        editor = sheet;
      }

      const localeCookies = (await page.context().cookies()).filter(
        (cookie) => cookie.name === "tcktr_locale",
      );
      await page.context().clearCookies();
      await page.context().addCookies(localeCookies);
      await editor
        .locator("label[data-detail-choice]", {
          hasText: t("Tickets.queueStatus.in_progress"),
        })
        .click();

      await expect(
        page.getByText(t("Tickets.Errors.sessionExpired"), { exact: true }),
      ).toBeVisible();

      await expectNoEnglishLeak(page, {
        allow: [orgName, STAFF_NAME, CUSTOMER_NAME, subject, "SS", "CC"],
      });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }
  });

  test("a closed ticket explains itself and reopens in Arabic", async ({
    page,
    request,
    baseURL,
  }) => {
    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, "ar");

    const subject = "Closed ticket";
    let ticketNumber = 0;
    for (const width of WIDTHS) {
      // A fresh closed ticket per width: reopening the first one would leave
      // the next width without a closed notice.
      ticketNumber += 1;
      await run.seedTicket({
        organizationId,
        number: ticketNumber,
        customerUserId: customer.id,
        subject,
        status: "closed",
      });

      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets/${ticketNumber}`);

      await expect(
        page.getByText(t("Conversations.staff.closed.title"), {
          exact: true,
        }),
      ).toBeVisible();
      // The phone frame drops the "until the ticket is reopened" clause, so
      // each width asserts the copy it actually renders.
      await expect(
        page.getByText(
          width === 390
            ? t("Conversations.staff.closed.bodyShort")
            : t("Conversations.staff.closed.body"),
        ),
      ).toBeVisible();

      await expectNoEnglishLeak(page, {
        allow: [orgName, STAFF_NAME, CUSTOMER_NAME, subject, "SS", "CC"],
      });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);

      await page
        .getByRole("button", { name: t("Conversations.staff.closed.reopen") })
        .click();
      await expect(
        page.locator("[data-staff-closed-notice-live] [role='status']").filter({
          hasText: t("Conversations.staff.controls.statusChanged", {
            status: t("Tickets.queueStatus.open"),
          }),
        }),
      ).toHaveText(
        t("Conversations.staff.controls.statusChanged", {
          status: t("Tickets.queueStatus.open"),
        }),
      );
      await expect(page.getByRole("textbox").first()).toBeVisible();

      await expectNoEnglishLeak(page, {
        allow: [orgName, STAFF_NAME, CUSTOMER_NAME, subject, "SS", "CC"],
        // Reopening writes a ticket history line, which the audit slice
        // (10) still renders in English.
        exclude: ["[data-history-event]"],
      });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }
  });
});

test.describe("Phase 3 slice 8 Arabic dashboard", () => {
  let run: Run;
  let owner: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let orgName: string;
  let organizationId: string;

  const OWNER_NAME = "Sami Staff";
  const CUSTOMER_NAME = "Cara Customer";

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("ar-dash-owner", OWNER_NAME);
    customer = await run.createUser("ar-dash-customer", CUSTOMER_NAME);
    orgSlug = `e2e-${run.id}-ar-dash`;
    orgName = `E2E ${run.id} Arabic Dashboard`;
    organizationId = await run.seedOrganization({
      name: orgName,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: customer.id, role: "customer" },
      ],
    });
  });

  test("counts, queues and links are Arabic at 390 and 1440", async ({
    page,
    request,
    baseURL,
  }) => {
    const subjects = ["Printer offline", "Login fails"];
    await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: subjects[0],
      status: "open",
      priority: "urgent",
      assigneeUserId: owner.id,
    });
    await run.seedTicket({
      organizationId,
      number: 2,
      customerUserId: customer.id,
      subject: subjects[1],
      status: "in_progress",
      priority: "high",
      assigneeUserId: owner.id,
    });

    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}`);

      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(
        page.getByRole("heading", { level: 1, name: t("Dashboard.title") }),
      ).toBeVisible();
      await expect(
        page.getByText(t("Dashboard.count", { count: 2 }), { exact: true }),
      ).toBeVisible();

      const counts = page.getByRole("region", {
        name: t("Dashboard.counts.sectionLabel"),
      });
      await expect(counts).toBeVisible();
      for (const heading of [
        t("Dashboard.counts.byStatus"),
        t("Dashboard.counts.byPriority"),
        t("Dashboard.counts.byAssignee"),
      ]) {
        await expect(
          counts.getByRole("heading", { level: 2, name: heading }),
        ).toBeVisible();
      }

      const card = (filter: string) =>
        counts.locator(
          `[data-stat-card][href="/o/${orgSlug}/tickets${filter}"]`,
        );
      await expect(card("?status=open")).toContainText(
        t("Tickets.queueStatus.open"),
      );
      await expect(card("?priority=urgent")).toContainText(
        t("Tickets.queuePriority.urgent"),
      );
      await expect(card(`?assignee=${owner.id}`)).toContainText(
        t("Dashboard.counts.assignedToYou"),
      );
      await expect(card("?assignee=unassigned")).toContainText(
        t("Common.assignee.unassigned"),
      );
      await expect(card("?status=open")).toContainText(
        t("Dashboard.counts.ofTotal", { total: 2 }),
      );

      const queues = page.getByRole("region", {
        name: t("Dashboard.queues.sectionLabel"),
      });
      await expect(queues).toBeVisible();
      await expect(
        queues.getByRole("heading", {
          level: 2,
          name: t("Dashboard.queues.yourWork"),
        }),
      ).toBeVisible();
      await expect(
        queues.getByRole("heading", {
          level: 2,
          name: t("Common.assignee.unassigned"),
        }),
      ).toBeVisible();
      await expect(
        queues.getByRole("link", { name: t("Dashboard.queues.viewAssigned") }),
      ).toHaveAttribute("href", `/o/${orgSlug}/tickets?assignee=${owner.id}`);
      await expect(
        queues.getByRole("link", {
          name: t("Dashboard.queues.viewUnassigned"),
        }),
      ).toHaveAttribute("href", `/o/${orgSlug}/tickets?assignee=unassigned`);
      // The unassigned panel has no rows: its sentence is the sr-only empty state.
      await expect(queues.getByText(t("Dashboard.queues.empty"))).toHaveCount(
        1,
      );

      await expectNoEnglishLeak(page, {
        allow: [orgName, OWNER_NAME, CUSTOMER_NAME, ...subjects, "SS", "CC"],
      });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }
  });

  test("the stale notice keeps UTC HH:MM and the refresh announcement is Arabic", async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "First request",
      status: "open",
      priority: "normal",
      assigneeUserId: owner.id,
    });

    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, "ar");

    const leakAllow = [
      orgName,
      OWNER_NAME,
      CUSTOMER_NAME,
      "First request",
      "Second request",
      "SS",
    ];
    for (const [index, width] of WIDTHS.entries()) {
      const expectedCount = 2 + index;
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}`);

      await expect(
        page.locator('[data-counts-freshness][data-counts-ready="true"]'),
      ).toBeVisible();
      const staleLive = page.locator("[data-stale-counts-live]");
      await expect(staleLive).toHaveText("");

      // A teammate's write moves the revision the freshness probe compares.
      await run.seedTicket({
        organizationId,
        number: expectedCount,
        customerUserId: customer.id,
        subject: "Second request",
        status: "open",
        priority: "normal",
      });

      const checkResponse = page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          new URL(response.url()).pathname === `/o/${orgSlug}`,
      );
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await checkResponse;

      const time = page.locator("[data-counts-freshness] time").first();
      await expect(time).toBeVisible();
      const dateTime = (await time.getAttribute("datetime")) ?? "";
      const displayed = (await time.textContent()) ?? "";
      const clock = /(\d{2}:\d{2})/.exec(displayed)?.[1] ?? "";
      // The sentence comes from the catalog; only the HH:MM token varies.
      expect(displayed).toBe(t("Dashboard.freshness.updated", { time: clock }));
      // UTC: the rendered clock equals the ISO value's UTC hours and minutes.
      const moment = new Date(dateTime);
      expect(clock).toBe(
        `${String(moment.getUTCHours()).padStart(2, "0")}:${String(
          moment.getUTCMinutes(),
        ).padStart(2, "0")}`,
      );
      await expect(
        page.getByText(t("Dashboard.freshness.stale")),
      ).toBeVisible();
      await expectNoEnglishLeak(page, { allow: leakAllow });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);

      await page
        .getByRole("button", { name: t("Dashboard.freshness.refresh") })
        .click();
      await expect(
        page.getByText(t("Dashboard.count", { count: expectedCount }), {
          exact: true,
        }),
      ).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText(t("Dashboard.freshness.stale"))).toHaveCount(
        0,
      );
      await expect(page.locator("[data-counts-announcer]")).toHaveText(
        t("Dashboard.freshness.refreshed"),
      );

      await expectNoEnglishLeak(page, { allow: leakAllow });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }
  });

  test("zero tickets is one Arabic panel with the role's invite action", async ({
    page,
    request,
    baseURL,
  }) => {
    const emptySlug = `e2e-${run.id}-ar-dash-empty`;
    const agent = await run.createUser("ar-dash-agent", "Ada Agent");
    await run.seedOrganization({
      name: `${orgName} Empty`,
      slug: emptySlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: agent.id, role: "agent" },
      ],
    });

    await run.signIn(request, page.context(), owner);
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${emptySlug}`);

      await expect(
        page.getByText(t("Dashboard.count", { count: 0 }), { exact: true }),
      ).toBeVisible();
      const panel = page.getByRole("region", {
        name: t("Dashboard.zero.sectionLabel"),
      });
      await expect(panel).toBeVisible();
      await expect(panel.getByText(t("Dashboard.zero.title"))).toBeVisible();
      await expect(
        panel.getByText(t("Dashboard.zero.description")),
      ).toBeVisible();
      await expect(
        panel.getByRole("link", { name: t("Dashboard.zero.invite") }),
      ).toHaveAttribute("href", `/o/${emptySlug}/invitations`);
      await expect(
        page.getByRole("region", {
          name: t("Dashboard.counts.sectionLabel"),
          exact: true,
        }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("region", {
          name: t("Dashboard.queues.sectionLabel"),
          exact: true,
        }),
      ).toHaveCount(0);

      await expectNoEnglishLeak(page, {
        allow: [orgName, OWNER_NAME, "SS"],
      });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }

    // An agent gets the disabled control and its reason, never a dead link.
    await run.signIn(request, page.context(), agent);
    // Signing in replaces the context cookies, so the locale is set again.
    await setLocale(page.context(), baseURL, "ar");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${emptySlug}`);

      const panel = page.getByRole("region", {
        name: t("Dashboard.zero.sectionLabel"),
      });
      await expect(
        panel.getByRole("button", { name: t("Dashboard.zero.invite") }),
      ).toHaveAttribute("aria-disabled", "true");
      await expect(
        panel.getByText(t("Dashboard.zero.inviteReason")),
      ).toBeVisible();
      await expect(
        panel.getByRole("link", { name: t("Dashboard.zero.invite") }),
      ).toHaveCount(0);

      await expectNoEnglishLeak(page, { allow: [orgName, "Ada Agent", "AA"] });
      await expectNoHorizontalOverflow(page, width);
      await expectNoBlockingAxe(page);
    }
  });
});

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

  test("excludes only the explicitly scoped later-slice selectors", async ({
    page,
  }) => {
    await page.setContent(
      [
        '<div data-history-event="ticket.created">Cara Customer created the request</div>',
        "<p>Leaked English</p>",
      ].join(""),
    );
    await expect(
      expectNoEnglishLeak(page, { exclude: ["[data-history-event]"] }),
    ).rejects.toThrow(/Leaked English/);

    await page.setContent(
      '<div data-history-event="ticket.created">Cara Customer created the request</div>',
    );
    await expectNoEnglishLeak(page, { exclude: ["[data-history-event]"] });
  });
});
