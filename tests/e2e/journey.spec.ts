import { randomUUID } from "node:crypto";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { expect, test } from "@/tests/support/run";

const P21_HEADING = "This page does not exist";

// S-00's whole journey, one browser story: a new user creates an
// organisation and lands on the real empty queue; a second authenticated user
// with no membership gets P-21 for the same URL, never an empty queue.
test.describe("S-00 journey", () => {
  test("creates an organisation, sees the empty queue, and a non-member gets not-found", async ({
    browser,
    page,
    request,
    run,
  }) => {
    const owner = await run.createUser("journey-owner", "Journey Owner");
    const outsider = await run.createUser(
      "journey-outsider",
      "Journey Outsider",
    );
    const customer = await run.createUser(
      "journey-customer",
      "Journey Customer",
    );

    const orgSlug = `e2e-${run.id}-journey`;
    let organizationId = "";

    await test.step("the owner creates an organisation and lands on the empty queue", async () => {
      // The real Admin API created a confirmed e2e+ user; the test route
      // minted the session and the fixture added its cookies.
      await run.signIn(request, page.context(), owner);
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
        .fill(`E2E ${run.id} Journey`);
      await expect(dialog.getByLabel("Web address")).toHaveValue(orgSlug);
      await dialog.getByRole("button", { name: "Create organisation" }).click();

      await page.waitForURL(`**/o/${orgSlug}/tickets`);
      expect(new URL(page.url()).pathname).toBe(`/o/${orgSlug}/tickets`);
      await run.trackOrganizationBySlug(orgSlug);

      // The P-08 surface: the shell, the real empty state, and the S-04
      // toolbar, whose search field and three filters are live.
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

      // One GET form carrying the full filter set, submitted as a canonical
      // queue URL rather than by the browser's own serialisation.
      const toolbar = page.locator("form").filter({
        has: page.getByRole("searchbox", { name: "Search tickets" }),
      });
      await expect(toolbar).toHaveAttribute("method", "get");
      await expect(toolbar).toHaveAttribute("action", `/o/${orgSlug}/tickets`);

      const search = page.getByRole("searchbox", { name: "Search tickets" });
      await expect(search).not.toHaveAttribute("readonly", "");
      await expect(search).not.toHaveAttribute("aria-disabled", "true");

      for (const [name, all] of [
        ["Filter by status", "All statuses"],
        ["Filter by priority", "All priorities"],
        ["Filter by assignee", "Anyone"],
      ] as const) {
        const control = page.getByRole("combobox", { name });
        await expect(control).toBeEnabled();
        await expect(control).not.toHaveAttribute("aria-disabled", "true");
        // The unfiltered choice parses to no filter at all.
        await expect(control).toHaveValue("");
        await expect(control.locator("option:checked")).toHaveText(all);
      }

      const invite = page.getByRole("link", { name: "Invite a customer" });
      await expect(invite).toHaveAttribute("href", `/o/${orgSlug}/invitations`);

      await expectNoBlockingAxe(page);
    });

    await test.step("the created organisation records one owner, slug and audit event", async () => {
      // The creator is the sole active owner, the organisation and current
      // slug row exist, and exactly one organisation.created audit event was
      // written.
      const organization = await run.pg.query<{
        id: string;
        name: string;
        slug: string;
      }>("select id, name, slug from public.organizations where slug = $1", [
        orgSlug,
      ]);
      expect(organization.rowCount).toBe(1);
      organizationId = organization.rows[0].id;

      const owners = await run.pg.query<{ user_id: string; status: string }>(
        `select user_id, status
           from public.memberships
          where organization_id = $1 and role = 'owner'`,
        [organizationId],
      );
      expect(owners.rows).toEqual([{ user_id: owner.id, status: "active" }]);

      const slugs = await run.pg.query<{ slug: string }>(
        "select slug from public.organization_slugs where organization_id = $1",
        [organizationId],
      );
      expect(slugs.rows).toEqual([{ slug: orgSlug }]);

      const audits = await run.pg.query<{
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
    });

    await test.step("a seeded ticket appears in the same queue", async () => {
      // The list is the query's result, not a hard-coded empty surface: seed a
      // tenant ticket directly and watch the same page render it.
      const membership = await run.pg.query<{ id: string }>(
        `insert into public.memberships (organization_id, user_id, role, status)
         values ($1, $2, 'customer', 'active')
         returning id`,
        [organizationId, customer.id],
      );
      run.track("memberships", membership.rows[0].id);

      const ticketId = randomUUID();
      run.track("tickets", ticketId);

      try {
        await run.pg.query(
          `insert into public.tickets
             (id, organization_id, number, customer_user_id, subject, status)
           values ($1, $2, 1, $3, 'Journey ticket', 'open')`,
          [ticketId, organizationId, customer.id],
        );

        await page.reload();
        await expect(page.getByText("1 ticket")).toBeVisible();
        const row = page.getByRole("link", { name: /Journey ticket/ });
        const rowHref = await row.getAttribute("href");
        expect(rowHref).not.toBeNull();
        const rowAddress = new URL(rowHref ?? "", "http://localhost");
        expect(rowAddress.pathname).toBe(`/o/${orgSlug}/tickets/1`);
        expect(rowAddress.searchParams.get("from")).toBe(
          `/o/${orgSlug}/tickets`,
        );
        await expect(page.getByText("No tickets yet")).toHaveCount(0);
      } finally {
        await run.pg.query("delete from public.tickets where id = $1", [
          ticketId,
        ]);
      }
    });

    await test.step("a non-member gets not-found for the same URL", async () => {
      // A second confirmed user with no membership gets the bare root P-21
      // surface for the same URL: no header, aside or nav, and never a queue.
      const outsiderContext = await browser.newContext();
      try {
        await run.signIn(request, outsiderContext, outsider);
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
});
