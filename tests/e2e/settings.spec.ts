import { type APIRequestContext, type Page } from "@playwright/test";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box } from "@/tests/support/geometry";
import { waitForPageHydration } from "@/tests/support/hydration";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

test.describe("P-15 organisation settings", () => {
  let run: Run;
  let owner: E2eUser;
  let admin: E2eUser;
  let agent: E2eUser;
  let orgSlug: string;
  let orgName: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("settings-owner", "Settings Owner");
    admin = await run.createUser("settings-admin", "Settings Admin");
    agent = await run.createUser("settings-agent", "Settings Agent");

    orgSlug = `e2e-${run.id}-settings`;
    orgName = `E2E ${run.id} Settings`;
    organizationId = await run.seedOrganization({
      name: orgName,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: admin.id, role: "admin" },
        { userId: agent.id, role: "agent" },
      ],
    });
  });

  async function openSettingsFromRail(
    page: Page,
    request: APIRequestContext,
    user: E2eUser = owner,
  ) {
    await run.signIn(request, page.context(), user);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/o/${orgSlug}/tickets`);
    await waitForPageHydration(page);
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await page.waitForURL((url) => url.pathname === `/o/${orgSlug}/settings`);
    await waitForPageHydration(page);
  }

  test("an owner renames, changes the address, and old URLs still resolve", async ({
    page,
    request,
  }) => {
    await openSettingsFromRail(page, request);

    await expect(
      page.getByRole("heading", { level: 1, name: "Organisation settings" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Settings", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      page.getByRole("link", { name: "Queue", exact: true }),
    ).not.toHaveAttribute("aria-current", "page");

    const save = page.getByRole("button", { name: "Save changes" });
    const discard = page.getByRole("button", { name: "Discard" });
    await expect(save).toBeDisabled();
    await expect(discard).toBeDisabled();

    // A name-only save stays on the same address and announces itself.
    const renamed = `${orgName} Renamed`;
    await page.getByLabel("Organisation name").fill(renamed);
    await expect(save).toBeEnabled();
    await save.click();
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${orgSlug}/settings` &&
        url.searchParams.get("saved") === "1",
    );
    const savedNotice = page.locator('[data-tone="success"]');
    await expect(savedNotice).toHaveAttribute("role", "status");
    await expect(savedNotice).toContainText("Settings saved");
    await expect(page.getByLabel("Organisation address")).toHaveValue(orgSlug);
    await expect(
      page.locator("header").getByText(renamed).first(),
    ).toBeVisible();

    // A slug change names the redirect consequence before submitting.
    const newSlug = `${orgSlug}-renamed`;
    await page.getByLabel("Organisation address").fill(newSlug);
    await save.click();
    const dialog = page.getByRole("alertdialog", {
      name: "Change the organisation address?",
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(
      `The address changes from app.tcktr.com/${orgSlug} to app.tcktr.com/${newSlug}.`,
    );
    await expect(dialog).toContainText(
      "Links to the old address keep working. Nothing is deleted.",
    );
    await dialog.getByRole("button", { name: "Change address" }).click();

    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${newSlug}/settings` &&
        url.searchParams.get("saved") === "1",
    );
    await expect(page.getByText("Settings saved")).toBeVisible();
    await expect(
      page.locator("header").getByText(renamed).first(),
    ).toBeVisible();

    // Both historical addresses resolve to the new canonical route.
    await page.goto(`/o/${orgSlug}/settings`);
    await page.waitForURL((url) => url.pathname === `/o/${newSlug}/settings`);
    await page.goto(`/o/${orgSlug}/tickets`);
    await page.waitForURL((url) => url.pathname === `/o/${newSlug}/tickets`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Queue" }),
    ).toBeVisible();
  });

  test("an old slug keeps the settings query through the canonical redirect", async ({
    page,
    request,
  }) => {
    const alias = `e2e-${run.id}-settings-old`;
    await run.pg.query(
      "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
      [alias, organizationId],
    );
    run.track("organization_slugs", alias);

    try {
      await run.signIn(request, page.context(), owner);
      await page.goto(`/o/${alias}/settings?saved=1&foo=bar`);

      await page.waitForURL(
        (url) =>
          url.pathname === `/o/${orgSlug}/settings` &&
          url.searchParams.get("saved") === "1" &&
          url.searchParams.get("foo") === "bar",
      );
      expect(new URL(page.url()).search).toBe("?saved=1&foo=bar");
      await expect(page.getByText("Settings saved")).toBeVisible();
    } finally {
      await run.pg.query(
        "delete from public.organization_slugs where slug = $1",
        [alias],
      );
    }
  });

  test("a stale admin save is a visible conflict and does not revert another admin's rename", async ({
    browser,
    request,
  }) => {
    const baseURL = process.env.NEXT_PUBLIC_APP_URL;
    expect(baseURL).toBeTruthy();
    const ownerContext = await browser.newContext({ baseURL });
    const adminContext = await browser.newContext({ baseURL });
    const ownerPage = await ownerContext.newPage();
    const adminPage = await adminContext.newPage();
    const newSlug = `${orgSlug}-renamed`;

    try {
      await run.signIn(request, ownerContext, owner);
      await run.signIn(request, adminContext, admin);
      await ownerPage.goto(`/o/${orgSlug}/settings`);
      await adminPage.goto(`/o/${orgSlug}/settings`);

      await ownerPage.getByLabel("Organisation address").fill(newSlug);
      await ownerPage.getByRole("button", { name: "Save changes" }).click();
      await ownerPage
        .getByRole("alertdialog", {
          name: "Change the organisation address?",
        })
        .getByRole("button", { name: "Change address" })
        .click();
      await ownerPage.waitForURL(
        (url) =>
          url.pathname === `/o/${newSlug}/settings` &&
          url.searchParams.get("saved") === "1",
      );

      await adminPage.getByLabel("Organisation name").fill("Stale Admin Name");
      await adminPage.getByRole("button", { name: "Save changes" }).click();

      await expect(
        adminPage.getByText(
          "This organisation changed while you were working. Reload to see the latest details.",
        ),
      ).toBeVisible();
      await expect(
        adminPage.getByRole("link", { name: "Reload latest" }),
      ).toBeVisible();
      await expect(adminPage.locator("#org-settings-slug-error")).toHaveCount(
        0,
      );
      expect(new URL(adminPage.url()).pathname).toBe(`/o/${orgSlug}/settings`);

      const unchanged = await run.pg.query<{ name: string; slug: string }>(
        "select name, slug from public.organizations where id = $1",
        [organizationId],
      );
      expect(unchanged.rows).toEqual([{ name: orgName, slug: newSlug }]);

      await adminPage.getByRole("link", { name: "Reload latest" }).click();
      await adminPage.waitForURL(
        (url) => url.pathname === `/o/${newSlug}/settings`,
      );
      await expect(adminPage.getByLabel("Organisation address")).toHaveValue(
        newSlug,
      );
      await expect(adminPage.getByLabel("Organisation name")).toHaveValue(
        orgName,
      );
      await expectNoBlockingAxe(adminPage);
    } finally {
      await ownerContext.close();
      await adminContext.close();
    }
  });

  test("validation focuses a summary that links to each invalid field", async ({
    page,
    request,
  }) => {
    await openSettingsFromRail(page, request);

    const name = page.getByLabel("Organisation name");
    const slug = page.getByLabel("Organisation address");
    await name.fill("");
    await slug.fill("Northwind HQ");
    await page.getByRole("button", { name: "Save changes" }).click();

    const summary = page.locator("[data-error-summary]");
    await expect(summary).toBeVisible();
    await expect(summary).toBeFocused();
    await expect(summary).toContainText("Check 2 fields before you save.");
    await expect(
      summary.getByRole("link", { name: "Organisation name" }),
    ).toHaveAttribute("href", "#org-settings-name");
    await expect(
      summary.getByRole("link", { name: "Organisation address" }),
    ).toHaveAttribute("href", "#org-settings-slug");

    await expect(name).toHaveValue("");
    await expect(slug).toHaveValue("Northwind HQ");
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(slug).toHaveAttribute("aria-invalid", "true");
    await expect(name).toHaveAttribute(
      "aria-describedby",
      "org-settings-name-error",
    );
    await expect(page.locator("#org-settings-name-error")).toContainText(
      "Enter an organisation name.",
    );
    await expect(page.locator("#org-settings-slug-error")).toContainText(
      "Use lowercase letters, numbers and hyphens only.",
    );
    await expectNoBlockingAxe(page);
  });

  test("an address conflict is a field alert leaving the organisation unchanged", async ({
    page,
    request,
  }) => {
    const otherOwner = await run.createUser(
      "settings-other-owner",
      "Settings Other Owner",
    );
    const takenSlug = `e2e-${run.id}-taken`;
    await run.seedOrganization({
      name: `E2E ${run.id} Taken`,
      slug: takenSlug,
      members: [{ userId: otherOwner.id, role: "owner" }],
    });

    await openSettingsFromRail(page, request);
    await page.getByLabel("Organisation address").fill(takenSlug);
    await page.getByRole("button", { name: "Save changes" }).click();
    const dialog = page.getByRole("alertdialog", {
      name: "Change the organisation address?",
    });
    await dialog.getByRole("button", { name: "Change address" }).click();
    await expect(dialog).toBeHidden();

    const slug = page.getByRole("textbox", { name: "Organisation address" });
    await expect(slug).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#org-settings-slug-error")).toContainText(
      `That address is already in use. Try ${takenSlug}-hq.`,
    );
    expect(new URL(page.url()).pathname).toBe(`/o/${orgSlug}/settings`);

    const unchanged = await run.pg.query<{ name: string; slug: string }>(
      "select name, slug from public.organizations where id = $1",
      [organizationId],
    );
    expect(unchanged.rows).toEqual([{ name: orgName, slug: orgSlug }]);
    await expectNoBlockingAxe(page);
  });

  test("session expiry preserves edits and links back to the saved address", async ({
    page,
    request,
  }) => {
    await openSettingsFromRail(page, request);

    const name = page.getByLabel("Organisation name");
    await name.fill("Settings kept for sign in");
    await page.context().clearCookies();
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page.getByText("Your session expired.")).toBeVisible();
    await expect(name).toHaveValue("Settings kept for sign in");
    await expect(name).toHaveAttribute("readonly", "");
    await expect(
      page.getByRole("button", { name: "Save changes" }),
    ).toBeDisabled();

    const signIn = page.getByRole("link", { name: "Sign in again" });
    const next = encodeURIComponent(`/o/${orgSlug}/settings`);
    await expect(signIn).toHaveAttribute(
      "href",
      `/login?reason=session-expired&next=${next}`,
    );

    const unchanged = await run.pg.query<{ name: string }>(
      "select name from public.organizations where id = $1",
      [organizationId],
    );
    expect(unchanged.rows).toEqual([{ name: orgName }]);

    await run.signIn(request, page.context(), owner);
    await page.goto(`/o/${orgSlug}/settings`);
    await expect(page.getByLabel("Organisation name")).toHaveValue(
      "Settings kept for sign in",
    );
  });

  test("an agent gets P-23 in the staff shell, no form and no Settings entry", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.setViewportSize({ width: 1440, height: 900 });
    const response = await page.goto(`/o/${orgSlug}/settings`);

    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { level: 1, name: "Organisation settings" }),
    ).toHaveCount(1);
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Only owners and admins can change settings",
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        `You are an agent in ${orgName}. Organisation settings belong to owners and admins. You can still work the queue.`,
      ),
    ).toBeVisible();
    await expect(
      page.getByText("Ask an owner or admin if something needs changing."),
    ).toBeVisible();
    await expect(page.locator("form")).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Settings", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Settings", exact: true }),
    ).toHaveCount(0);

    const back = page.getByRole("link", { name: "Back to queue" });
    await expect(back).toHaveAttribute("href", `/o/${orgSlug}/tickets`);
    await back.click();
    await page.waitForURL((url) => url.pathname === `/o/${orgSlug}/tickets`);
    await expectNoBlockingAxe(page);
  });

  test("the rail and the phone sheet share the live link and current state", async ({
    page,
    request,
  }) => {
    await openSettingsFromRail(page, request);

    const railLink = page
      .getByRole("navigation", { name: "Staff navigation" })
      .getByRole("link", { name: "Settings", exact: true });
    await expect(railLink).toHaveAttribute("href", `/o/${orgSlug}/settings`);
    await expect(railLink).toHaveAttribute("aria-current", "page");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await waitForPageHydration(page);
    await page.getByRole("button", { name: "Open navigation" }).click();
    const sheet = page.getByRole("dialog", { name: "Navigation" });
    const sheetLink = sheet.getByRole("link", {
      name: "Settings",
      exact: true,
    });
    await expect(sheetLink).toHaveAttribute("href", `/o/${orgSlug}/settings`);
    await expect(sheetLink).toHaveAttribute("aria-current", "page");
    await expect(
      sheet.getByRole("link", { name: "Queue", exact: true }),
    ).not.toHaveAttribute("aria-current", "page");
    await expect(
      sheet.getByRole("button", { name: "Settings", exact: true }),
    ).toHaveCount(0);
  });

  test("an admin also sees the live Settings link", async ({
    page,
    request,
  }) => {
    await openSettingsFromRail(page, request, admin);

    await expect(
      page.getByRole("link", { name: "Settings", exact: true }),
    ).toHaveAttribute("href", `/o/${orgSlug}/settings`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Organisation settings" }),
    ).toBeVisible();
  });

  test("two 720 sections reflow to 390 with the action foot retained", async ({
    page,
    request,
  }) => {
    await openSettingsFromRail(page, request);

    const sections = page.locator("[data-settings-section]");
    await expect(sections).toHaveCount(2);
    expect(Math.round((await box(sections.nth(0))).width)).toBe(720);
    expect(Math.round((await box(sections.nth(1))).width)).toBe(720);
    await expectNoBlockingAxe(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await waitForPageHydration(page);

    expect(Math.round((await box(sections.nth(0))).width)).toBe(358);
    const save = page.getByRole("button", { name: "Save changes" });
    const discard = page.getByRole("button", { name: "Discard" });
    const saveBox = await box(save);
    const discardBox = await box(discard);
    expect(saveBox.y).toBeLessThan(discardBox.y);
    await expect(page.locator("[data-settings-footer]")).toHaveCSS(
      "position",
      "sticky",
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await expectNoBlockingAxe(page);
  });

  test("the address dialog traps focus, closes on Escape and returns focus", async ({
    page,
    request,
  }) => {
    await openSettingsFromRail(page, request);

    await page.getByLabel("Organisation address").fill(`${orgSlug}-keyboard`);
    const save = page.getByRole("button", { name: "Save changes" });
    await save.focus();
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("alertdialog", {
      name: "Change the organisation address?",
    });
    await expect(dialog).toBeVisible();
    await expectNoBlockingAxe(page);

    // Focus starts on Cancel and Tab cycles between the two dialog actions
    // instead of escaping to the page behind the scrim.
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      dialog.getByRole("button", { name: "Change address" }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(save).toBeFocused();
  });
});
