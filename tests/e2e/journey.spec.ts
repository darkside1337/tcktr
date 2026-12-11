import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { OrganisationFixtures, type E2eUser } from "./organisations-fixtures";

const P21_HEADING = "This page does not exist";

async function expectNoBlockingAxe(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );

  expect(
    blocking.map((violation) => ({
      id: violation.id,
      nodes: violation.nodes.length,
    })),
  ).toEqual([]);
}

// S-00's whole journey, one browser story: a new user creates an
// organisation and lands on the real empty queue; a second authenticated user
// with no membership gets P-21 for the same URL, never an empty queue.
test.describe("S-00 journey", () => {
  let fixtures: OrganisationFixtures;
  let owner: E2eUser;
  let outsider: E2eUser;
  let customer: E2eUser;
  let orgSlug: string;
  let postgres: pg.Client;

  test.beforeAll(async () => {
    fixtures = new OrganisationFixtures();
    await fixtures.start();
    const runId = fixtures.runId;

    owner = await fixtures.createUser("journey-owner", "Journey Owner");
    outsider = await fixtures.createUser(
      "journey-outsider",
      "Journey Outsider",
    );
    customer = await fixtures.createUser(
      "journey-customer",
      "Journey Customer",
    );

    orgSlug = `e2e-${runId}-journey`;

    postgres = new pg.Client({
      connectionString: process.env.DIRECT_DATABASE_URL,
    });
    await postgres.connect();
  });

  test.afterAll(async () => {
    await postgres?.end();
    await fixtures?.cleanup();
  });

  test("creates an organisation, sees the empty queue, and a non-member gets not-found", async ({
    browser,
    page,
    request,
  }) => {
    // The real Admin API created a confirmed e2e+ user; the test route minted
    // the session and the fixtures saved it as storage state.
    await fixtures.signIn(request, page.context(), owner);
    await page.goto("/organisations");

    await expect(
      page.getByRole("heading", { level: 1, name: "Choose an organisation" }),
    ).toBeVisible();
    await expect(
      page.getByText("You are not a member of an organisation yet."),
    ).toBeVisible();

    await page.getByRole("button", { name: "Create organisation" }).click();
    const dialog = page.getByRole("dialog", { name: "Create organisation" });
    await expect(dialog).toBeVisible();

    await dialog
      .getByLabel("Organisation name")
      .fill(`E2E ${fixtures.runId} Journey`);
    await expect(dialog.getByLabel("Web address")).toHaveValue(orgSlug);
    await dialog.getByRole("button", { name: "Create organisation" }).click();

    await page.waitForURL(`**/o/${orgSlug}/tickets`);
    expect(new URL(page.url()).pathname).toBe(`/o/${orgSlug}/tickets`);

    // The P-08 surface: the shell, the real empty state, and every control
    // that is not built yet visibly disabled with an attached reason.
    await expect(
      page.getByRole("heading", { level: 1, name: "Queue" }),
    ).toBeVisible();
    await expect(page.getByText("0 tickets")).toBeVisible();
    await expect(page.getByText("No tickets yet")).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Staff navigation" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Queue", exact: true }),
    ).toHaveAttribute("aria-current", "page");

    for (const name of ["All statuses", "All priorities", "Anyone"]) {
      const control = page.getByRole("button", { name });
      await expect(control).toHaveAttribute("aria-disabled", "true");
      const describedBy = await control.getAttribute("aria-describedby");
      expect(describedBy).toBeTruthy();
      await expect(page.locator(`#${describedBy}`)).toContainText(
        "later release",
      );
    }

    const invite = page.getByRole("button", { name: "Invite a customer" });
    await expect(invite).toHaveAttribute("aria-disabled", "true");
    await expect(
      page.getByText("Inviting customers arrives in a later release."),
    ).toBeVisible();

    await expectNoBlockingAxe(page);

    // The creator is the sole active owner, the organisation and current slug
    // row exist, and exactly one organisation.created audit event was written.
    const organization = await postgres.query<{
      id: string;
      name: string;
      slug: string;
    }>("select id, name, slug from public.organizations where slug = $1", [
      orgSlug,
    ]);
    expect(organization.rowCount).toBe(1);
    const organizationId = organization.rows[0].id;

    const owners = await postgres.query<{ user_id: string; status: string }>(
      `select user_id, status
         from public.memberships
        where organization_id = $1 and role = 'owner'`,
      [organizationId],
    );
    expect(owners.rows).toEqual([{ user_id: owner.id, status: "active" }]);

    const slugs = await postgres.query<{ slug: string }>(
      "select slug from public.organization_slugs where organization_id = $1",
      [organizationId],
    );
    expect(slugs.rows).toEqual([{ slug: orgSlug }]);

    const audits = await postgres.query<{
      event_type: string;
      entity_type: string;
      payload: unknown;
    }>(
      `select event_type, entity_type, payload
         from public.audit_events
        where organization_id = $1 and event_type = 'organization.created'`,
      [organizationId],
    );
    expect(audits.rowCount).toBe(1);
    expect(audits.rows[0]).toMatchObject({
      event_type: "organization.created",
      entity_type: "organization",
    });
    expect(audits.rows[0].payload).toEqual({
      name: organization.rows[0].name,
      slug: orgSlug,
    });

    // The list is the query's result, not a hard-coded empty surface: seed a
    // tenant ticket directly and watch the same page render it.
    const ticketId = randomUUID();
    await postgres.query(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, 'customer', 'active')`,
      [organizationId, customer.id],
    );

    try {
      await postgres.query(
        `insert into public.tickets
           (id, organization_id, number, customer_user_id, subject, status)
         values ($1, $2, 1, $3, 'Journey ticket', 'open')`,
        [ticketId, organizationId, customer.id],
      );

      await page.reload();
      await expect(page.getByText("1 ticket")).toBeVisible();
      await expect(
        page.getByRole("link", { name: /Journey ticket/ }),
      ).toHaveAttribute("href", `/o/${orgSlug}/tickets/1`);
      await expect(page.getByText("No tickets yet")).toHaveCount(0);
    } finally {
      await postgres.query("delete from public.tickets where id = $1", [
        ticketId,
      ]);
    }

    // A second confirmed user with no membership gets the bare root P-21
    // surface for the same URL: no header, aside or nav, and never a queue.
    const outsiderContext = await browser.newContext();
    try {
      await fixtures.signIn(request, outsiderContext, outsider);
      const outsiderPage = await outsiderContext.newPage();
      const response = await outsiderPage.goto(`/o/${orgSlug}/tickets`);

      expect(response?.status()).toBe(404);
      await expect(
        outsiderPage.getByRole("heading", { level: 1, name: P21_HEADING }),
      ).toBeVisible();
      await expect(outsiderPage.locator("header")).toHaveCount(0);
      await expect(outsiderPage.locator("aside")).toHaveCount(0);
      await expect(outsiderPage.locator("nav")).toHaveCount(0);
      await expect(outsiderPage.getByText("0 tickets")).toHaveCount(0);
      await expect(outsiderPage.getByText("No tickets yet")).toHaveCount(0);
    } finally {
      await outsiderContext.close();
    }
  });
});
