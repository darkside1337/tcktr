import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box } from "@/tests/support/geometry";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

const DAY_MS = 24 * 60 * 60 * 1000;

function isoInDays(days: number): string {
  return new Date(Date.now() + days * DAY_MS).toISOString();
}

const EXPIRED_AT = isoInDays(-1);

test.describe("P-14 invitations", () => {
  let run: Run;
  let owner: E2eUser;
  let admin: E2eUser;
  let agent: E2eUser;
  let orgSlug: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("invitations-owner", "Invitations Owner");
    admin = await run.createUser("invitations-admin", "Invitations Admin");
    agent = await run.createUser("invitations-agent", "Invitations Agent");

    orgSlug = `e2e-${run.id}-invitations`;
    organizationId = await run.seedOrganization({
      name: `E2E ${run.id} Invitations`,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: admin.id, role: "admin" },
        { userId: agent.id, role: "agent" },
      ],
    });
  });

  async function open(page: import("@playwright/test").Page) {
    await page.goto(`/o/${orgSlug}/invitations`);
  }

  function row(page: import("@playwright/test").Page, email: string) {
    return page.locator("[data-invitation-row]", { hasText: email });
  }

  async function openRowMenu(
    page: import("@playwright/test").Page,
    email: string,
  ) {
    await row(page, email)
      .getByRole("button", { name: `Actions for ${email}` })
      .click();
  }

  test("an owner creates a customer invitation and the link is shown once", async ({
    page,
    request,
  }) => {
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await run.signIn(request, page.context(), owner);
    await open(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await expect(
      page.getByRole("heading", { level: 1, name: "Invitations" }),
    ).toBeVisible();
    await expect(
      page.getByText("0 invitations", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Create invitation" }),
    ).toHaveCount(1);

    await page.getByLabel("Email address").fill("grace.tan@northwind.co");
    await page.getByRole("button", { name: "Create invitation" }).click();

    const createdNotice = page
      .getByRole("status")
      .filter({ hasText: "Invitation created" });
    await expect(createdNotice).toBeVisible();
    await expect(
      page.getByText(
        "Copy this link now. It is shown once and cannot be retrieved.",
      ),
    ).toBeVisible();
    await expect(createdNotice).not.toContainText("Invitation for");
    await expect(
      page.getByText("Invitation for grace.tan@northwind.co as Customer."),
    ).toBeVisible();
    await expect(
      page.getByText("Sending a new invitation replaces this link."),
    ).toHaveCount(0);
    const createBox = await box(page.locator("[data-invitation-create]"));
    const issuedBox = await box(page.locator("[data-issued-link]"));
    expect(issuedBox.x).toBeGreaterThan(createBox.x + createBox.width);
    expect(Math.round(issuedBox.y)).toBe(Math.round(createBox.y));
    expect(issuedBox.width).toBeLessThan(500);

    const link = await page.getByLabel("Invitation link").inputValue();
    expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);

    await page.getByRole("button", { name: "Copy link" }).click();
    await expect(page.getByText("Link copied.")).toBeVisible();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toBe(link);

    await page.reload();
    await expect(page.getByText("Invitation created")).toHaveCount(0);
    await expect(page.getByLabel("Invitation link")).toHaveCount(0);
    await expect(page.getByText("grace.tan@northwind.co")).toBeVisible();
    await expect(row(page, "grace.tan@northwind.co")).toContainText("Pending");
    await expect(row(page, "grace.tan@northwind.co")).toContainText("Customer");

    await expectNoBlockingAxe(page);

    // The rail activation is P4: an owner gets a live Invitations link.
    await expect(
      page.getByRole("link", { name: "Invitations", exact: true }),
    ).toHaveAttribute("href", `/o/${orgSlug}/invitations`);
  });

  test("an old slug keeps the invitation query through the canonical redirect", async ({
    page,
    request,
  }) => {
    const alias = `e2e-${run.id}-invitations-old`;
    await run.pg.query(
      "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
      [alias, organizationId],
    );
    run.track("organization_slugs", alias);

    try {
      await run.signIn(request, page.context(), owner);
      await page.goto(`/o/${alias}/invitations?foo=bar`);

      await page.waitForURL(
        (url) =>
          url.pathname === `/o/${orgSlug}/invitations` &&
          url.searchParams.get("foo") === "bar",
      );
      expect(new URL(page.url()).search).toBe("?foo=bar");
      await expect(
        page.getByRole("heading", { level: 1, name: "Invitations" }),
      ).toBeVisible();
    } finally {
      await run.pg.query(
        "delete from public.organization_slugs where slug = $1",
        [alias],
      );
    }
  });

  test("an admin resends and invalidates the previous link", async ({
    page,
    request,
  }) => {
    const email = "noah.klein@northwind.co";
    const seeded = await run.seedInvitation({
      organizationId,
      email,
      role: "customer",
      invitedBy: admin.id,
    });
    const baseURL = process.env.NEXT_PUBLIC_APP_URL;
    expect(baseURL).toBeTruthy();
    const oldLink = new URL(
      `/invite/${seeded.token}`,
      baseURL as string,
    ).toString();

    await run.signIn(request, page.context(), admin);
    await open(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(oldLink).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
    await expect(page.getByText("1 invitation", { exact: true })).toBeVisible();

    await openRowMenu(page, email);
    const menu = page.getByRole("dialog", { name: `Actions for ${email}` });
    await expect(menu).toBeVisible();
    await menu.getByRole("button", { name: "Resend invitation" }).click();

    const confirmation = page.getByRole("alertdialog", {
      name: "Resend invitation?",
    });
    await expect(confirmation).toBeVisible();
    await expect(confirmation).toContainText(
      "The current link stops working immediately. Only the new link will work.",
    );
    await confirmation
      .getByRole("button", { name: "Resend invitation" })
      .click();

    await expect(page.getByText("Invitation resent")).toBeVisible();
    await expect(
      page.getByText(
        "Copy the new link now. The previous link no longer works.",
      ),
    ).toBeVisible();
    await expect(
      page.getByText("Invitation for noah.klein@northwind.co as Customer."),
    ).toBeVisible();
    const newLink = await page.getByLabel("Invitation link").inputValue();
    expect(newLink).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
    expect(newLink).not.toBe(oldLink);

    await expect(row(page, email)).toHaveCount(2);
    await expect(row(page, email).filter({ hasText: "Pending" })).toHaveCount(
      1,
    );
    await expect(row(page, email).filter({ hasText: "Revoked" })).toHaveCount(
      1,
    );

    await page.reload();
    await expect(page.getByText("Invitation resent")).toHaveCount(0);
    await expect(page.getByLabel("Invitation link")).toHaveCount(0);
    await expect(row(page, email)).toHaveCount(2);

    await expectNoBlockingAxe(page);
  });

  test("the issued link stays 16px and its copied status never outlives its link", async ({
    page,
    request,
  }) => {
    const email = "copy.state@northwind.co";
    await run.seedInvitation({
      organizationId,
      email,
      role: "customer",
      invitedBy: owner.id,
    });
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await run.signIn(request, page.context(), owner);
    await open(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const confirmation = page.getByRole("alertdialog", {
      name: "Resend invitation?",
    });
    async function resend() {
      await openRowMenu(page, email);
      await page
        .getByRole("dialog", { name: `Actions for ${email}` })
        .getByRole("button", { name: "Resend invitation" })
        .click();
      await confirmation
        .getByRole("button", { name: "Resend invitation" })
        .click();
    }

    await resend();
    const linkInput = page.getByLabel("Invitation link");
    await expect(linkInput).toBeVisible();
    const firstLink = await linkInput.inputValue();
    expect(firstLink).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
    await expect(row(page, email)).toHaveCount(2);
    await expect(row(page, email).filter({ hasText: "Pending" })).toHaveCount(
      1,
    );
    await expect(row(page, email).filter({ hasText: "Revoked" })).toHaveCount(
      1,
    );

    // iOS zooms the page when a focused input computes below 16px.
    const fontSize = await linkInput.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).fontSize),
    );
    expect(fontSize).toBeGreaterThanOrEqual(16);

    const copied = page.getByText("Link copied.");
    const copyButton = page.getByRole("button", { name: "Copy link" });
    await copyButton.click();
    await expect(copied).toBeVisible();

    // Resending updates the same mounted card: the old confirmation must not
    // describe the new link.
    await resend();
    await expect(linkInput).not.toHaveValue(firstLink);
    await expect(copied).toHaveCount(0);
    const secondLink = await linkInput.inputValue();
    expect(secondLink).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);

    await copyButton.click();
    await expect(copied).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      secondLink,
    );

    // The confirmation is transient and clears itself; no sleep needed.
    await expect(copied).toHaveCount(0, { timeout: 5000 });
  });

  test("revoking an invitation retires its issued link card", async ({
    page,
    request,
  }) => {
    const email = "dead.link@northwind.co";
    await run.seedInvitation({
      organizationId,
      email,
      role: "customer",
      invitedBy: owner.id,
    });
    await run.signIn(request, page.context(), owner);
    await open(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Resend so a fresh one-time link card is issued beside the list.
    await openRowMenu(page, email);
    await page
      .getByRole("dialog", { name: `Actions for ${email}` })
      .getByRole("button", { name: "Resend invitation" })
      .click();
    const resendConfirmation = page.getByRole("alertdialog", {
      name: "Resend invitation?",
    });
    await resendConfirmation
      .getByRole("button", { name: "Resend invitation" })
      .click();
    await expect(page.getByText("Invitation resent")).toBeVisible();
    await expect(page.locator("[data-issued-link]")).toHaveCount(1);
    await expect(page.getByLabel("Invitation link")).toBeVisible();
    await expect(row(page, email)).toHaveCount(2);
    await expect(row(page, email).filter({ hasText: "Pending" })).toHaveCount(
      1,
    );
    await expect(row(page, email).filter({ hasText: "Revoked" })).toHaveCount(
      1,
    );

    const pendingRow = row(page, email).filter({ hasText: "Pending" });
    const revokeConfirmation = page.getByRole("alertdialog", {
      name: "Revoke Dead Link's invitation?",
    });

    // Cancelling the revoke leaves the invitation valid, so its one-time
    // link must be preserved.
    await pendingRow
      .getByRole("button", { name: `Actions for ${email}` })
      .click();
    await page
      .getByRole("dialog", { name: `Actions for ${email}` })
      .getByRole("button", { name: "Revoke" })
      .click();
    await expect(revokeConfirmation).toBeVisible();
    await revokeConfirmation.getByRole("button", { name: "Cancel" }).click();
    await expect(revokeConfirmation).toBeHidden();
    await expect(page.locator("[data-issued-link]")).toHaveCount(1);
    await expect(page.getByLabel("Invitation link")).toBeVisible();

    // Confirming the revoke retires the now-dead link card beside the notice.
    await pendingRow
      .getByRole("button", { name: `Actions for ${email}` })
      .click();
    await page
      .getByRole("dialog", { name: `Actions for ${email}` })
      .getByRole("button", { name: "Revoke" })
      .click();
    await expect(revokeConfirmation).toBeVisible();
    await revokeConfirmation
      .getByRole("button", { name: "Revoke invitation" })
      .click();

    await expect(
      page.getByRole("status").filter({ hasText: "Invitation revoked" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        `The link for ${email} no longer works. The invitation stays in the list.`,
      ),
    ).toBeVisible();
    await expect(page.locator("[data-issued-link]")).toHaveCount(0);
    await expect(page.getByLabel("Invitation link")).toHaveCount(0);
  });

  test("revoking another invitation preserves an issued link card", async ({
    page,
    request,
  }) => {
    const issuedEmail = "keep.link@northwind.co";
    const revokedEmail = "other.person@northwind.co";
    await run.seedInvitation({
      organizationId,
      email: issuedEmail,
      role: "customer",
      invitedBy: owner.id,
    });
    await run.seedInvitation({
      organizationId,
      email: revokedEmail,
      role: "customer",
      invitedBy: owner.id,
    });
    await run.signIn(request, page.context(), owner);
    await open(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await openRowMenu(page, issuedEmail);
    await page
      .getByRole("dialog", { name: `Actions for ${issuedEmail}` })
      .getByRole("button", { name: "Resend invitation" })
      .click();
    const resendConfirmation = page.getByRole("alertdialog", {
      name: "Resend invitation?",
    });
    await resendConfirmation
      .getByRole("button", { name: "Resend invitation" })
      .click();
    await expect(page.getByText("Invitation resent")).toBeVisible();
    const linkInput = page.getByLabel("Invitation link");
    const issuedLink = await linkInput.inputValue();
    await expect(page.locator("[data-issued-link]")).toHaveCount(1);

    await openRowMenu(page, revokedEmail);
    await page
      .getByRole("dialog", { name: `Actions for ${revokedEmail}` })
      .getByRole("button", { name: "Revoke" })
      .click();
    const revokeConfirmation = page.getByRole("alertdialog", {
      name: "Revoke Other Person's invitation?",
    });
    await revokeConfirmation
      .getByRole("button", { name: "Revoke invitation" })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "Invitation revoked" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        `The link for ${revokedEmail} no longer works. The invitation stays in the list.`,
      ),
    ).toBeVisible();

    await expect(page.locator("[data-issued-link]")).toHaveCount(1);
    await expect(linkInput).toBeVisible();
    await expect(linkInput).toHaveValue(issuedLink);
  });

  test("an agent gets P-23 in the staff shell with no form or live rail link", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await open(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Only owners and admins can manage invitations",
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        `You are an agent in E2E ${run.id} Invitations. Invitations belong to owners and admins. You can still work the queue.`,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Back to queue" }),
    ).toBeVisible();
    await expect(
      page.getByText("Ask an owner or admin to invite someone."),
    ).toBeVisible();

    await expect(
      page.getByRole("button", { name: "Invitations", exact: true }),
    ).toHaveAttribute("aria-disabled", "true");
    await expect(
      page.getByRole("link", { name: "Invitations", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Create invitation" }),
    ).toHaveCount(0);
    await expect(page.getByLabel("Email address")).toHaveCount(0);
    await expect(page.locator("[data-invitation-create]")).toHaveCount(0);

    await expectNoBlockingAxe(page);
  });

  test("an invalid address is a field error beside the input", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await open(page);

    const email = page.getByLabel("Email address");
    await email.fill("not-an-email");
    await page.getByRole("button", { name: "Create invitation" }).click();

    const error = page.getByText(
      "Enter an email address in the form name@example.com.",
    );
    await expect(error).toBeVisible();
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(email).toHaveAttribute(
      "aria-describedby",
      "invitation-email-error",
    );
    await expect(page.getByText("No invitations yet")).toBeVisible();
  });

  test("a duplicate address points at the pending row's resend path", async ({
    page,
    request,
  }) => {
    const email = "ines.duarte@northwind.co";
    await run.seedInvitation({
      organizationId,
      email,
      role: "customer",
      invitedBy: owner.id,
    });
    await run.signIn(request, page.context(), owner);
    await open(page);

    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Create invitation" }).click();

    await expect(
      page.getByText(
        "That address already has a pending invitation. Resend it instead.",
      ),
    ).toBeVisible();
    await expect(row(page, email)).toHaveCount(1);
    await expect(page.getByLabel("Email address")).toHaveValue(email);

    await openRowMenu(page, email);
    await expect(
      page
        .getByRole("dialog", { name: `Actions for ${email}` })
        .getByRole("button", { name: "Resend invitation" }),
    ).toBeVisible();
  });

  test("expired, accepted and revoked rows show their status and actions", async ({
    page,
    request,
  }) => {
    const pending = await run.seedInvitation({
      organizationId,
      email: "pending.person@northwind.co",
      role: "customer",
      invitedBy: owner.id,
      expiresAt: isoInDays(7),
    });
    const expired = await run.seedInvitation({
      organizationId,
      email: "expired.person@northwind.co",
      role: "agent",
      invitedBy: owner.id,
      expiresAt: EXPIRED_AT,
    });
    const accepted = await run.seedInvitation({
      organizationId,
      email: "accepted.person@northwind.co",
      role: "admin",
      invitedBy: owner.id,
      acceptedAt: isoInDays(-2),
    });
    const revoked = await run.seedInvitation({
      organizationId,
      email: "revoked.person@northwind.co",
      role: "customer",
      invitedBy: owner.id,
      revokedAt: isoInDays(-1),
    });

    await run.signIn(request, page.context(), owner);
    await open(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await expect(row(page, pending.email)).toContainText("Pending");
    await expect(row(page, expired.email)).toContainText("Expired");
    await expect(row(page, accepted.email)).toContainText("Accepted");
    await expect(row(page, revoked.email)).toContainText("Revoked");

    // Pending offers Resend and a live Revoke action.
    await openRowMenu(page, pending.email);
    const pendingMenu = page.getByRole("dialog", {
      name: `Actions for ${pending.email}`,
    });
    await expect(
      pendingMenu.getByRole("button", { name: "Resend invitation" }),
    ).toBeVisible();
    const pendingRevoke = pendingMenu.getByRole("button", { name: "Revoke" });
    await expect(pendingRevoke).toBeVisible();
    await expect(pendingRevoke).not.toHaveAttribute("aria-disabled", "true");
    await expect(
      pendingMenu.getByText(
        "Revoking an invitation arrives in a later release.",
      ),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");

    // Expired offers Resend and a live Revoke.
    await openRowMenu(page, expired.email);
    const expiredMenu = page.getByRole("dialog", {
      name: `Actions for ${expired.email}`,
    });
    await expect(
      expiredMenu.getByRole("button", { name: "Resend invitation" }),
    ).toBeVisible();
    const expiredRevoke = expiredMenu.getByRole("button", { name: "Revoke" });
    await expect(expiredRevoke).toBeVisible();
    await expect(expiredRevoke).not.toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: `Actions for ${expired.email}` }),
    ).toBeFocused();

    // Accepted and revoked rows offer nothing, and no row offers Copy link.
    await expect(
      row(page, accepted.email).getByRole("button", {
        name: `Actions for ${accepted.email}`,
      }),
    ).toHaveCount(0);
    await expect(
      row(page, revoked.email).getByRole("button", {
        name: `Actions for ${revoked.email}`,
      }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Copy link" })).toHaveCount(
      0,
    );

    // Revoking is a live alertdialog that updates the row and announces it.
    await openRowMenu(page, pending.email);
    const livePendingMenu = page.getByRole("dialog", {
      name: `Actions for ${pending.email}`,
    });
    await livePendingMenu.getByRole("button", { name: "Revoke" }).click();
    const confirmation = page.getByRole("alertdialog", {
      name: "Revoke Pending Person's invitation?",
    });
    await expect(confirmation).toBeVisible();
    await expect(confirmation).toContainText(
      "The link stops working immediately. The invitation stays in this list as revoked. Pending needs a new invitation to join.",
    );
    await confirmation
      .getByRole("button", { name: "Revoke invitation" })
      .click();

    const revokeSuccess = page
      .getByRole("status")
      .filter({ hasText: "Invitation revoked" });
    await expect(revokeSuccess).toBeVisible();
    await expect(
      page.getByText(
        "The link for pending.person@northwind.co no longer works. The invitation stays in the list.",
      ),
    ).toBeVisible();
    const createBox = await box(page.locator("[data-invitation-create]"));
    const resultBox = await box(page.locator("[data-invitation-result]"));
    expect(resultBox.x).toBeGreaterThan(createBox.x + createBox.width);
    expect(Math.round(resultBox.y)).toBe(Math.round(createBox.y));
    expect(resultBox.width).toBeLessThan(500);
    await expect(
      page.locator("[data-invitation-create]").getByText("Invitation revoked"),
    ).toHaveCount(0);
    await expect(row(page, pending.email)).toHaveCount(1);
    await expect(row(page, pending.email)).toContainText("Revoked");
    await expect(
      row(page, pending.email).getByRole("button", {
        name: `Actions for ${pending.email}`,
      }),
    ).toHaveCount(0);
    await expect(
      page.getByText("Revoking an invitation arrives in a later release."),
    ).toHaveCount(0);

    await expectNoBlockingAxe(page);

    // The revoked link is refused when opened.
    await page.goto(`/invite/${pending.token}`);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "This invitation was revoked",
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "The link no longer works. Ask an administrator for a new invitation.",
      ),
    ).toBeVisible();
  });

  test("first load keeps the header and form and announces the loader once", async ({
    page,
    request,
  }) => {
    await run.seedInvitation({
      organizationId,
      email: "loading.person@northwind.co",
      role: "customer",
      invitedBy: owner.id,
    });

    await run.signIn(request, page.context(), owner);
    const response = await page.goto(`/o/${orgSlug}/invitations`);
    if (!response) throw new Error("invitations page did not respond");
    expect(response.status()).toBe(200);

    // The fallback is server-streamed; the transport is the only place a fast
    // local query leaves it observable. It must be present exactly once with
    // the header and create form already in place.
    const html = (await response.text()) ?? "";
    // The RSC payload repeats the text; only the rendered fallback element is
    // an announcement, and there must be exactly one of it.
    expect(
      html.match(
        /<p role="status" aria-live="polite" class="sr-only">Loading invitations<\/p>/g,
      ) ?? [],
    ).toHaveLength(1);
    expect(html.match(/data-slot="invitations-loading"/g) ?? []).toHaveLength(
      1,
    );
    expect(html).toContain("Create invitation");
    expect(html).toContain("Invitations");

    await expect(
      page.getByRole("heading", { level: 1, name: "Invitations" }),
    ).toBeVisible();
    await expect(page.getByLabel("Email address")).toBeVisible();
    await expect(page.getByText("loading.person@northwind.co")).toBeVisible();
    await expect(page.getByText("Loading invitations")).toHaveCount(0);
  });

  test("an empty list shows the no-data copy and the create path without scrolling at 900", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);

    await expect(
      page.getByText("0 invitations", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("No invitations yet")).toBeVisible();
    await expect(
      page.getByText(
        "Invitations you send stay here with their status until they are accepted or revoked.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Create invitation" }),
    ).toHaveCount(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight),
    ).toBeLessThanOrEqual(900);
  });

  test("390 stacks record cards and opens the shared menu as a sheet", async ({
    page,
    request,
  }) => {
    const seeded = await run.seedInvitation({
      organizationId,
      email: "phone.person@northwind.co",
      role: "customer",
      invitedBy: owner.id,
      expiresAt: isoInDays(7),
    });

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);

    await expect(
      page.locator("[data-invitations-list] [data-admin-header]"),
    ).toBeHidden();
    const invitationRow = row(page, seeded.email);
    await expect(invitationRow).toBeVisible();
    expect(
      await invitationRow.evaluate(
        (element) => getComputedStyle(element).display,
      ),
    ).toBe("flex");
    const card = await invitationRow.evaluate((element) => {
      const parent = element.parentElement;
      if (!parent) throw new Error("missing invitation card");
      const style = getComputedStyle(parent);
      return { radius: style.borderRadius, borderWidth: style.borderTopWidth };
    });
    expect(card.radius).toBe("12px");
    expect(card.borderWidth).toBe("1px");
    expect(
      await page
        .locator("[data-invitations-list] ul")
        .evaluate((element) => getComputedStyle(element).rowGap),
    ).toBe("8px");
    await expect(invitationRow).toContainText(/Sent\s+\d/);
    await expect(invitationRow).toContainText(/Expires\s+\d/);

    const trigger = invitationRow.getByRole("button", {
      name: `Actions for ${seeded.email}`,
    });
    await openRowMenu(page, seeded.email);

    const sheet = page.getByRole("dialog", {
      name: `Actions for ${seeded.email}`,
    });
    await expect(sheet).toBeVisible();
    const sheetBox = await box(sheet);
    expect(Math.round(sheetBox.width)).toBe(390);
    expect(Math.round(sheetBox.y + sheetBox.height)).toBe(844);
    await expect(
      sheet.getByRole("button", { name: "Resend invitation" }),
    ).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(overflow).toBe(390);

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(trigger).toBeFocused();

    await expectNoBlockingAxe(page);
  });

  test("the row menu closes when the layout crosses the breakpoint", async ({
    page,
    request,
  }) => {
    const seeded = await run.seedInvitation({
      organizationId,
      email: "breakpoint.person@northwind.co",
      role: "customer",
      invitedBy: owner.id,
      expiresAt: isoInDays(7),
    });

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);

    const trigger = row(page, seeded.email).getByRole("button", {
      name: `Actions for ${seeded.email}`,
    });
    const menu = page.getByRole("dialog", {
      name: `Actions for ${seeded.email}`,
    });

    // The sheet trigger only appears once hydration has settled the media
    // query, so this also waits for the page to be interactive.
    await expect(trigger).toHaveAttribute("data-slot", "sheet-trigger");
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(trigger).toHaveAttribute("data-slot", "popover-trigger");

    await trigger.click();
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute("data-slot", "popover-content");

    // Crossing down closes the popover instead of carrying it into the sheet.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(trigger).toHaveAttribute("data-slot", "sheet-trigger");
    await expect(menu).toBeHidden();

    // Crossing up closes the sheet instead of carrying it into the popover.
    await trigger.click();
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute("data-slot", "sheet-content");
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(trigger).toHaveAttribute("data-slot", "popover-trigger");
    await expect(menu).toBeHidden();

    // Returning to the width that opened it leaves it closed, and the trigger
    // still opens the surface that matches the current viewport.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(trigger).toHaveAttribute("data-slot", "sheet-trigger");
    await expect(menu).toBeHidden();
    await trigger.click();
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute("data-slot", "sheet-content");
  });

  test("cancelling a nested dialog returns focus to the row trigger", async ({
    page,
    request,
  }) => {
    const seeded = await run.seedInvitation({
      organizationId,
      email: "focus.person@northwind.co",
      role: "customer",
      invitedBy: owner.id,
      expiresAt: isoInDays(7),
    });

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);

    const trigger = row(page, seeded.email).getByRole("button", {
      name: `Actions for ${seeded.email}`,
    });
    await expect(trigger).toHaveAttribute("data-slot", "sheet-trigger");
    await trigger.click();

    const sheet = page.getByRole("dialog", {
      name: `Actions for ${seeded.email}`,
    });
    await sheet.getByRole("button", { name: "Resend invitation" }).click();

    const confirmation = page.getByRole("alertdialog", {
      name: "Resend invitation?",
    });
    await expect(confirmation).toBeVisible();
    expect(
      await page.evaluate(
        () => document.activeElement?.closest('[role="alertdialog"]') !== null,
      ),
    ).toBe(true);

    await confirmation.getByRole("button", { name: "Cancel" }).click();
    await expect(confirmation).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("1440 keeps the create block 720, the list 1176 and rows 64", async ({
    page,
    request,
  }) => {
    await run.seedInvitation({
      organizationId,
      email: "geometry.person@northwind.co",
      role: "customer",
      invitedBy: owner.id,
    });

    await run.signIn(request, page.context(), owner);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);

    const createBox = await box(page.locator("[data-invitation-create]"));
    expect(Math.round(createBox.width)).toBe(720);
    expect(Math.round(createBox.y)).toBe(174);

    const listBox = await box(page.locator("[data-invitations-list]"));
    expect(Math.round(listBox.width)).toBe(1176);
    expect(Math.round(listBox.y)).toBe(577);

    const rowBox = await box(page.locator("[data-invitation-row]").first());
    expect(Math.round(rowBox.height)).toBe(64);

    // The six-column admin grid must actually resolve: a missing
    // --admin-grid collapses the row to one column (the empty/stacked look).
    const rowGrid = await page
      .locator("[data-invitation-row]")
      .first()
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns);
    expect(rowGrid.trim().split(/\s+/)).toHaveLength(6);

    await expectNoBlockingAxe(page);
  });

  test("a blocked clipboard asks for a manual copy", async ({
    page,
    request,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: undefined,
      });
      document.execCommand = () => false;
    });

    await run.signIn(request, page.context(), owner);
    await open(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByLabel("Email address").fill("copy.fallback@northwind.co");
    await page.getByRole("button", { name: "Create invitation" }).click();

    await expect(page.getByText("Invitation created")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
    await expect(page.getByText("Press Ctrl/Cmd+C to copy.")).toBeVisible();
  });
});
