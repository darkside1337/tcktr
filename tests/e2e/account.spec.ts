import { expect, test, type E2eUser, type Run } from "@/tests/support/run";
import { box } from "@/tests/support/geometry";

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const INVALID_PNG = Buffer.from("not a png");

const P19_LEAD = "Your profile and the organisations you belong to.";
const SAVED_COPY = "Your display name and avatar are up to date.";
const AVATAR_FAILURE_COPY =
  "Nothing has changed. Your current avatar is still in use.";
const P20_WARNING_1 =
  "Your sign-in, display name, avatar and memberships are deleted. Assigned tickets become unassigned, and invitations you sent are revoked.";
const P20_WARNING_2 =
  "Tickets, replies, internal notes, attachments and audit history stay, with your name shown as Deleted User.";
const P20_HELPER =
  "The address must match exactly. Delete account stays held until it does.";
const P20_FAILURE_COPY =
  "The result could not be confirmed, so reload the page to check your account before trying again.";
const DELETED_LOGIN_BODY =
  "You have been signed out. Your history stays with your tickets, shown as Deleted User.";
const P21_HEADING = "This page does not exist";
const P21_EXPLANATION =
  "The link may be out of date or mistyped. Nothing has changed in your account.";

test.describe("S-11 P-19/P-20/P-21 account", () => {
  let run: Run;
  let owner: E2eUser;
  let member: E2eUser;
  let customer: E2eUser;
  let loner: E2eUser;
  let orgName: string;
  let orgSlug: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("account-owner", "Account Owner");
    member = await run.createUser("account-member", "Account Member");
    customer = await run.createUser("account-customer", "Account Customer");
    loner = await run.createUser("account-loner", "Account Loner");

    orgName = `E2E ${run.id} Account`;
    orgSlug = `e2e-${run.id}-account`;
    organizationId = await run.seedOrganization({
      name: orgName,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: member.id, role: "agent" },
        { userId: customer.id, role: "customer" },
      ],
    });
  });

  test("the account menu links Profile and account above Create organisation, and P-19 signs out without a notice", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), member);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);

    await page.getByRole("button", { name: /Account menu for/ }).click();
    await expect(page.getByRole("menuitem")).toHaveText([
      "Profile and account",
      "Create organisation",
      "Sign out",
    ]);
    await page.getByRole("menuitem", { name: "Profile and account" }).click();
    await page.waitForURL("**/account");

    await expect(
      page.getByRole("heading", { level: 1, name: "Profile and account" }),
    ).toBeVisible();
    await expect(page.getByText(P19_LEAD)).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(/\/login$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();
    await expect(page.getByText("Account deleted")).toHaveCount(0);
    await expect(page.getByText("Account deletion is unavailable")).toHaveCount(
      0,
    );
  });

  test("P-19 renders the 560/358 account shell with five sections and only active memberships", async ({
    page,
    request,
  }) => {
    const secondActiveName = `E2E ${run.id} Zulu Active`;
    await run.seedOrganization({
      name: secondActiveName,
      slug: `e2e-${run.id}-zulu-active`,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: member.id, role: "admin" },
      ],
    });
    const suspendedName = `E2E ${run.id} Suspended Hidden`;
    await run.seedOrganization({
      name: suspendedName,
      slug: `e2e-${run.id}-suspended-hidden`,
      members: [{ userId: member.id, role: "agent", status: "suspended" }],
    });
    const removedName = `E2E ${run.id} Removed Hidden`;
    await run.seedOrganization({
      name: removedName,
      slug: `e2e-${run.id}-removed-hidden`,
      members: [{ userId: member.id, role: "agent", status: "removed" }],
    });

    await run.signIn(request, page.context(), member);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/account");

    await expect(
      page.getByRole("heading", { level: 1, name: "Profile and account" }),
    ).toBeVisible();
    await expect(page.getByText(P19_LEAD)).toBeVisible();
    await expect(page.locator("header")).toHaveCount(0);
    await expect(page.locator("aside")).toHaveCount(0);
    await expect(page.locator("nav")).toHaveCount(0);
    await expect(page.locator("[data-settings-section]")).toHaveCount(5);
    await expect(page.locator("[data-settings-section] h2")).toHaveText([
      "Profile",
      "Appearance",
      "Language",
      "Organisations",
      "Account",
    ]);
    await expect(page.getByText("Colour theme")).toBeVisible();
    await expect(
      page.getByText(
        "Light keeps the same layout, type and action colour. Only the background changes.",
      ),
    ).toBeVisible();

    const rows = page.locator("[data-membership-row]");
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: orgName })).toContainText("Agent");
    await expect(rows.filter({ hasText: orgName })).toContainText("Active");
    await expect(rows.filter({ hasText: secondActiveName })).toContainText(
      "Admin",
    );
    await expect(rows.filter({ hasText: secondActiveName })).toContainText(
      "Active",
    );
    await expect(page.getByText(suspendedName)).toHaveCount(0);
    await expect(page.getByText(removedName)).toHaveCount(0);
    await expect(
      page.getByText("An owner or admin changes roles in Members."),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Delete account/ }),
    ).toHaveAttribute("href", "/account/delete");

    const wide = await box(page.locator("[data-account-page]"));
    expect(Math.round(wide.width)).toBe(560);
    expect(Math.round(wide.x)).toBe(440);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    const phone = await box(page.locator("[data-account-page]"));
    expect(Math.round(phone.width)).toBe(358);
    expect(Math.round(phone.x)).toBe(16);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
  });

  test("P-19 and P-20 provision a missing profile instead of returning 404", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), loner);
    await run.pg.query("delete from public.profiles where id = $1", [loner.id]);

    await page.goto("/account");
    await expect(
      page.getByRole("heading", { level: 1, name: "Profile and account" }),
    ).toBeVisible();
    await expect(page.getByLabel("Display name")).toHaveValue("Account Loner");

    const provisioned = await run.pg.query<{
      display_name: string;
      is_deleted: boolean;
    }>("select display_name, is_deleted from public.profiles where id = $1", [
      loner.id,
    ]);
    expect(provisioned.rows[0]).toEqual({
      display_name: "Account Loner",
      is_deleted: false,
    });

    await run.pg.query("delete from public.profiles where id = $1", [loner.id]);
    await page.goto("/account/delete");
    await expect(
      page.getByRole("heading", { level: 1, name: "Delete account" }),
    ).toBeVisible();
    await expect(
      page.getByLabel(`Type ${loner.email} to confirm`),
    ).toBeVisible();
  });

  test("two concurrent first requests for a user without a profile both succeed and provision one row", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), loner);
    await run.pg.query("delete from public.profiles where id = $1", [loner.id]);

    const [first, second] = await Promise.all([
      page.request.get("/account"),
      page.request.get("/account"),
    ]);

    expect(first.status()).toBe(200);
    expect(second.status()).toBe(200);

    const provisioned = await run.pg.query<{ display_name: string }>(
      "select display_name from public.profiles where id = $1",
      [loner.id],
    );
    expect(provisioned.rows).toEqual([{ display_name: "Account Loner" }]);

    await page.goto("/account");
    await expect(
      page.getByRole("heading", { level: 1, name: "Profile and account" }),
    ).toBeVisible();
  });

  test("P-19 renders the no-memberships state and its P-07 link", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), loner);
    await page.goto("/account");

    await expect(page.getByText("No organisations yet")).toBeVisible();
    await expect(
      page.getByText(
        "You are not a member of an organisation. Join one with an invitation or create your own.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Go to organisations" }),
    ).toHaveAttribute("href", "/organisations");
    await expect(page.locator("[data-membership-row]")).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /Delete account/ }),
    ).toHaveAttribute("href", "/account/delete");
  });

  test("P-19 validates an empty display name and saves a renamed profile", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), member);
    await page.goto("/account");

    const displayName = page.getByLabel("Display name");
    await expect(displayName).toHaveValue("Account Member");
    const verifiedEmail = page.getByLabel("Verified email");
    await expect(verifiedEmail).toHaveValue(member.email);
    await expect(verifiedEmail).toHaveAttribute("readonly", "");

    await displayName.fill("");
    await page.getByRole("button", { name: "Save profile" }).click();

    const summary = page.locator("[data-error-summary]");
    await expect(summary).toBeVisible();
    await expect(summary).toBeFocused();
    await expect(summary).toContainText("Enter a display name");
    await expect(
      page.getByText("Use the name your colleagues will recognise."),
    ).toBeVisible();
    await expect(page.locator("#account-display-name-error")).toContainText(
      "Enter a display name",
    );

    await displayName.fill("Renamed Member");
    await page.getByRole("button", { name: "Save profile" }).click();

    const saved = page.locator('[data-tone="success"]', {
      hasText: "Profile saved",
    });
    await expect(saved).toBeVisible();
    await expect(saved).toHaveAttribute("role", "status");
    await expect(saved).toContainText(SAVED_COPY);

    // A newer validation error must clear the stale saved notice.
    await displayName.fill("");
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(summary).toContainText("Enter a display name");
    await expect(
      page.locator('[data-tone="success"]', { hasText: "Profile saved" }),
    ).toHaveCount(0);

    await page.reload();
    await expect(page.getByLabel("Display name")).toHaveValue("Renamed Member");
    const profile = await run.pg.query<{ display_name: string }>(
      "select display_name from public.profiles where id = $1",
      [member.id],
    );
    expect(profile.rows[0]?.display_name).toBe("Renamed Member");
  });

  test("P-19 uploads and removes an avatar, keeps the current avatar on failure, and serves the avatar route no-store", async ({
    page,
    request,
    browser,
  }) => {
    await run.signIn(request, page.context(), member);
    await page.goto("/account");

    const upload = page.getByLabel("Upload photo");
    await expect(page.getByRole("button", { name: "Remove" })).toHaveCount(0);

    await upload.setInputFiles({
      name: "broken.png",
      mimeType: "image/png",
      buffer: INVALID_PNG,
    });
    const failure = page.locator('[data-tone="error"]', {
      hasText: "Avatar could not be uploaded",
    });
    await expect(failure).toBeVisible();
    await expect(failure).toContainText(AVATAR_FAILURE_COPY);
    await expect(
      failure.getByRole("button", { name: "Try again" }),
    ).toBeVisible();
    await expect(page.locator('img[src^="/api/avatars/"]')).toHaveCount(0);

    await upload.setInputFiles({
      name: "avatar.png",
      mimeType: "image/png",
      buffer: PNG_BYTES,
    });
    const avatar = page.locator(`img[src^="/api/avatars/${member.id}?v="]`);
    await expect(avatar).toBeVisible();
    const saved = page.locator('[data-tone="success"]', {
      hasText: "Profile saved",
    });
    await expect(saved).toBeVisible();
    await expect(saved).toContainText(SAVED_COPY);
    await expect(page.getByRole("button", { name: "Remove" })).toBeVisible();

    const authed = await page.request.get(`/api/avatars/${member.id}`, {
      maxRedirects: 0,
    });
    expect(authed.status()).toBe(302);
    const cacheControl = authed.headers()["cache-control"] ?? "";
    expect(cacheControl).toMatch(/\bprivate\b/);
    expect(cacheControl).toContain("no-store");
    expect(authed.headers()["location"]).toBeTruthy();

    const baseURL = process.env.NEXT_PUBLIC_APP_URL;
    expect(baseURL).toBeTruthy();
    const anonymousContext = await browser.newContext({
      baseURL: baseURL as string,
    });
    try {
      const unauth = await anonymousContext.request.get(
        `/api/avatars/${member.id}`,
        { maxRedirects: 0 },
      );
      expect(unauth.status()).toBe(404);
      expect(unauth.headers()["cache-control"]).toContain("no-store");
      expect(await unauth.text()).toBe("");
    } finally {
      await anonymousContext.close();
    }

    await page.getByRole("button", { name: "Remove" }).click();
    await expect(page.locator('img[src^="/api/avatars/"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Remove" })).toHaveCount(0);
    await expect(saved).toBeVisible();

    const profile = await run.pg.query<{ avatar_path: string | null }>(
      "select avatar_path from public.profiles where id = $1",
      [member.id],
    );
    expect(profile.rows[0]?.avatar_path).toBeNull();
  });

  test("P-19 theme applies at once, persists across reload, ignores the OS, and only P-19 offers it", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), member);
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/account");

    await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
    expect(
      await page.evaluate(() =>
        document.documentElement.classList.contains("light"),
      ),
    ).toBe(false);

    await page.locator('[data-theme-choice="light"]').click();
    await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.classList.contains("light"),
        ),
      )
      .toBe(true);
    expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe(
      "light",
    );

    await page.reload();
    await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
    expect(
      await page.evaluate(() =>
        document.documentElement.classList.contains("light"),
      ),
    ).toBe(true);

    await page.locator('input[name="theme"][value="light"]').focus();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.classList.contains("light"),
        ),
      )
      .toBe(false);
    await page.locator('input[name="theme"][value="dark"]').focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();

    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload();
    await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();

    await page.goto(`/o/${orgSlug}/tickets`);
    await expect(page.getByText("Colour theme")).toHaveCount(0);
    await expect(page.getByRole("radiogroup")).toHaveCount(0);
    expect(
      await page.evaluate(() =>
        document.documentElement.classList.contains("light"),
      ),
    ).toBe(true);
  });

  test("P-19 and P-20 name every actively owned organisation and offer no deletion control", async ({
    page,
    request,
  }) => {
    const secondOwnedName = `E2E ${run.id} Zulu Owned`;
    await run.seedOrganization({
      name: secondOwnedName,
      slug: `e2e-${run.id}-zulu-owned`,
      members: [{ userId: owner.id, role: "owner" }],
    });
    const sentence = `You are the owner of ${orgName} and ${secondOwnedName}. Ownership cannot be transferred in this version, so this account cannot be deleted.`;

    await run.signIn(request, page.context(), owner);
    await page.goto("/account");

    await expect(
      page.getByText("Account deletion is unavailable"),
    ).toBeVisible();
    await expect(page.getByText(sentence)).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Delete account/ }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

    await page.goto("/account/delete");
    await expect(
      page.getByRole("heading", { level: 1, name: "Delete account" }),
    ).toBeVisible();
    await expect(page.getByText(P20_WARNING_1)).toBeVisible();
    await expect(page.getByText(P20_WARNING_2)).toBeVisible();
    await expect(
      page.getByText("Account deletion is unavailable"),
    ).toBeVisible();
    await expect(page.getByText(sentence)).toBeVisible();
    await expect(page.locator('input[name="confirmation"]')).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Delete account" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Deleting account" }),
    ).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Cancel" })).toHaveCount(0);
    const backToAccount = page.getByRole("link", { name: "Back to account" });
    await expect(backToAccount).toBeVisible();
    await expect(backToAccount).toHaveAttribute("href", "/account");
    await backToAccount.click();
    await page.waitForURL("**/account");
    await expect(
      page.getByRole("heading", { level: 1, name: "Profile and account" }),
    ).toBeVisible();
  });

  test("P-20 keeps retry copy on failure and deletes on retry to the P-01 notice", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), loner);
    await page.goto("/account/delete");

    const input = page.getByLabel(`Type ${loner.email} to confirm`);
    await expect(input).toBeVisible();
    await input.fill(loner.email);
    const deleteButton = page.getByRole("button", { name: "Delete account" });
    await expect(deleteButton).toBeEnabled();

    // The P-7 operation fails while the profile row is missing; restoring it
    // lets the same form complete idempotently on retry.
    await run.pg.query("delete from public.profiles where id = $1", [loner.id]);
    await deleteButton.click();

    const failure = page.getByRole("alert").filter({
      hasText: "Account could not be deleted",
    });
    await expect(failure).toBeVisible();
    await expect(failure).toContainText(P20_FAILURE_COPY);
    await expect(
      failure.getByRole("button", { name: "Try again" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/account\/delete$/);
    await expect(input).toHaveValue(loner.email);

    await run.pg.query(
      "insert into public.profiles (id, display_name) values ($1, $2)",
      [loner.id, "Account Loner"],
    );
    await failure.getByRole("button", { name: "Try again" }).click();

    await page.waitForURL(/\/login\?reason=account-deleted$/);
    await expect(page.getByText("Account deleted")).toBeVisible();
    await expect(page.getByText(DELETED_LOGIN_BODY)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue with Google" }),
    ).toBeVisible();
  });

  test("P-20 finishes a deletion whose profile is already deleted but whose sign-in survived", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), loner);
    await run.pg.query(
      "update public.profiles set is_deleted = true, display_name = 'Deleted User' where id = $1",
      [loner.id],
    );

    await page.goto("/account");
    await page.waitForURL("**/account/delete");

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Finish deleting your account",
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Your sign-in still exists, so this account is not fully deleted yet.",
      ),
    ).toBeVisible();

    // Visiting the recovery route must not revive the deleted profile.
    const recovered = await run.pg.query<{
      display_name: string;
      is_deleted: boolean;
    }>("select display_name, is_deleted from public.profiles where id = $1", [
      loner.id,
    ]);
    expect(recovered.rows[0]).toEqual({
      display_name: "Deleted User",
      is_deleted: true,
    });

    const input = page.getByLabel(`Type ${loner.email} to confirm`);
    await input.fill(loner.email);
    await page.getByRole("button", { name: "Finish deleting" }).click();

    await page.waitForURL(/\/login\?reason=account-deleted$/);
    await expect(page.getByText("Account deleted")).toBeVisible();
    const authUser = await run.pg.query<{ id: string }>(
      "select id from auth.users where id = $1",
      [loner.id],
    );
    expect(authUser.rowCount).toBe(0);
  });

  test("P-20 deletes a non-owner account, lands on P-01, and the stale session gets P-21 with no data", async ({
    page,
    request,
  }) => {
    const ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: customer.id,
      subject: "Account deletion ticket",
      status: "open",
      assigneeUserId: member.id,
    });
    const invitation = await run.seedInvitation({
      organizationId,
      email: "invitee@example.test",
      role: "customer",
      invitedBy: member.id,
    });

    await run.signIn(request, page.context(), member);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/account");
    const staleCookies = await page.context().cookies();

    await page.getByRole("link", { name: /Delete account/ }).click();
    await page.waitForURL("**/account/delete");

    await expect(
      page.getByRole("heading", { level: 1, name: "Delete account" }),
    ).toBeVisible();
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
    await expect(page.getByText(P20_WARNING_1)).toBeVisible();
    await expect(page.getByText(P20_WARNING_2)).toBeVisible();

    const label = `Type ${member.email} to confirm`;
    const input = page.getByLabel(label);
    await expect(input).toBeVisible();
    await expect(page.getByText(P20_HELPER)).toBeVisible();
    const deleteButton = page.getByRole("button", { name: "Delete account" });
    await expect(deleteButton).toBeDisabled();

    await input.fill(member.email.slice(0, -1));
    await expect(deleteButton).toBeDisabled();
    await input.fill("wrong@example.test");
    await expect(deleteButton).toBeDisabled();

    await page.getByRole("link", { name: "Cancel" }).click();
    await page.waitForURL("**/account");
    await expect(
      page.getByRole("heading", { level: 1, name: "Profile and account" }),
    ).toBeVisible();

    await page.goto("/account/delete");
    await page.getByLabel(label).fill(member.email);
    const confirmDelete = page.getByRole("button", {
      name: "Delete account",
    });
    await expect(confirmDelete).toBeEnabled();
    await confirmDelete.click();

    await page.waitForURL(/\/login\?reason=account-deleted$/);
    await expect(page.getByText("Account deleted")).toBeVisible();
    await expect(page.getByText(DELETED_LOGIN_BODY)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue with Google" }),
    ).toBeVisible();

    const profile = await run.pg.query<{
      display_name: string;
      is_deleted: boolean;
      avatar_path: string | null;
    }>(
      "select display_name, is_deleted, avatar_path from public.profiles where id = $1",
      [member.id],
    );
    expect(profile.rows[0]).toEqual({
      display_name: "Deleted User",
      is_deleted: true,
      avatar_path: null,
    });
    const membership = await run.pg.query<{ status: string }>(
      "select status from public.memberships where organization_id = $1 and user_id = $2",
      [organizationId, member.id],
    );
    expect(membership.rows[0]?.status).toBe("deleted_user");
    const ticket = await run.pg.query<{ assignee_user_id: string | null }>(
      "select assignee_user_id from public.tickets where id = $1",
      [ticketId],
    );
    expect(ticket.rows[0]?.assignee_user_id).toBeNull();
    const revoked = await run.pg.query<{ revoked_at: string | null }>(
      "select revoked_at from public.invitations where id = $1",
      [invitation.id],
    );
    expect(revoked.rows[0]?.revoked_at).not.toBeNull();
    const authUser = await run.pg.query<{ id: string }>(
      "select id from auth.users where id = $1",
      [member.id],
    );
    expect(authUser.rowCount).toBe(0);

    await page.context().addCookies(staleCookies);
    const response = await page.goto(`/o/${orgSlug}/tickets`);
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { level: 1, name: P21_HEADING }),
    ).toBeVisible();
    await expect(page.getByText(P21_EXPLANATION)).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Go to organisations" }),
    ).toHaveAttribute("href", "/organisations");
    await expect(page.locator("header")).toHaveCount(0);
    await expect(page.locator("aside")).toHaveCount(0);
    await expect(page.locator("nav")).toHaveCount(0);
    await expect(page.getByText(orgName)).toHaveCount(0);
    await expect(page.getByText("Account deletion ticket")).toHaveCount(0);
    await expect(page).toHaveTitle("No access · Tcktr");
  });
});
