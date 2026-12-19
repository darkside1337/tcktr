import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box } from "@/tests/support/geometry";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

test.describe("P-07 organisation selection and creation", () => {
  let run: Run;
  let noOrg: E2eUser;
  let oneOrg: E2eUser;
  let oneOrgCustomer: E2eUser;
  let manyOrgs: E2eUser;
  let suspended: E2eUser;
  let conflict: E2eUser;
  let oneOrgSlug: string;
  let manyOrgNames: string[];
  let manyOrgSlugs: string[];
  let suspendedHiddenName: string;
  let conflictSlug: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    const runId = run.id;

    noOrg = await run.createUser("no-org", "No Org");
    oneOrg = await run.createUser("one-org", "One Org");
    oneOrgCustomer = await run.createUser(
      "one-org-customer",
      "One Org Customer",
    );
    manyOrgs = await run.createUser("many-orgs", "Many Orgs");
    suspended = await run.createUser("suspended", "Suspended");
    conflict = await run.createUser("conflict", "Conflict");

    oneOrgSlug = `e2e-${runId}-one`;
    await run.seedOrganization({
      name: `E2E ${runId} One`,
      slug: oneOrgSlug,
      members: [
        { userId: oneOrg.id, role: "owner" },
        { userId: oneOrgCustomer.id, role: "customer" },
      ],
    });

    const manyA = `E2E ${runId} Many A`;
    const manyB = `E2E ${runId} Many B`;
    manyOrgNames = [manyA, manyB];
    manyOrgSlugs = [`e2e-${runId}-many-a`, `e2e-${runId}-many-b`];
    await run.seedOrganization({
      name: manyA,
      slug: manyOrgSlugs[0],
      members: [{ userId: manyOrgs.id, role: "owner" }],
    });
    await run.seedOrganization({
      name: manyB,
      slug: manyOrgSlugs[1],
      members: [{ userId: manyOrgs.id, role: "customer" }],
    });

    suspendedHiddenName = `E2E ${runId} Suspended Hidden`;
    await run.seedOrganization({
      name: suspendedHiddenName,
      slug: `e2e-${runId}-suspended-hidden`,
      members: [{ userId: suspended.id, role: "agent", status: "suspended" }],
    });

    conflictSlug = `e2e-${runId}-conflict`;
    await run.seedOrganization({
      name: `E2E ${runId} Taken`,
      slug: conflictSlug,
      members: [],
    });
  });

  test("a user with no organisation creates one from the dialog", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), noOrg);
    await page.goto("/organisations");

    await expect(
      page.getByRole("heading", { level: 1, name: "Choose an organisation" }),
    ).toBeVisible();
    await expect(
      page.getByText("You are not a member of an organisation yet."),
    ).toBeVisible();

    await page.getByRole("button", { name: "Create organisation" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    const name = dialog.getByLabel("Organisation name");
    const slug = dialog.getByLabel("Web address");

    await name.fill(`E2E ${run.id} Created`);
    await expect(slug).toHaveValue(`e2e-${run.id}-created`);

    await slug.fill(`e2e-${run.id}-created-edited`);
    await name.fill(`E2E ${run.id} Renamed`);
    await expect(slug).toHaveValue(`e2e-${run.id}-created-edited`);

    await dialog.getByRole("button", { name: "Create organisation" }).click();

    await page.waitForURL(`**/o/e2e-${run.id}-created-edited/tickets`);
    await run.trackOrganizationBySlug(`e2e-${run.id}-created-edited`);
  });

  test("one organisation redirects straight through to the role landing", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), oneOrg);
    await page.goto("/organisations");

    // Staff land on the dashboard (P-16), not the queue.
    await page.waitForURL(`**/o/${oneOrgSlug}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Choose an organisation" }),
    ).toHaveCount(0);

    // A customer with one organisation still lands on P-09.
    await run.signIn(request, page.context(), oneOrgCustomer);
    await page.goto("/organisations");
    await page.waitForURL(`**/o/${oneOrgSlug}/tickets`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Your requests" }),
    ).toBeVisible();
  });

  test("a one-organisation user can create a second organisation from the account menu", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), oneOrg);
    await page.goto(`/o/${oneOrgSlug}/tickets`);

    await page.getByRole("button", { name: /Account menu for/ }).click();
    const createEntry = page.getByRole("menuitem", {
      name: "Create organisation",
    });
    await expect(createEntry).toBeVisible();
    await createEntry.click();

    await page.waitForURL("**/organisations?create=1");
    const dialog = page.getByRole("dialog", { name: "Create organisation" });
    await expect(dialog).toBeVisible();

    await dialog.getByLabel("Organisation name").fill(`E2E ${run.id} Second`);
    await expect(dialog.getByLabel("Web address")).toHaveValue(
      `e2e-${run.id}-second`,
    );
    await dialog.getByRole("button", { name: "Create organisation" }).click();

    await page.waitForURL(`**/o/e2e-${run.id}-second/tickets`);
    await run.trackOrganizationBySlug(`e2e-${run.id}-second`);
  });

  test("many organisations are listed with their roles", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), manyOrgs);
    await page.goto("/organisations");

    await expect(
      page.getByRole("heading", { level: 1, name: "Choose an organisation" }),
    ).toBeVisible();
    // Staff memberships open P-16 and customer memberships open P-09.
    await expect(
      page.getByRole("link", { name: new RegExp(manyOrgNames[0]) }),
    ).toHaveAttribute("href", `/o/${manyOrgSlugs[0]}`);
    await expect(
      page.getByRole("link", { name: new RegExp(manyOrgNames[1]) }),
    ).toHaveAttribute("href", `/o/${manyOrgSlugs[1]}/tickets`);
    await expect(page.getByText("Owner", { exact: true })).toBeVisible();
    await expect(page.getByText("Customer", { exact: true })).toBeVisible();
    await expect(page.getByText("Many Orgs")).toBeVisible();
    await expect(page.getByText(manyOrgs.email)).toBeVisible();
  });

  test("a suspended membership is absent, not disabled", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), suspended);
    await page.goto("/organisations");

    // A suspended membership is not an organisation the person can open, so
    // it is absent from the list and never counts as the one-org redirect.
    await expect(
      page.getByRole("heading", { level: 1, name: "Choose an organisation" }),
    ).toBeVisible();
    await expect(
      page.getByText("You are not a member of an organisation yet."),
    ).toBeVisible();
    await expect(page.getByText(suspendedHiddenName)).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Suspended/ })).toHaveCount(0);
  });

  test("a slug conflict is a field alert and the values survive", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), conflict);
    await page.goto("/organisations");

    await page.getByRole("button", { name: "Create organisation" }).click();
    const dialog = page.getByRole("dialog");
    const name = dialog.getByLabel("Organisation name");
    const slug = dialog.getByLabel("Web address");

    await name.fill(`E2E ${run.id} Conflict`);
    await expect(slug).toHaveValue(conflictSlug);

    await dialog.getByRole("button", { name: "Create organisation" }).click();

    const summary = dialog.locator("[data-error-summary]");
    await expect(summary).toHaveCount(0);
    await expect(dialog.getByRole("alert")).toHaveCount(1);

    await expect(slug).toHaveAttribute("aria-invalid", "true");
    const describedBy = await slug.getAttribute("aria-describedby");
    expect(describedBy).toContain("org-slug-error");

    const slugError = dialog.locator("#org-slug-error");
    await expect(slugError).toHaveAttribute("role", "alert");
    await expect(slugError).toContainText("already in use");

    await expect(name).toHaveValue(`E2E ${run.id} Conflict`);
    await expect(slug).toHaveValue(conflictSlug);

    await expectNoBlockingAxe(page);
  });

  test("sign out clears the session and returns to sign in", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), manyOrgs);
    await page.goto("/organisations");

    await page.getByRole("button", { name: "Sign out" }).click();

    await page.waitForURL("**/login");
    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();
  });

  test("the card and dialog keep the documented geometry at 1440 and 390", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), manyOrgs);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/organisations");

    const card = page.locator("#auth-card");
    const wideCard = await box(card);
    expect(wideCard).not.toBeNull();
    expect(Math.round(wideCard.x)).toBe(520);
    expect(Math.round(wideCard.width)).toBe(400);

    const row = page.getByRole("link", {
      name: new RegExp(manyOrgNames[0]),
    });
    const rowBox = await box(row);
    expect(rowBox).not.toBeNull();
    expect(Math.round(rowBox.height)).toBe(56);

    await page.getByRole("button", { name: "Create organisation" }).click();
    const dialog = page.getByRole("dialog");
    const wideDialog = await box(dialog);
    expect(wideDialog).not.toBeNull();
    expect(Math.round(wideDialog.width)).toBe(520);
    expect(Math.round(wideDialog.x)).toBe(460);
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/organisations");

    const phoneCard = await box(card);
    expect(phoneCard).not.toBeNull();
    expect(Math.round(phoneCard.x)).toBe(16);
    expect(Math.round(phoneCard.width)).toBe(358);

    await page.getByRole("button", { name: "Create organisation" }).click();
    const phoneDialog = await box(dialog);
    expect(phoneDialog).not.toBeNull();
    expect(Math.round(phoneDialog.width)).toBe(358);
    expect(Math.round(phoneDialog.x)).toBe(16);
  });

  test("the dialog is keyboard-operable and the page has no blocking axe violations", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), manyOrgs);
    await page.goto("/organisations");

    await expectNoBlockingAxe(page);

    const trigger = page.getByRole("button", { name: "Create organisation" });
    await trigger.focus();
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Close" })).toHaveCount(0);

    const focusIsInsideDialog = await page.evaluate(() => {
      const active = document.activeElement;
      return active !== null && active.closest('[role="dialog"]') !== null;
    });
    expect(focusIsInsideDialog).toBe(true);

    await expectNoBlockingAxe(page);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("the create dialog fits a short viewport and scrolls to its field and submit", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), manyOrgs);
    await page.setViewportSize({ width: 360, height: 420 });
    await page.goto("/organisations");

    await page.getByRole("button", { name: "Create organisation" }).click();
    const dialog = page.getByRole("dialog", { name: "Create organisation" });
    await expect(dialog).toBeVisible();

    const dialogBox = await box(dialog);
    expect(Math.round(dialogBox.y)).toBeGreaterThanOrEqual(0);
    expect(Math.round(dialogBox.y + dialogBox.height)).toBeLessThanOrEqual(420);

    // The dialog itself is the scroll container. Without it the footer sits
    // outside the viewport and cannot be reached while the page scroll is locked.
    expect(
      await dialog.evaluate(
        (element) =>
          element.scrollHeight > element.clientHeight &&
          ["auto", "scroll"].includes(getComputedStyle(element).overflowY),
      ),
    ).toBe(true);

    const name = dialog.getByLabel("Organisation name");
    await name.scrollIntoViewIfNeeded();
    await name.fill(`E2E ${run.id} Short`);
    const submit = dialog.getByRole("button", { name: "Create organisation" });
    await submit.scrollIntoViewIfNeeded();
    await submit.click();

    await page.waitForURL(`**/o/e2e-${run.id}-short/tickets`);
    await run.trackOrganizationBySlug(`e2e-${run.id}-short`);
  });

  test("the create dialog scrolls at 200% text and keeps its field and submit reachable", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), manyOrgs);
    await page.setViewportSize({ width: 360, height: 420 });
    await page.goto("/organisations");

    // 200% text size doubles the root font, so every rem-based size grows.
    await page.addStyleTag({
      content: "html { font-size: 32px !important; }",
    });

    await page.getByRole("button", { name: "Create organisation" }).click();
    const dialog = page.getByRole("dialog", { name: "Create organisation" });
    await expect(dialog).toBeVisible();

    const dialogBox = await box(dialog);
    expect(Math.round(dialogBox.y)).toBeGreaterThanOrEqual(0);
    expect(Math.round(dialogBox.y + dialogBox.height)).toBeLessThanOrEqual(420);

    expect(
      await dialog.evaluate(
        (element) =>
          element.scrollHeight > element.clientHeight &&
          ["auto", "scroll"].includes(getComputedStyle(element).overflowY),
      ),
    ).toBe(true);

    const name = dialog.getByLabel("Organisation name");
    await name.scrollIntoViewIfNeeded();
    await name.fill(`E2E ${run.id} Big Text`);
    const submit = dialog.getByRole("button", { name: "Create organisation" });
    await submit.scrollIntoViewIfNeeded();
    await submit.click();

    await page.waitForURL(`**/o/e2e-${run.id}-big-text/tickets`);
    await run.trackOrganizationBySlug(`e2e-${run.id}-big-text`);
  });
});
