import { type Page, type Response } from "@playwright/test";
import { waitForPageHydration } from "@/tests/support/hydration";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";

const CACHE_CONTROL = "private, no-cache, no-store, must-revalidate, max-age=0";

function expectNoStore(response: Response | null) {
  if (!response) {
    throw new Error("Expected the navigation to return a response");
  }

  const headers = response.headers();
  const cacheControl = headers["cache-control"];

  // `next dev` pins rendered documents and RSC data to `Cache-Control:
  // no-store` after the proxy runs (Next's base server, the `this.dev` branch
  // in `pipe`). Production keeps the proxy's exact directive because the
  // renderer only sets Cache-Control when it is absent. Assert the exact proxy
  // policy where the runtime preserves it; in dev assert the dev outcome plus
  // the proxy-owned Expires/Pragma pair, which disappear if the proxy stops
  // applying its policy.
  if (cacheControl === "no-store") {
    expect(headers["expires"]).toBe("0");
    expect(headers["pragma"]).toBe("no-cache");
  } else {
    expect(cacheControl).toBe(CACHE_CONTROL);
  }
  expect(cacheControl).not.toContain("public");
}

// The active organisation's rows are present once; the other tenant's subject
// is absent from the DOM, not merely hidden.
async function expectOnlyTenant(
  page: Page,
  subject: string,
  otherSubject: string,
) {
  await expect(
    page.getByRole("link", { name: new RegExp(subject) }),
  ).toHaveCount(1);
  await expect(page.getByText(otherSubject)).toHaveCount(0);
}

test.describe("S-01 two-organisation switching and no-store", () => {
  let run: Run;
  let switcher: E2eUser;
  let customer: E2eUser;
  let nameA: string;
  let nameB: string;
  let slugA: string;
  let slugB: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    switcher = await run.createUser("tenancy-switcher", "Tenancy Switcher");
    customer = await run.createUser("tenancy-customer", "Tenancy Customer");

    nameA = `E2E ${run.id} Tenancy A`;
    nameB = `E2E ${run.id} Tenancy B`;
    slugA = `e2e-${run.id}-tenancy-a`;
    slugB = `e2e-${run.id}-tenancy-b`;

    // Different roles make the header badge meaningful: switching organisation
    // must switch identity, not just the slug.
    const organizationA = await run.seedOrganization({
      name: nameA,
      slug: slugA,
      members: [
        { userId: switcher.id, role: "owner" },
        { userId: customer.id, role: "customer" },
      ],
    });
    const organizationB = await run.seedOrganization({
      name: nameB,
      slug: slugB,
      members: [
        { userId: switcher.id, role: "agent" },
        { userId: customer.id, role: "customer" },
      ],
    });

    await run.seedTicket({
      organizationId: organizationA,
      number: 1,
      customerUserId: customer.id,
      subject: "Tenant A ticket",
      status: "open",
    });
    await run.seedTicket({
      organizationId: organizationB,
      number: 1,
      customerUserId: customer.id,
      subject: "Tenant B ticket",
      status: "open",
    });
  });

  test("a member of two organisations sees only the active tenant and never a cached page", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), switcher);
    await page.setViewportSize({ width: 1440, height: 900 });

    // An organisation document is never publicly cached; see expectNoStore
    // for how the dev server and production express the policy.
    expectNoStore(await page.goto(`/o/${slugA}/tickets`));
    await expectOnlyTenant(page, "Tenant A ticket", "Tenant B ticket");
    await expect(
      page.locator("header").getByText("Owner", { exact: true }),
    ).toBeVisible();

    // The header organisation link is the switch surface; the picker lists
    // both active memberships, and both land on P-16 because the person is
    // staff in each organisation.
    await page.getByRole("link", { name: /Switch organisation/ }).click();
    await page.waitForURL("**/organisations");
    await expect(
      page.getByRole("link", { name: new RegExp(nameA) }),
    ).toHaveAttribute("href", `/o/${slugA}`);
    await expect(
      page.getByRole("link", { name: new RegExp(nameB) }),
    ).toHaveAttribute("href", `/o/${slugB}`);

    // Opening the other organisation is a client navigation to P-16; its RSC
    // response must carry the same no-store policy as a document response.
    const navigation = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === `/o/${slugB}` && response.request().method() === "GET"
      );
    });
    await page.getByRole("link", { name: new RegExp(nameB) }).click();
    expectNoStore(await navigation);
    await page.waitForURL(`**/o/${slugB}`);

    await expectOnlyTenant(page, "Tenant B ticket", "Tenant A ticket");
    await expect(
      page.locator("header").getByText("Agent", { exact: true }),
    ).toBeVisible();

    // Returning through the picker reaches A again, never B's cached rows.
    await page.getByRole("link", { name: /Switch organisation/ }).click();
    await page.waitForURL("**/organisations");
    await page.getByRole("link", { name: new RegExp(nameA) }).click();
    await page.waitForURL(`**/o/${slugA}`);
    await expectOnlyTenant(page, "Tenant A ticket", "Tenant B ticket");

    // A hard load and reload of B must not replay A's document.
    expectNoStore(await page.goto(`/o/${slugB}/tickets`));
    await page.reload();
    await expectOnlyTenant(page, "Tenant B ticket", "Tenant A ticket");

    // Direct A -> B then browser back keeps each tenant's rows.
    expectNoStore(await page.goto(`/o/${slugA}/tickets`));
    await expectOnlyTenant(page, "Tenant A ticket", "Tenant B ticket");
    expectNoStore(await page.goto(`/o/${slugB}/tickets`));
    await expectOnlyTenant(page, "Tenant B ticket", "Tenant A ticket");
    await page.goBack();
    await page.waitForURL(`**/o/${slugA}/tickets`);
    await expectOnlyTenant(page, "Tenant A ticket", "Tenant B ticket");

    // At 390 the header and the sheet both render an organisation link, so
    // the switch runs through the sheet-scoped instance.
    await page.setViewportSize({ width: 390, height: 844 });
    expectNoStore(await page.goto(`/o/${slugA}/tickets`));
    await page.getByRole("button", { name: "Open navigation" }).click();
    const sheet = page.getByRole("dialog", { name: "Navigation" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("link", { name: /Switch organisation/ }).click();
    await page.waitForURL("**/organisations");

    await page.getByRole("link", { name: new RegExp(nameB) }).click();
    await page.waitForURL(`**/o/${slugB}`);
    await expectOnlyTenant(page, "Tenant B ticket", "Tenant A ticket");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
  });

  test("a settings mutation stays fresh through client navigation, hard refresh and tenant switching", async ({
    page,
    request,
  }) => {
    const renamedA = `${nameA} Renamed`;
    await run.signIn(request, page.context(), switcher);
    await page.setViewportSize({ width: 1440, height: 900 });

    expectNoStore(await page.goto(`/o/${slugA}/settings`));
    await waitForPageHydration(page);

    await page.getByLabel("Organisation name").fill(renamedA);
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(
      (url) =>
        url.pathname === `/o/${slugA}/settings` &&
        url.searchParams.get("saved") === "1",
    );
    await waitForPageHydration(page);
    await expect(
      page.locator("header").getByText(renamedA).first(),
    ).toBeVisible();
    await expect(
      page.locator("header").getByText(nameA, { exact: true }),
    ).toHaveCount(0);

    // Client navigation to the queue renders the mutated organisation shell.
    const queueNavigation = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === `/o/${slugA}/tickets` &&
        response.request().method() === "GET"
      );
    });
    await page.getByRole("link", { name: "Queue", exact: true }).click();
    expectNoStore(await queueNavigation);
    await page.waitForURL(`**/o/${slugA}/tickets`);
    await waitForPageHydration(page);
    await expect(
      page.locator("header").getByText(renamedA).first(),
    ).toBeVisible();
    await expect(page.getByText(nameA, { exact: true })).toHaveCount(0);
    await expectOnlyTenant(page, "Tenant A ticket", "Tenant B ticket");

    // A hard refresh keeps the mutated name and only tenant A's rows.
    expectNoStore(await page.reload());
    await waitForPageHydration(page);
    await expect(
      page.locator("header").getByText(renamedA).first(),
    ).toBeVisible();
    await expect(page.getByText(nameA, { exact: true })).toHaveCount(0);
    await expectOnlyTenant(page, "Tenant A ticket", "Tenant B ticket");

    // The picker and tenant B never serve tenant A's mutated data or rows.
    await page.getByRole("link", { name: /Switch organisation/ }).click();
    await page.waitForURL("**/organisations");
    await waitForPageHydration(page);
    await expect(
      page.getByRole("link", { name: new RegExp(renamedA) }),
    ).toHaveAttribute("href", `/o/${slugA}`);
    await expect(
      page.getByRole("link", { name: new RegExp(nameB) }),
    ).toHaveAttribute("href", `/o/${slugB}`);

    const navigationB = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === `/o/${slugB}` && response.request().method() === "GET"
      );
    });
    await page.getByRole("link", { name: new RegExp(nameB) }).click();
    expectNoStore(await navigationB);
    await page.waitForURL(`**/o/${slugB}`);
    await waitForPageHydration(page);
    await expect(page.locator("header").getByText(nameB).first()).toBeVisible();
    await expect(page.locator("header").getByText(renamedA)).toHaveCount(0);
    await expect(page.getByText(nameA, { exact: true })).toHaveCount(0);
    await expectOnlyTenant(page, "Tenant B ticket", "Tenant A ticket");

    expectNoStore(await page.reload());
    await waitForPageHydration(page);
    await expect(page.locator("header").getByText(nameB).first()).toBeVisible();
    await expect(page.locator("header").getByText(renamedA)).toHaveCount(0);
    await expect(page.getByText(nameA, { exact: true })).toHaveCount(0);
    await expectOnlyTenant(page, "Tenant B ticket", "Tenant A ticket");
  });
});
