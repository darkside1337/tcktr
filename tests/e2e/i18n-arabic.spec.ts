import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import { LOCALE_OPTIONS } from "@/i18n/config";
import { isolateAuto, isolateLtr } from "@/lib/i18n/bidi";
import { expectArabicScreen, signInAsArabic } from "@/tests/support/arabic";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import {
  ATTACHMENT_BYTE_UNIT_ALLOW,
  ATTACHMENT_LATIN_ALLOW,
  attachmentRow,
  expectDownload,
  selectFiles,
  textPayload,
} from "@/tests/support/attachment-ui";
import {
  loseReplyResponse,
  readComposerStorage,
} from "@/tests/support/composer-drafts";
import { expectNoEnglishLeak } from "@/tests/support/english-leak";
import { waitForPageHydration } from "@/tests/support/hydration";
import { ARABIC_LOCALE, createTestTranslator } from "@/tests/support/i18n";
import { pkceCodeForEmail } from "@/tests/support/pkce";
import {
  expectLocaleCookie,
  expectNoHorizontalOverflow,
  localeCookie,
  setLocale,
} from "@/tests/support/rtl";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";
import { supabaseCodeVerifierCookieName } from "@/tests/support/supabase-cookie";

// Arabic runs in the normal production-build project: `.env.test` sets
// I18N_ARABIC_ENABLED=1`, so the `ar` cookie is honored. Copy is resolved
// through the catalog helper; no Arabic prose is written in this file.

const ARABIC = "ar-u-ca-gregory-nu-latn";
const t = createTestTranslator(ARABIC);
const tEnglish = createTestTranslator();
const WIDTHS = [390, 1440] as const;

// The switcher's "English" is the endonym of the English option, deliberately
// Latin inside the Arabic UI. The leak scan skips exactly that label; every
// test that uses it asserts the label's own text and lang itself.
const SWITCHER_ENDONYM = '[role="radiogroup"] label[lang="en"]';
const ENGLISH_OPTION = LOCALE_OPTIONS.find((option) => option.locale === "en")!;
const ARABIC_OPTION = LOCALE_OPTIONS.find((option) => option.locale === "ar")!;

// Both options keep their own language, whatever the document locale is.
async function expectSwitcherOptions(
  page: Page,
  expected: { name: string; selected: "en" | "ar" },
): Promise<void> {
  const switcher = page.getByRole("radiogroup", { name: expected.name });
  await expect(switcher).toBeVisible();
  for (const option of [ENGLISH_OPTION, ARABIC_OPTION]) {
    const label = switcher.locator(`label[lang="${option.lang}"]`);
    await expect(label).toHaveText(option.label);
    const radio = label.getByRole("radio", { name: option.label });
    if (option.locale === expected.selected) {
      await expect(radio).toBeChecked();
    } else {
      await expect(radio).not.toBeChecked();
    }
  }
}

// Full document reload after the locale action: the load event is the signal
// that the new server render replaced the old one.
async function switchLocale(
  page: Page,
  groupName: string,
  to: "en" | "ar",
): Promise<void> {
  const option = LOCALE_OPTIONS.find((candidate) => candidate.locale === to)!;
  const reloaded = page.waitForEvent("load");
  await page
    .getByRole("radiogroup", { name: groupName })
    .locator(`label[lang="${option.lang}"]`)
    .click();
  await reloaded;
}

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
    await setLocale(page.context(), baseURL, ARABIC_LOCALE);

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
      await expectSwitcherOptions(page, {
        name: t("Common.language.label"),
        selected: "ar",
      });
      await expectNoEnglishLeak(page, { exclude: [SWITCHER_ENDONYM] });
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

    await signInAsArabic(run, page, request, baseURL, invitee);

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
      await expectArabicScreen(page, width, { allow: [organizationName] });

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

    await signInAsArabic(run, page, request, baseURL, other);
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

    await expectArabicScreen(page, 390);
  });

  test("the P-21 document title and surface are Arabic", async ({
    page,
    baseURL,
  }) => {
    await setLocale(page.context(), baseURL, ARABIC_LOCALE);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/this-page-does-not-exist");

    await expect(page).toHaveTitle(t("Common.notFound.documentTitle.page"));
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: t("Common.notFound.title"),
      }),
    ).toBeVisible();
    await expectArabicScreen(page, 1440);
  });

  test("the P-21 ticket and no-access document titles are Arabic", async ({
    page,
    request,
    baseURL,
  }) => {
    const orgName = `E2E ${run.id} Arabic P21`;
    const orgSlug = `e2e-${run.id}-ar-p21`;
    await run.seedOrganization({
      name: orgName,
      slug: orgSlug,
      members: [{ userId: owner.id, role: "owner" }],
    });
    await signInAsArabic(run, page, request, baseURL, owner);
    await page.setViewportSize({ width: 1440, height: 900 });

    // A member on an unknown ticket: the ticket variant with the queue exit.
    await page.goto(`/o/${orgSlug}/tickets/999`);
    await waitForPageHydration(page);
    await expect(page).toHaveTitle(t("Common.notFound.documentTitle.ticket"));
    await expect(
      page.getByRole("link", { name: t("Common.notFound.exitQueue") }),
    ).toBeVisible();

    // A ticket-looking URL for an organisation the viewer cannot resolve
    // stays "no access": it never confirms the ticket segment exists.
    await page.goto(`/o/e2e-unknown-${run.id}/tickets/1`);
    await waitForPageHydration(page);
    await expect(page).toHaveTitle(t("Common.notFound.documentTitle.noAccess"));
    await expect(
      page.getByRole("link", { name: t("Common.notFound.exitOrganisations") }),
    ).toBeVisible();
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
    await signInAsArabic(run, page, request, baseURL, owner);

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
      await expectArabicScreen(page, width, { allow: ["northwind"] });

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
    await signInAsArabic(run, page, request, baseURL, owner);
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
      await expectArabicScreen(page, width, { allow: [orgName, initials] });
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
      await expectArabicScreen(page, width, { allow: [orgName, initials] });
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
    await signInAsArabic(run, page, request, baseURL, agent);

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

      await expectArabicScreen(page, width, { allow: [orgName, "AA"] });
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
    ...ATTACHMENT_LATIN_ALLOW,
    "arabic-note.txt",
    "bad.zip",
  ];

  test("the attachment field is Arabic through upload, held and rejection states at 390 and 1440", async ({
    page,
    request,
    baseURL,
  }) => {
    await signInAsArabic(run, page, request, baseURL, customer);
    // Hold the storage upload on a test-controlled gate so the uploading
    // summary, progressbar and held helper are observed, not raced.
    let activeUploadHold: {
      markHeld: () => void;
      release: Promise<void>;
    } | null = null;
    await page.route("**/storage/v1/object/**", async (route) => {
      const hold = activeUploadHold;
      if (hold) {
        hold.markHeld();
        await hold.release;
      }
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
      let markHeld!: () => void;
      const held = new Promise<void>((resolve) => {
        markHeld = resolve;
      });
      let release!: () => void;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      activeUploadHold = { markHeld, release: released };
      try {
        await selectFiles(input, [
          textPayload("arabic-note.txt", "Arabic attachment note.\n"),
        ]);
        await held;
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
      } finally {
        activeUploadHold = null;
        release();
      }

      const row = attachmentRow(page, "arabic-note.txt");
      await expect(row).toContainText(t("Attachments.field.uploadedStatus"));
      await expect(
        page.getByRole("button", {
          name: t("Attachments.field.removeLabel", {
            name: isolateLtr("arabic-note.txt"),
          }),
        }),
      ).toBeVisible();

      await expectArabicScreen(page, width, {
        root: field,
        allow: ATTACHMENT_ALLOW,
      });
    }
  });

  test("an uploaded attachment downloads from an Arabic-labelled row", async ({
    page,
    request,
    baseURL,
  }) => {
    await signInAsArabic(run, page, request, baseURL, customer);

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
        await row.getByTestId("attachment-size").innerText()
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
    await signInAsArabic(run, page, request, baseURL, customer);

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

      await expectArabicScreen(page, width, {
        allow: [orgName, CUSTOMER_NAME, "CC", ...ATTACHMENT_LATIN_ALLOW],
      });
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
    await expectArabicScreen(page, 390, {
      allow: [orgName, CUSTOMER_NAME, "CC", subject, ...ATTACHMENT_LATIN_ALLOW],
    });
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

    await signInAsArabic(run, page, request, baseURL, customer);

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

      await expectArabicScreen(page, width, {
        allow: [
          orgName,
          CUSTOMER_NAME,
          "CC",
          subject,
          body,
          ...ATTACHMENT_LATIN_ALLOW,
        ],
      });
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

    await signInAsArabic(run, page, request, baseURL, customer);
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

    await signInAsArabic(run, page, request, baseURL, customer);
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
    await signInAsArabic(run, page, request, baseURL, customer);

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

      await expectArabicScreen(page, width, {
        allow: [orgName, CUSTOMER_NAME, "CC", ...ATTACHMENT_LATIN_ALLOW],
      });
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
    await signInAsArabic(run, page, request, baseURL, customer);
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
    await expectArabicScreen(page, 1440, {
      allow: [orgName, CUSTOMER_NAME, "CC", ...ATTACHMENT_LATIN_ALLOW],
    });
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

  function seedNotification(type: string) {
    return run.seedNotification({
      recipientUserId: customer.id,
      organizationId,
      ticketId,
      type,
    });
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
    await signInAsArabic(run, page, request, baseURL, customer);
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

      await expectArabicScreen(page, width, { root: panel });

      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
    }
  });

  test("marking one alert read and mark-all update the Arabic bell", async ({
    page,
    request,
    baseURL,
  }) => {
    await signInAsArabic(run, page, request, baseURL, customer);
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
    await signInAsArabic(run, page, request, baseURL, customer);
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
    await signInAsArabic(run, page, request, baseURL, user);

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
        t("Common.language.label"),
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
      const back = page.getByRole("link", {
        name: t("Account.page.back"),
      });
      await expect(back).toBeVisible();
      await expect(back).toHaveAttribute("href", "/organisations");

      await expectArabicScreen(page, width, {
        allow: ["RM"],
        exclude: [SWITCHER_ENDONYM],
      });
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
    await signInAsArabic(run, page, request, baseURL, user);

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

      await expectArabicScreen(page, width, {
        allow: ["RM"],
        exclude: [SWITCHER_ENDONYM],
      });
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
    await signInAsArabic(run, page, request, baseURL, owner);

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
      await expectArabicScreen(page, width, {
        allow: [orgName, "RO"],
        exclude: [SWITCHER_ENDONYM],
      });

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
      await expectArabicScreen(page, width, { allow: [orgName, "RO"] });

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
    await signInAsArabic(run, page, request, baseURL, user);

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

      await expectArabicScreen(page, width);
    }

    await del.click();

    await page.waitForURL(/\/login\?reason=account-deleted$/);
    await expect(
      page.getByText(t("Auth.login.reasons.account-deleted.title")),
    ).toBeVisible();
    await expect(
      page.getByText(t("Auth.login.reasons.account-deleted.body")),
    ).toBeVisible();
    await expectNoEnglishLeak(page, { exclude: [SWITCHER_ENDONYM] });
    await expectNoBlockingAxe(page);
  });
});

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
    await signInAsArabic(run, page, request, baseURL, owner);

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

      await expectArabicScreen(page, width, {
        allow: [orgName, STAFF_NAME, "SS"],
      });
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

    await signInAsArabic(run, page, request, baseURL, owner);

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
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

      // The filter sheet is the phone surface (the toolbar shows inline
      // selects from md). Scan it while it is open: its close control is a
      // catalog string, not the primitive's English fallback.
      if (width === 390) {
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
          await expect(
            sheet.getByRole("group", { name: legend }),
          ).toBeVisible();
        }
        await expect(
          sheet.getByRole("button", { name: t("Common.actions.close") }),
        ).toBeVisible();
        await expectArabicScreen(page, width, {
          root: sheet,
          allow: [STAFF_NAME],
        });

        await sheet
          .getByRole("group", {
            name: t("Tickets.queue.toolbar.priorityLegend"),
          })
          .getByRole("link", {
            name: t("Tickets.queuePriority.high"),
            exact: true,
          })
          .click();
        await page.waitForURL((url) => url.search === "?priority=high");
      }

      await expectArabicScreen(page, width, {
        allow: [orgName, STAFF_NAME, CUSTOMER_NAME, subject, "SS"],
      });
    }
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

    await signInAsArabic(run, page, request, baseURL, owner);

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

      await expectArabicScreen(page, width, {
        allow: [orgName, STAFF_NAME, CUSTOMER_NAME, subject, body, "SS", "CC"],
      });
    }
  });

  test("a deleted assignee renders the Arabic label, never the stored English", async ({
    page,
    request,
    baseURL,
  }) => {
    const ghost = await run.createUser("ar-staff-ghost", "Ghada Ghost");
    await run.seedMembership(organizationId, {
      userId: ghost.id,
      role: "agent",
    });
    const subject = "Deleted assignee ticket";
    await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject,
      assigneeUserId: ghost.id,
    });
    // P-7's retained-profile anonymisation: the stored name is English, so a
    // screen that renders it directly leaks.
    await run.markProfileDeleted(ghost.id);

    await signInAsArabic(run, page, request, baseURL, owner);

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets/1`);

      const summary =
        width === 1440
          ? page.locator("[data-ticket-rail]")
          : page.locator("[data-ticket-summary]");
      await expect(summary).toBeVisible();
      await expect(
        summary.getByText(t("Common.deletedUser"), { exact: true }).first(),
      ).toBeVisible();
      await expect(
        summary.getByText("Deleted User", { exact: true }),
      ).toHaveCount(0);

      if (width === 1440) {
        const rail = page.locator("[data-ticket-rail]");
        await rail
          .getByRole("button", {
            name: t("Tickets.staffDetail.changeLabel", {
              label: t("Tickets.staffDetail.fact.assignee"),
            }),
          })
          .click();
        const editor = page.locator('[data-rail-editor="assignee"]');
        await expect(
          editor.getByRole("radio", { name: t("Common.deletedUser") }),
        ).toBeChecked();
      }

      await expectArabicScreen(page, width, {
        allow: [orgName, STAFF_NAME, CUSTOMER_NAME, subject, "SS", "CC"],
      });
    }
  });

  test("assignee, status and priority controls announce in Arabic", async ({
    page,
    request,
    baseURL,
  }) => {
    await signInAsArabic(run, page, request, baseURL, owner);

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

      await expectArabicScreen(page, width, {
        allow: [orgName, STAFF_NAME, CUSTOMER_NAME, subject, "SS", "CC"],
      });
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
      await signInAsArabic(run, page, request, baseURL, owner);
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

      await expectArabicScreen(page, width, {
        allow: [orgName, STAFF_NAME, CUSTOMER_NAME, subject, "SS", "CC"],
      });
    }
  });

  test("a closed ticket explains itself and reopens in Arabic", async ({
    page,
    request,
    baseURL,
  }) => {
    await signInAsArabic(run, page, request, baseURL, owner);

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

      await expectArabicScreen(page, width, {
        allow: [orgName, STAFF_NAME, CUSTOMER_NAME, subject, "SS", "CC"],
      });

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

      await expectArabicScreen(page, width, {
        allow: [orgName, STAFF_NAME, CUSTOMER_NAME, subject, "SS", "CC"],
      });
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

    await signInAsArabic(run, page, request, baseURL, owner);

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

      await expectArabicScreen(page, width, {
        allow: [orgName, OWNER_NAME, CUSTOMER_NAME, ...subjects, "SS", "CC"],
      });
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

    await signInAsArabic(run, page, request, baseURL, owner);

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

      // Wait for the stale notice to render before reading its timestamp; queue
      // row <time> elements also live under the freshness wrapper.
      const staleNotice = page.locator(
        '[data-stale-counts][data-stale="true"]',
      );
      await expect(staleNotice).toBeVisible();
      const time = staleNotice.locator("time").first();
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
      await expectArabicScreen(page, width, { allow: leakAllow });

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

      await expectArabicScreen(page, width, { allow: leakAllow });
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

    await signInAsArabic(run, page, request, baseURL, owner);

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

      await expectArabicScreen(page, width, {
        allow: [orgName, OWNER_NAME, "SS"],
      });
    }

    // An agent gets the disabled control and its reason, never a dead link.
    await signInAsArabic(run, page, request, baseURL, agent);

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

      await expectArabicScreen(page, width, {
        allow: [orgName, "Ada Agent", "AA"],
      });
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

test.describe("Phase 3 slice 9 Arabic", () => {
  let run: Run;
  let owner: E2eUser;
  let organizationId: string;
  let orgSlug: string;
  let organizationName: string;

  const OWNER_NAME = "Rana Owner";
  const AGENT_NAME = "Mona Agent";
  const OWNER_INITIALS = "RO";

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("ar-slice9-owner", OWNER_NAME);
    orgSlug = `e2e-${run.id}-ar-slice9`;
    organizationName = `E2E ${run.id} Arabic Slice9`;
    organizationId = await run.seedOrganization({
      name: organizationName,
      slug: orgSlug,
      members: [{ userId: owner.id, role: "owner" }],
    });
  });

  test("members table, filters, actions and dialog are Arabic at 390 and 1440", async ({
    page,
    request,
    baseURL,
  }) => {
    const agent = await run.createUser("ar-slice9-agent", AGENT_NAME);
    await run.seedMembership(organizationId, {
      userId: agent.id,
      role: "agent",
    });

    await signInAsArabic(run, page, request, baseURL, owner);
    const leakAllow = [
      organizationName,
      OWNER_NAME,
      AGENT_NAME,
      OWNER_INITIALS,
    ];

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/members`);
      await waitForPageHydration(page);

      await expect(
        page.getByRole("heading", { level: 1, name: t("Members.title") }),
      ).toBeVisible();
      await expect(
        page.getByText(t("Members.count", { count: 2 }), { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: t("Members.invite") }),
      ).toHaveAttribute("href", `/o/${orgSlug}/invitations`);
      await expect(
        page.getByRole("searchbox", { name: t("Members.toolbar.search") }),
      ).toHaveAttribute("placeholder", t("Members.toolbar.search"));

      const agentRow = page.locator("[data-member-row]", {
        hasText: AGENT_NAME,
      });
      await expect(agentRow).toContainText(t("Common.roles.agent"));
      await expect(agentRow).toContainText(t("Members.status.active"));
      const header = page.locator("[data-members-list] [data-admin-header]");
      if (width === 1440) {
        await expect(
          header.getByText(t("Members.table.member"), { exact: true }),
        ).toBeVisible();
      } else {
        // Below 900px the table header gives way to the stacked record cards.
        await expect(header).toBeHidden();
      }
      await expect(
        page.locator("[data-member-row]", { hasText: OWNER_NAME }),
      ).toContainText(t("Members.Errors.ownerProtection"));

      await expectArabicScreen(page, width, { allow: leakAllow });

      // The shared row menu is a popover at 1440 and a sheet at 390; the
      // confirmation and its copy stay the same. The member name is user
      // content isolated inside the Arabic label and sentence.
      const memberActions = t("Members.row.actions", {
        name: isolateAuto(AGENT_NAME),
      });
      await page.getByRole("button", { name: memberActions }).click();
      const menu = page.getByRole("dialog", { name: memberActions });
      await expect(menu).toBeVisible();
      await menu
        .getByRole("button", { name: t("Members.actions.suspend") })
        .click();

      const dialog = page.getByRole("alertdialog", {
        name: t("Members.prompt.suspend.title", {
          name: isolateAuto(AGENT_NAME),
        }),
      });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(
        t("Members.prompt.suspend.description", {
          name: isolateAuto(AGENT_NAME),
        }),
      );
      // The confirmation's title, description, buttons and accessible names
      // are all Arabic; only the member's own name is user content.
      await expectArabicScreen(page, width, {
        root: dialog,
        allow: [AGENT_NAME],
      });
      await dialog
        .getByRole("button", { name: t("Common.actions.cancel") })
        .click();
      await expect(dialog).toBeHidden();
    }

    // Filters live in the URL at both layouts: selects on desktop, the
    // filters sheet on the phone.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/members`);
    await page
      .getByRole("combobox", { name: t("Members.toolbar.filterByRole") })
      .selectOption("agent");
    await page.waitForURL((url) => url.searchParams.get("role") === "agent");
    await expect(page.locator("[data-member-row]")).toHaveCount(1);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/o/${orgSlug}/members`);
    await page
      .getByRole("button", { name: t("Members.toolbar.filters") })
      .click();
    const filtersSheet = page.getByRole("dialog", {
      name: t("Members.toolbar.filters"),
    });
    // The shared sheet's close label is catalog copy, not the English default.
    await expect(
      filtersSheet.getByRole("button", { name: t("Common.actions.close") }),
    ).toBeVisible();
    await expectNoEnglishLeak(page, { root: filtersSheet });
    await filtersSheet
      .getByRole("link", { name: t("Common.roles.agent") })
      .click();
    await page.waitForURL((url) => url.searchParams.get("role") === "agent");

    // One real suspend per width with its own target, so the mutation runs
    // once in each layout and the success notice is checked where it renders.
    const suspendTargets = [
      { width: 390, name: "Lina Agent" },
      { width: 1440, name: "Omar Agent" },
    ] as const;
    const suspendNames = suspendTargets.map((target) => target.name);
    for (const target of suspendTargets) {
      const suspended = await run.createUser(
        `ar-slice9-suspend-${target.width}`,
        target.name,
      );
      await run.seedMembership(organizationId, {
        userId: suspended.id,
        role: "agent",
      });

      await page.setViewportSize({ width: target.width, height: 900 });
      await page.goto(`/o/${orgSlug}/members`);
      await waitForPageHydration(page);

      const targetActions = t("Members.row.actions", {
        name: isolateAuto(target.name),
      });
      await page.getByRole("button", { name: targetActions }).click();
      await page
        .getByRole("dialog", { name: targetActions })
        .getByRole("button", { name: t("Members.actions.suspend") })
        .click();
      await page
        .getByRole("alertdialog", {
          name: t("Members.prompt.suspend.title", {
            name: isolateAuto(target.name),
          }),
        })
        .getByRole("button", { name: t("Members.prompt.suspend.confirm") })
        .click();

      await expect(
        page
          .getByRole("status")
          .filter({ hasText: t("Members.notice.suspended.title") }),
      ).toBeVisible();
      await expect(
        page.getByText(
          t("Members.notice.suspended.body", {
            name: isolateAuto(target.name),
          }),
        ),
      ).toBeVisible();
      await expect(
        page.locator("[data-member-row]", { hasText: target.name }),
      ).toContainText(t("Members.status.suspended"));

      await expectArabicScreen(page, target.width, {
        allow: [...leakAllow, ...suspendNames],
      });
    }
  });

  test("an expired invitation outcome is Arabic at 390 and 1440", async ({
    page,
    request,
    baseURL,
  }) => {
    const invitee = await run.createUser("ar-slice9-invitee", "Nada Invitee");
    const invitation = await run.seedInvitation({
      organizationId,
      email: invitee.email,
      role: "agent",
      invitedBy: owner.id,
      expiresAt: "2020-01-01T00:00:00.000Z",
    });

    await signInAsArabic(run, page, request, baseURL, invitee);

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/invite/${invitation.token}`);

      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t("InviteAcceptance.outcomes.expired.title"),
        }),
      ).toBeVisible();
      await expect(
        page.getByText(t("InviteAcceptance.outcomes.expired.body")),
      ).toBeVisible();
      await expectArabicScreen(page, width);
    }
  });

  test("invitations create, resend, revoke and notices are Arabic", async ({
    page,
    request,
    baseURL,
  }) => {
    const inviteeEmail = "noah.klein@northwind.co";
    const pendingEmail = "ines.duarte@northwind.co";
    await run.seedInvitation({
      organizationId,
      email: inviteeEmail,
      role: "customer",
      invitedBy: owner.id,
    });
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);

    await signInAsArabic(run, page, request, baseURL, owner);
    const leakAllow = [
      organizationName,
      OWNER_NAME,
      OWNER_INITIALS,
      inviteeEmail,
    ];

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/invitations`);
      await waitForPageHydration(page);

      await expect(
        page.getByRole("heading", { level: 1, name: t("Invitations.title") }),
      ).toBeVisible();
      await expect(
        page.getByText(t("Invitations.count", { count: 1 }), { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByLabel(t("Invitations.create.emailLabel")),
      ).toBeVisible();

      const row = page.locator("[data-invitation-row]", {
        hasText: inviteeEmail,
      });
      await expect(row).toContainText(t("Invitations.status.pending"));
      await expect(row).toContainText(t("Common.roles.customer"));

      await expectArabicScreen(page, width, { allow: leakAllow });
    }

    // A pending duplicate is seeded once: the duplicate attempt is rejected
    // without a mutation, so it can run in both layouts.
    await run.seedInvitation({
      organizationId,
      email: pendingEmail,
      role: "customer",
      invitedBy: owner.id,
    });

    // Each width owns fresh invitations, so every action mutates exactly once
    // per layout and no already-revoked row is acted on again.
    const states = [
      {
        width: 390,
        targetEmail: "liam.moreau@northwind.co",
        targetName: "Liam Moreau",
        targetFirstName: "Liam",
        createdEmail: "grace.tan@northwind.co",
      },
      {
        width: 1440,
        targetEmail: "yuki.sato@northwind.co",
        targetName: "Yuki Sato",
        targetFirstName: "Yuki",
        createdEmail: "omar.haddad@northwind.co",
      },
    ] as const;

    // Every address and derived name an earlier width left in the list stays
    // on screen, so the reviewed allowlist accumulates across the loop.
    const seen: string[] = [pendingEmail];
    for (const state of states) {
      seen.push(
        state.targetEmail,
        state.createdEmail,
        state.targetName,
        state.targetFirstName,
      );
      await run.seedInvitation({
        organizationId,
        email: state.targetEmail,
        role: "customer",
        invitedBy: owner.id,
      });

      await page.setViewportSize({ width: state.width, height: 900 });
      await page.goto(`/o/${orgSlug}/invitations`);
      await waitForPageHydration(page);

      const allow = [...leakAllow, ...seen];

      // Create: the one-time Arabic link card and copy confirmation.
      await page
        .getByLabel(t("Invitations.create.emailLabel"))
        .fill(state.createdEmail);
      await page
        .getByRole("button", { name: t("Invitations.create.submit") })
        .click();
      await expect(
        page.getByText(t("Invitations.link.createdTitle")),
      ).toBeVisible();
      await expect(
        page.getByText(t("Invitations.link.createdBody")),
      ).toBeVisible();
      await expect(
        page.getByText(
          t("Invitations.link.for", {
            email: isolateLtr(state.createdEmail),
            role: t("Common.roles.customer"),
          }),
        ),
      ).toBeVisible();
      const link = await page
        .getByLabel(t("Invitations.link.label"))
        .inputValue();
      expect(link).toMatch(/\/invite\//);
      await page
        .getByRole("button", { name: t("Common.copyField.copy") })
        .click();
      await expect(page.getByText(t("Common.copyField.copied"))).toBeVisible();
      await expectArabicScreen(page, state.width, { allow });

      // Resend: the old link is replaced and the Arabic notice says so.
      const actionsName = t("Invitations.row.actions", {
        email: isolateLtr(state.targetEmail),
      });
      await page.getByRole("button", { name: actionsName }).click();
      await page
        .getByRole("dialog", { name: actionsName })
        .getByRole("button", { name: t("Invitations.resend.action") })
        .click();
      const resendDialog = page.getByRole("alertdialog", {
        name: t("Invitations.resend.dialogTitle"),
      });
      await expect(resendDialog).toContainText(
        t("Invitations.resend.dialogBody"),
      );
      await expectArabicScreen(page, state.width, {
        root: resendDialog,
        allow,
      });
      await resendDialog
        .getByRole("button", { name: t("Invitations.resend.confirm") })
        .click();
      await expect(
        page.getByText(t("Invitations.link.resentTitle")),
      ).toBeVisible();
      await expect(
        page.getByText(t("Invitations.link.resentBody")),
      ).toBeVisible();
      await expectArabicScreen(page, state.width, { allow });

      // Revoke: the dialog derives the recipient's name from the address and
      // isolates it in the Arabic sentence.
      await page.getByRole("button", { name: actionsName }).click();
      await page
        .getByRole("dialog", { name: actionsName })
        .getByRole("button", { name: t("Invitations.revoke.action") })
        .click();
      const revokeDialog = page.getByRole("alertdialog", {
        name: t("Invitations.revoke.dialogTitle", {
          name: isolateAuto(state.targetName),
        }),
      });
      await expect(revokeDialog).toContainText(
        t("Invitations.revoke.dialogBody", {
          firstName: isolateAuto(state.targetFirstName),
        }),
      );
      await expectArabicScreen(page, state.width, {
        root: revokeDialog,
        allow,
      });
      await revokeDialog
        .getByRole("button", { name: t("Invitations.revoke.confirm") })
        .click();
      await expect(
        page.getByText(t("Invitations.revoke.noticeTitle")),
      ).toBeVisible();
      await expect(
        page.getByText(
          t("Invitations.revoke.noticeBody", {
            email: isolateLtr(state.targetEmail),
          }),
        ),
      ).toBeVisible();
      // Resend keeps the previous row as revoked, so the address has two.
      await expect(
        page
          .locator("[data-invitation-row]", { hasText: state.targetEmail })
          .filter({ hasText: t("Invitations.status.revoked") }),
      ).toHaveCount(2);
      await expectArabicScreen(page, state.width, { allow });

      // A pending duplicate and an invalid address are Arabic field errors.
      // The one-time result panel hides the phone form, so reload first; the
      // reload also clears the in-memory link and notice.
      await page.reload();
      await waitForPageHydration(page);
      const emailInput = page.getByLabel(t("Invitations.create.emailLabel"));
      await emailInput.fill(pendingEmail);
      await page
        .getByRole("button", { name: t("Invitations.create.submit") })
        .click();
      await expect(
        page.getByText(t("Invitations.Errors.emailPending")),
      ).toBeVisible();
      await expectArabicScreen(page, state.width, { allow });

      await emailInput.fill("not-an-email");
      await page
        .getByRole("button", { name: t("Invitations.create.submit") })
        .click();
      await expect(
        page.getByText(t("Invitations.Validation.emailInvalid")),
      ).toBeVisible();
      await expectArabicScreen(page, state.width, { allow });
    }
  });
});

test.describe("Phase 3 slice 10 Arabic audit", () => {
  let run: Run;
  let owner: E2eUser;
  let agent: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let orgName: string;
  let organizationId: string;

  const OWNER_NAME = "Rana Owner";
  const AGENT_NAME = "Mona Agent";
  const CUSTOMER_NAME = "Cara Customer";
  const MEMBER_NAME = "Tom Okafor";
  const INVITE_EMAIL = "tom.okafor@northwind.co";
  const OWNER_INITIALS = "RO";
  const AGENT_INITIALS = "MA";
  const CUSTOMER_INITIALS = "CC";

  const HOUR = 3_600_000;

  function hoursAgo(hours: number): string {
    return new Date(Date.now() - hours * HOUR).toISOString();
  }

  async function seedAuditEvent(seed: {
    eventType: string;
    actorUserId?: string | null;
    actorType?: "user" | "system";
    entityType: "membership" | "invitation" | "ticket";
    entityId?: string;
    ticketId?: string | null;
    payload?: Record<string, unknown>;
    createdAt: string;
  }): Promise<string> {
    const id = randomUUID();
    await run.pg.query(
      `insert into public.audit_events
         (id, organization_id, ticket_id, actor_user_id, actor_type,
          entity_type, entity_id, event_type, payload, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)`,
      [
        id,
        organizationId,
        seed.ticketId ?? null,
        seed.actorUserId ?? null,
        seed.actorType ?? "user",
        seed.entityType,
        seed.entityId ?? randomUUID(),
        seed.eventType,
        JSON.stringify(seed.payload ?? {}),
        seed.createdAt,
      ],
    );
    run.track("audit_events", id);
    return id;
  }

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("ar-slice10-owner", OWNER_NAME);
    agent = await run.createUser("ar-slice10-agent", AGENT_NAME);
    customer = await run.createUser("ar-slice10-customer", CUSTOMER_NAME);
    orgSlug = `e2e-${run.id}-ar-slice10`;
    orgName = `E2E ${run.id} Arabic Slice10`;
    organizationId = await run.seedOrganization({
      name: orgName,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: agent.id, role: "agent" },
        { userId: customer.id, role: "customer" },
      ],
    });
  });

  test("the audit page, table and filters are Arabic at 390 and 1440", async ({
    page,
    request,
    baseURL,
  }) => {
    await seedAuditEvent({
      eventType: "invitation.created",
      entityType: "invitation",
      actorUserId: owner.id,
      payload: { email: INVITE_EMAIL, role: "agent" },
      createdAt: hoursAgo(2),
    });
    await seedAuditEvent({
      eventType: "membership.role_changed",
      entityType: "membership",
      actorUserId: agent.id,
      payload: { displayName: MEMBER_NAME },
      createdAt: hoursAgo(3),
    });

    await signInAsArabic(run, page, request, baseURL, owner);
    const leakAllow = [
      orgName,
      OWNER_NAME,
      AGENT_NAME,
      MEMBER_NAME,
      INVITE_EMAIL,
      OWNER_INITIALS,
    ];

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/audit`);
      await page.waitForURL((url) => url.searchParams.has("asOf"));

      await expect(
        page.getByRole("heading", { level: 1, name: t("Audit.title") }),
      ).toBeVisible();
      const table = page.getByRole("table", { name: t("Audit.title") });
      await expect(table).toBeVisible();
      for (const column of [
        t("Audit.table.columns.actor"),
        t("Audit.table.columns.action"),
        t("Audit.table.columns.target"),
        t("Audit.table.columns.time"),
      ]) {
        await expect(table).toContainText(column);
      }

      const rows = page.locator("[data-audit-row]");
      await expect(rows).toHaveCount(2);
      const newest = rows.first();
      await expect(newest).toContainText(
        t("Audit.Events.invitationCreated.action"),
      );
      await expect(
        newest.getByRole("link", {
          name: t("Audit.target.invitationWithRole", {
            email: isolateLtr(INVITE_EMAIL),
            role: t("Common.roles.agent"),
          }),
        }),
      ).toHaveAttribute("href", `/o/${orgSlug}/invitations`);
      await expect(
        newest.getByRole("link", { name: OWNER_NAME }),
      ).toHaveAttribute("href", `/o/${orgSlug}/members`);
      await expect(newest.locator("time")).toHaveAttribute(
        "datetime",
        /\d{4}-/,
      );

      await expect(
        page.getByText(t("Audit.footnote"), { exact: true }),
      ).toBeVisible();

      await expectArabicScreen(page, width, { allow: leakAllow });

      // Filters live in the URL at both layouts: selects on desktop, the
      // filters sheet on the phone.
      if (width === 1440) {
        await page
          .getByRole("combobox", { name: t("Audit.toolbar.eventTypeLabel") })
          .selectOption("membership.role_changed");
        await page.waitForURL(
          (url) => url.searchParams.get("type") === "membership.role_changed",
        );
        await expect(rows).toHaveCount(1);
        await page
          .getByRole("combobox", { name: t("Audit.toolbar.dateLabel") })
          .selectOption("7d");
        await page.waitForURL((url) => url.searchParams.get("range") === "7d");
      } else {
        await page
          .getByRole("button", { name: t("Audit.toolbar.filters") })
          .click();
        const sheet = page.getByRole("dialog", {
          name: t("Audit.toolbar.filters"),
        });
        await expect(sheet).toBeVisible();
        await expect(
          sheet.getByRole("group", {
            name: t("Audit.toolbar.eventTypeLegend"),
          }),
        ).toBeVisible();
        await expect(
          sheet.getByRole("button", { name: t("Common.actions.close") }),
        ).toBeVisible();
        await expectArabicScreen(page, width, { allow: leakAllow });
        await sheet
          .getByRole("link", {
            name: t("Audit.Events.membershipRoleChanged.label"),
            exact: true,
          })
          .click();
        await page.waitForURL(
          (url) => url.searchParams.get("type") === "membership.role_changed",
        );
        await expect(rows).toHaveCount(1);
        await expect(sheet).toBeHidden();
      }
    }
  });

  test("a filtered empty log states its Arabic reason and clears", async ({
    page,
    request,
    baseURL,
  }) => {
    await seedAuditEvent({
      eventType: "invitation.created",
      entityType: "invitation",
      actorUserId: owner.id,
      payload: { email: INVITE_EMAIL, role: "agent" },
      createdAt: hoursAgo(2),
    });

    await signInAsArabic(run, page, request, baseURL, owner);

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(
        `/o/${orgSlug}/audit?type=invitation.revoked&actor=${owner.id}`,
      );

      await expect(
        page.getByText(t("Audit.filteredEmpty.title")),
      ).toBeVisible();
      await expect(
        page.getByText(
          t("Audit.emptyReason.actorAndType", {
            actor: isolateAuto(OWNER_NAME),
            event: t("Audit.Events.invitationRevoked.empty"),
            suffix: t("Audit.emptyReason.suffix"),
          }),
        ),
      ).toBeVisible();
      await expect(page.locator("[data-audit-row]")).toHaveCount(0);

      await expectArabicScreen(page, width, {
        allow: [orgName, OWNER_NAME, OWNER_INITIALS],
      });

      await page.getByRole("link", { name: t("Common.filters.clear") }).click();
      await page.waitForURL((url) => url.pathname === `/o/${orgSlug}/audit`);
      await expect(page.locator("[data-audit-row]")).toHaveCount(1);
    }
  });

  test("structured rows resolve catalog labels and unknown history falls back", async ({
    page,
    request,
    baseURL,
  }) => {
    await seedAuditEvent({
      eventType: "membership.suspended",
      entityType: "membership",
      actorType: "system",
      payload: { displayName: MEMBER_NAME },
      createdAt: hoursAgo(2),
    });
    await seedAuditEvent({
      eventType: "membership.transferred",
      entityType: "membership",
      actorUserId: owner.id,
      payload: { displayName: "Legacy Member" },
      createdAt: hoursAgo(3),
    });
    await seedAuditEvent({
      eventType: "invitation.created",
      entityType: "invitation",
      actorUserId: owner.id,
      payload: { email: INVITE_EMAIL, role: "agent" },
      createdAt: hoursAgo(4),
    });

    await signInAsArabic(run, page, request, baseURL, owner);

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/audit`);

      const rows = page.locator("[data-audit-row]");
      await expect(rows).toHaveCount(3);

      const systemRow = rows.filter({
        hasText: t("Audit.actor.system"),
      });
      await expect(systemRow).toHaveCount(1);
      // The system actor is not a link to the members screen.
      await expect(
        systemRow.getByRole("link", { name: t("Audit.actor.system") }),
      ).toHaveCount(0);

      const legacyRow = rows.filter({ hasText: "Legacy Member" });
      await expect(legacyRow).toHaveCount(1);
      await expect(legacyRow).toContainText(
        t("Audit.Events.unknownMembership.action"),
      );
      await expect(legacyRow).not.toContainText("membership.transferred");

      await expectArabicScreen(page, width, {
        allow: [
          orgName,
          OWNER_NAME,
          MEMBER_NAME,
          INVITE_EMAIL,
          "Legacy Member",
          OWNER_INITIALS,
        ],
      });
    }
  });

  test("agent and customer access-denied states are Arabic", async ({
    page,
    request,
    baseURL,
  }) => {
    await signInAsArabic(run, page, request, baseURL, agent);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/audit`);

      await expect(
        page.getByRole("heading", {
          level: 2,
          name: t("Audit.denied.agentTitle"),
        }),
      ).toBeVisible();
      await expect(
        page.getByText(
          t("Audit.denied.agentExplanation", {
            organizationName: isolateAuto(orgName),
          }),
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: t("Audit.denied.agentAction") }),
      ).toHaveAttribute("href", `/o/${orgSlug}/tickets`);
      await expect(page.getByText(t("Audit.denied.agentNote"))).toBeVisible();
      await expectArabicScreen(page, width, {
        allow: [orgName, AGENT_NAME, AGENT_INITIALS],
      });
    }

    await signInAsArabic(run, page, request, baseURL, customer);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/audit`);

      await expect(
        page.getByRole("heading", {
          level: 2,
          name: t("Common.roleDenied.customerTitle"),
        }),
      ).toBeVisible();
      await expect(
        page.getByText(
          t("Common.roleDenied.customerExplanation", {
            organizationName: isolateAuto(orgName),
          }),
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("link", {
          name: t("Common.roleDenied.customerAction"),
        }),
      ).toHaveAttribute("href", `/o/${orgSlug}/tickets`);
      await expect(
        page.getByText(t("Common.roleDenied.customerNote")),
      ).toBeVisible();
      await expectArabicScreen(page, width, {
        allow: [orgName, CUSTOMER_NAME, CUSTOMER_INITIALS],
      });
    }
  });

  test("the customer-visible ticket event allowlist is preserved in Arabic", async ({
    page,
    request,
    baseURL,
  }) => {
    const subject = "Where is my refund?";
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
      body: "Here is the public story.",
    });

    const base = Date.parse(hoursAgo(3));
    const at = (seconds: number) =>
      new Date(base + seconds * 1000).toISOString();
    for (const seed of [
      {
        eventType: "ticket.created",
        actorUserId: customer.id,
        payload: { number: 1, status: "open" },
      },
      {
        eventType: "ticket.status_changed",
        actorUserId: owner.id,
        payload: { from_status: "open", to_status: "resolved" },
      },
      {
        eventType: "ticket.assigned",
        actorUserId: owner.id,
        payload: {
          from_assignee_user_id: null,
          to_assignee_user_id: agent.id,
        },
      },
      {
        eventType: "ticket.priority_changed",
        actorUserId: owner.id,
        payload: { from_priority: "low", to_priority: "urgent" },
      },
    ]) {
      await seedAuditEvent({
        ...seed,
        entityType: "ticket",
        entityId: ticketId,
        ticketId,
        createdAt: at(1),
      });
    }

    await signInAsArabic(run, page, request, baseURL, customer);

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/o/${orgSlug}/tickets/1`);

      await expect(page.locator("[data-history-event]")).toHaveCount(2);
      const created = page.locator('[data-history-event="ticket.created"]');
      await expect(created).toContainText(CUSTOMER_NAME);
      await expect(created).toContainText(
        t("Audit.TicketEvents.created.customer"),
      );

      const status = page.locator(
        '[data-history-event="ticket.status_changed"]',
      );
      await expect(status).toContainText(OWNER_NAME);
      await expect(status).toContainText(
        t("Audit.TicketEvents.statusChanged.fromTo", {
          from: t("Tickets.requestStatus.open"),
          to: t("Tickets.requestStatus.resolved"),
        }),
      );

      // The allowlist is not widened by the translation: assignment and
      // priority stay hidden from a customer, and no assignee name renders.
      await expect(page.getByText(AGENT_NAME)).toHaveCount(0);
      await expect(
        page.getByText(t("Audit.TicketEvents.assigned.bare")),
      ).toHaveCount(0);
      await expect(
        page.getByText(t("Audit.TicketEvents.priorityChanged.bare")),
      ).toHaveCount(0);

      await expectArabicScreen(page, width, {
        allow: [
          orgName,
          CUSTOMER_NAME,
          OWNER_NAME,
          subject,
          CUSTOMER_INITIALS,
          "Here is the public story.",
          ATTACHMENT_BYTE_UNIT_ALLOW,
        ],
      });
    }
  });
});

test.describe("Phase 4 Arabic locale switcher", () => {
  let run: Run;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
  });

  test("the login switcher sets Arabic before sign-in and survives the real callback", async ({
    page,
    baseURL,
  }) => {
    if (!baseURL) throw new Error("the login switcher test needs a baseURL");
    const user = await run.createUser("ar-login-switch", "Lina Switcher");
    const untrustedNext = "https://evil.example/phish";
    const loginPath = `/login?reason=provider-error&next=${encodeURIComponent(untrustedNext)}`;

    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(loginPath);
    await expect(page.locator("html")).toHaveAttribute("lang", "en-GB");
    await expectSwitcherOptions(page, {
      name: tEnglish("Common.language.label"),
      selected: "en",
    });

    await switchLocale(page, tEnglish("Common.language.label"), "ar");

    // The action never redirects: the full reload keeps path, reason and the
    // untrusted next value, and nothing navigates to it.
    await expect(page).toHaveURL(new URL(loginPath, baseURL).href);
    expect(new URL(page.url()).host).toBe(new URL(baseURL).host);
    await expectLocaleCookie(page.context(), ARABIC_LOCALE);
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expectSwitcherOptions(page, {
      name: t("Common.language.label"),
      selected: "ar",
    });
    await expect(
      page.getByText(t("Auth.login.reasons.provider-error.title")),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: t("Auth.login.reasons.provider-error.action"),
      }),
    ).toBeVisible();
    await expectArabicScreen(page, 390, { exclude: [SWITCHER_ENDONYM] });

    await page.setViewportSize({ width: 1440, height: 900 });
    await expectArabicScreen(page, 1440, { exclude: [SWITCHER_ENDONYM] });

    // Continue from the switched page into a real PKCE callback sign-in: the
    // locale cookie must outlive the exchange and the authenticated page.
    const { code, verifier } = await pkceCodeForEmail(user.email, baseURL);
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(supabaseUrl).toBeTruthy();
    await page.context().addCookies([
      {
        name: supabaseCodeVerifierCookieName(supabaseUrl!),
        value: JSON.stringify(verifier),
        url: baseURL,
      },
    ]);

    await page.goto(
      `/auth/callback?code=${code}&next=${encodeURIComponent("/account")}`,
    );
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(
      page.getByRole("heading", { level: 1, name: t("Account.page.title") }),
    ).toBeVisible();
    expect((await localeCookie(page.context()))?.value).toBe(ARABIC_LOCALE);
  });

  test("the Account Language section switches to Arabic and preserves the query", async ({
    page,
    request,
    baseURL,
  }) => {
    if (!baseURL) throw new Error("the Account switcher test needs a baseURL");
    const user = await run.createUser("ar-account-switch", "Rana Switcher");
    const orgName = `E2E ${run.id} Arabic Account Switch`;
    await run.seedOrganization({
      name: orgName,
      slug: `e2e-${run.id}-ar-switch`,
      members: [{ userId: user.id, role: "agent" }],
    });
    await run.signIn(request, page.context(), user);

    const accountPath = "/account?phase4=reload";
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(accountPath);
    await waitForPageHydration(page);

    // English first: Language sits between Appearance and Organisations.
    await expect(page.locator("[data-settings-section] h2")).toHaveText([
      tEnglish("Account.profile.title"),
      tEnglish("Account.appearance.title"),
      tEnglish("Common.language.label"),
      tEnglish("Account.memberships.title"),
      tEnglish("Account.section.title"),
    ]);
    await expectSwitcherOptions(page, {
      name: tEnglish("Common.language.label"),
      selected: "en",
    });

    // An email field is LTR even before the switch; it must stay LTR after.
    const email = page.locator("#account-verified-email");
    await expect(email).toHaveValue(user.email);
    await expect(email).toHaveAttribute("dir", "ltr");

    await switchLocale(page, tEnglish("Common.language.label"), "ar");

    await expect(page).toHaveURL(new URL(accountPath, baseURL).href);
    await expectLocaleCookie(page.context(), ARABIC_LOCALE);
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("[data-settings-section] h2")).toHaveText([
      t("Account.profile.title"),
      t("Account.appearance.title"),
      t("Common.language.label"),
      t("Account.memberships.title"),
      t("Account.section.title"),
    ]);
    await expectSwitcherOptions(page, {
      name: t("Common.language.label"),
      selected: "ar",
    });
    await expect(email).toHaveAttribute("dir", "ltr");
    await expect(page.locator("[data-membership-row]")).toContainText(orgName);

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await expectArabicScreen(page, width, {
        allow: [orgName, "RS"],
        exclude: [SWITCHER_ENDONYM],
      });
    }
  });

  test("switching language mid-draft keeps the draft and pending send and drops the stale notice", async ({
    page,
    request,
    baseURL,
  }) => {
    if (!baseURL) throw new Error("the mid-draft switch test needs a baseURL");
    const agent = await run.createUser("ar-draft-agent", "Dana Agent");
    const customer = await run.createUser("ar-draft-customer", "Cara Customer");
    const orgName = `E2E ${run.id} Arabic Drafts`;
    const orgSlug = `e2e-${run.id}-ar-drafts`;
    const organizationId = await run.seedOrganization({
      name: orgName,
      slug: orgSlug,
      members: [
        { userId: agent.id, role: "agent" },
        { userId: customer.id, role: "customer" },
      ],
    });
    const ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Draft across locales",
      status: "open",
    });
    await run.seedMessage({
      ticketId,
      authorUserId: customer.id,
      visibility: "public",
      body: "The first message.",
    });

    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    const ticketPath = `/o/${orgSlug}/tickets/1`;
    await page.goto(ticketPath);
    await waitForPageHydration(page);

    const composer = page.locator("[data-reply-composer-live]");
    const key = composer.locator('input[name="idempotencyKey"]');
    const body = `Draft kept across a locale switch ${run.id}`;
    await page.locator("#reply-body-public").fill(body);
    const firstKey = await key.inputValue();

    const lost = await loseReplyResponse(page, ticketPath);
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(page.getByText("Something went wrong")).toBeVisible();
    expect(lost.sentKey()).toBe(firstKey);
    await lost.stop();

    const before = await readComposerStorage(page);
    expect(Object.keys(before.draft)).toHaveLength(1);
    expect(Object.keys(before.pending)).toHaveLength(1);

    // A real action notice right before the switch: an empty display name
    // fails the profile server action on Account.
    await page.goto("/account?phase4=reload");
    await waitForPageHydration(page);
    await page.locator("#account-display-name").fill("");
    await page
      .getByRole("button", { name: tEnglish("Account.profile.save") })
      .click();
    await expect(page.locator("[data-error-summary]")).toBeVisible();

    await switchLocale(page, tEnglish("Common.language.label"), "ar");

    await expect(page).toHaveURL(
      new URL("/account?phase4=reload", baseURL).href,
    );
    await expectLocaleCookie(page.context(), ARABIC_LOCALE);
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    // The notice was client state of the old document: the reload drops it.
    await expect(page.locator("[data-error-summary]")).toHaveCount(0);
    await expect(page.locator("#account-display-name")).toHaveValue(
      "Dana Agent",
    );

    // Draft and pending entries survive byte for byte; no key carries a
    // locale segment, so a switch cannot orphan them.
    expect(await readComposerStorage(page)).toEqual(before);
    for (const storageKey of [
      ...Object.keys(before.draft),
      ...Object.keys(before.pending),
    ]) {
      expect(storageKey).not.toContain("locale");
      expect(storageKey).not.toMatch(/:(en|ar)(?::|$)/);
    }

    await expectArabicScreen(page, 1440, {
      allow: [orgName, "DA"],
      exclude: [SWITCHER_ENDONYM],
    });

    // Back on the ticket the restored composer is Arabic, keeps the sent key
    // (so a retry cannot duplicate) and shows no stale error.
    await page.goto(ticketPath);
    await waitForPageHydration(page);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("#reply-body-public")).toHaveValue(body);
    await expect(key).toHaveValue(firstKey);
    await expect(
      page.locator("[data-message-entry]", { hasText: body }),
    ).toHaveCount(1);
    await expect(page.getByText(t("Common.error.title"))).toHaveCount(0);
    await expect(
      page.getByRole("textbox", {
        name: t("Conversations.composer.messageLabel"),
      }),
    ).toBeVisible();
    expect(await readComposerStorage(page)).toEqual(before);
  });
});
