import { isolateAuto, isolateLtr } from "@/lib/i18n/bidi";
import { expectArabicScreen, signInAsArabic } from "@/tests/support/arabic";
import {
  ATTACHMENT_LATIN_ALLOW,
  attachmentRow,
  selectFiles,
  textPayload,
} from "@/tests/support/attachment-ui";
import { waitForPageHydration } from "@/tests/support/hydration";
import { createTestTranslator } from "@/tests/support/i18n";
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
    await signInAsArabic(run, page, request, baseURL, customer);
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

    await expectArabicScreen(page, width, {
      root: page.locator("main"),
      allow: ["CC", ...ATTACHMENT_LATIN_ALLOW],
    });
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
    await signInAsArabic(run, page, request, baseURL, customer);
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

    await expectArabicScreen(page, width, {
      root: field,
      allow: [...ATTACHMENT_LATIN_ALLOW, "arabic-mobile-note.txt"],
    });
  });
});

test.describe("Phase 3 slice 7 Arabic staff tickets on mobile", () => {
  let run: Run;
  let owner: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let organizationId: string;

  const STAFF_NAME = "Sami Staff";

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("ar-mobile-staff", STAFF_NAME);
    customer = await run.createUser(
      "ar-mobile-staff-customer",
      "Cara Customer",
    );
    orgSlug = `e2e-${run.id}-ar-mobile-staff`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Arabic Mobile Staff`,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: customer.id, role: "customer" },
      ],
    });
    await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Mobile staff ticket",
      status: "open",
      priority: "high",
      assigneeUserId: owner.id,
    });
  });

  test("the staff queue sheet and ticket summary are Arabic with 44px targets", async ({
    page,
    request,
    baseURL,
  }) => {
    await signInAsArabic(run, page, request, baseURL, owner);
    const width = page.viewportSize()?.width ?? 390;

    await page.goto(`/o/${orgSlug}/tickets`);
    await expect(
      page.getByRole("heading", { level: 1, name: t("Tickets.queue.title") }),
    ).toBeVisible();

    const filters = page.getByRole("button", {
      name: t("Tickets.queue.toolbar.filters"),
    });
    const filtersBox = await filters.boundingBox();
    expect(filtersBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await filters.tap();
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
    // Scan the sheet while it is open: the close control is catalog copy, not
    // the primitive's English fallback.
    await expect(
      sheet.getByRole("button", { name: t("Common.actions.close") }),
    ).toBeVisible();
    await expectArabicScreen(page, width, {
      root: sheet,
      allow: [STAFF_NAME],
    });
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    await expectArabicScreen(page, width, {
      allow: [STAFF_NAME, "Cara Customer", "SS", "CC", "Mobile staff ticket"],
    });

    await page.goto(`/o/${orgSlug}/tickets/1`);
    await expect(page.locator("[data-ticket-summary]")).toBeVisible();
    const details = page.getByRole("button", {
      name: t("Tickets.staffDetail.ticketDetails"),
    });
    const detailsBox = await details.boundingBox();
    expect(detailsBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await details.tap();
    const detailsSheet = page.getByRole("dialog", {
      name: t("Tickets.staffDetail.ticketDetails"),
    });
    await expect(detailsSheet).toBeVisible();
    await expect(
      detailsSheet.getByText(t("Tickets.staffDetail.fact.requester"), {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      detailsSheet.getByRole("radio", {
        name: t("Tickets.queueStatus.open"),
      }),
    ).toBeChecked();

    await expectArabicScreen(page, width, {
      allow: [STAFF_NAME, "Cara Customer", "SS", "CC", "Mobile staff ticket"],
    });
  });
});

test.describe("Phase 3 slice 5 Arabic notifications on mobile", () => {
  let run: Run;
  let customer: E2eUser;
  let orgSlug: string;
  let organizationId: string;
  let ticketId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    customer = await run.createUser("ar-mobile-notify", "Cara Customer");
    orgSlug = `e2e-${run.id}-ar-mobile-notify`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Arabic Mobile Notify`,
      slug: orgSlug,
      members: [{ userId: customer.id, role: "customer" }],
    });
    ticketId = await run.seedTicket({
      organizationId,
      number: 7,
      customerUserId: customer.id,
      subject: "Printer is offline",
    });
  });

  test("the notification sheet is Arabic with 44px targets and no leak", async ({
    page,
    request,
    baseURL,
  }) => {
    await signInAsArabic(run, page, request, baseURL, customer);
    const id = await run.seedNotification({
      recipientUserId: customer.id,
      organizationId,
      ticketId,
      type: "ticket.status_changed",
    });

    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);

    const bell = page.getByRole("button", {
      name: t("Notifications.bell.unread", { count: 1 }),
    });
    const box = await bell.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    await bell.tap();
    const panel = page.getByRole("dialog", {
      name: t("Notifications.panel.title"),
    });
    await expect(panel).toBeVisible();
    await expect(
      panel.getByRole("button", { name: t("Notifications.panel.close") }),
    ).toBeVisible();
    await expect(
      panel.locator(
        `a[data-notification-id="${id}"] [data-notification-title]`,
      ),
    ).toHaveText(
      t("Notifications.item.title.statusChanged.ticket", {
        ticket: isolateLtr("TCK-7"),
      }),
    );

    await expectArabicScreen(page, page.viewportSize()?.width ?? 390, {
      root: panel,
    });
  });
});

test.describe("Phase 3 slice 9 Arabic members and invitations on mobile", () => {
  let run: Run;
  let owner: E2eUser;
  let orgSlug: string;
  let organizationId: string;

  const OWNER_NAME = "Rana Owner";
  const AGENT_NAME = "Mona Agent";
  const INVITEE_EMAIL = "noah.klein@northwind.co";

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("ar-mobile-slice9-owner", OWNER_NAME);
    orgSlug = `e2e-${run.id}-ar-mobile-slice9`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Arabic Mobile Slice9`,
      slug: orgSlug,
      members: [{ userId: owner.id, role: "owner" }],
    });
    const agent = await run.createUser("ar-mobile-slice9-agent", AGENT_NAME);
    await run.seedMembership(organizationId, {
      userId: agent.id,
      role: "agent",
    });
    await run.seedInvitation({
      organizationId,
      email: INVITEE_EMAIL,
      role: "customer",
      invitedBy: owner.id,
    });
  });

  test("the members and invitations row menus open as Arabic sheets", async ({
    page,
    request,
    baseURL,
  }) => {
    await signInAsArabic(run, page, request, baseURL, owner);
    const width = page.viewportSize()?.width ?? 390;

    const memberActions = t("Members.row.actions", {
      name: isolateAuto(AGENT_NAME),
    });
    await page.goto(`/o/${orgSlug}/members`);
    await waitForPageHydration(page);
    await expect(
      page.getByRole("heading", { level: 1, name: t("Members.title") }),
    ).toBeVisible();
    await page.getByRole("button", { name: memberActions }).tap();
    const memberSheet = page.getByRole("dialog", { name: memberActions });
    await expect(memberSheet).toBeVisible();
    await expect(
      memberSheet.getByRole("button", { name: t("Members.actions.suspend") }),
    ).toBeVisible();
    await expectArabicScreen(page, width, {
      root: memberSheet,
      allow: [AGENT_NAME],
    });
    await page.keyboard.press("Escape");
    await expect(memberSheet).toBeHidden();

    await expectArabicScreen(page, width, {
      allow: [OWNER_NAME, AGENT_NAME, "RO", "MA"],
    });

    const invitationActions = t("Invitations.row.actions", {
      email: isolateLtr(INVITEE_EMAIL),
    });
    await page.goto(`/o/${orgSlug}/invitations`);
    await waitForPageHydration(page);
    await expect(
      page.getByRole("heading", { level: 1, name: t("Invitations.title") }),
    ).toBeVisible();
    await page.getByRole("button", { name: invitationActions }).tap();
    const invitationSheet = page.getByRole("dialog", {
      name: invitationActions,
    });
    await expect(invitationSheet).toBeVisible();
    await expect(
      invitationSheet.getByRole("button", {
        name: t("Invitations.resend.action"),
      }),
    ).toBeVisible();
    await expect(
      invitationSheet.getByRole("button", {
        name: t("Invitations.revoke.action"),
      }),
    ).toBeVisible();
    await expectArabicScreen(page, width, {
      root: invitationSheet,
      allow: [INVITEE_EMAIL],
    });
    await page.keyboard.press("Escape");
    await expect(invitationSheet).toBeHidden();

    await expectArabicScreen(page, width, {
      allow: [OWNER_NAME, INVITEE_EMAIL, "RO"],
    });
  });
});
