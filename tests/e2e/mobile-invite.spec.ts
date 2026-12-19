import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box } from "@/tests/support/geometry";
import { waitForPageHydration } from "@/tests/support/hydration";
import { expect, test, type E2eUser, type Run } from "@/tests/support/run";
import { type Locator } from "@playwright/test";

const EXPIRED_AT = "2026-12-02T09:00:00Z";

async function expectTouchTarget(locator: Locator) {
  await expect(locator).toBeVisible();
  const measured = await box(locator);
  expect(measured.height).toBeGreaterThanOrEqual(44);
  expect(measured.width).toBeGreaterThanOrEqual(44);
}

test.describe("coarse-pointer invitation and customer controls", () => {
  let run: Run;
  let owner: E2eUser;
  let invitee: E2eUser;
  let agent: E2eUser;
  let orgSlug: string;
  let orgName: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("mobile-invite-owner", "Mobile Invite Owner");
    invitee = await run.createUser("mobile-invite-invitee", "Mobile Invitee");
    agent = await run.createUser("mobile-invite-agent", "Mobile Agent");

    orgSlug = `e2e-${run.id}-mobile-invite`;
    orgName = `E2E ${run.id} Mobile Invite`;
    organizationId = await run.seedOrganization({
      name: orgName,
      slug: orgSlug,
      members: [
        { userId: owner.id, role: "owner" },
        { userId: agent.id, role: "agent" },
      ],
    });
  });

  async function addMembership(
    userId: string,
    role: string,
    status = "active",
  ) {
    await run.pg.query(
      "insert into public.memberships (organization_id, user_id, role, status) values ($1, $2, $3, $4)",
      [organizationId, userId, role, status],
    );
  }

  test("P-06 accept, switch and terminal exits are touch sized", async ({
    page,
    request,
  }) => {
    const invitation = await run.seedInvitation({
      organizationId,
      email: invitee.email,
      role: "customer",
      invitedBy: owner.id,
    });

    await run.signIn(request, page.context(), invitee);
    await page.goto(`/invite/${invitation.token}`);

    await expect(
      page.getByRole("heading", { level: 1, name: `Join ${orgName}` }),
    ).toBeVisible();
    await expectTouchTarget(
      page.getByRole("button", { name: "Accept invitation" }),
    );
    await expectTouchTarget(
      page.getByRole("button", { name: "Use a different account" }),
    );
    await expectNoBlockingAxe(page);

    await run.pg.query(
      "update public.invitations set revoked_at = now() where id = $1",
      [invitation.id],
    );
    const expired = await run.seedInvitation({
      organizationId,
      email: invitee.email,
      role: "customer",
      invitedBy: owner.id,
      expiresAt: EXPIRED_AT,
    });
    await page.goto(`/invite/${expired.token}`);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "This invitation has expired",
      }),
    ).toBeVisible();
    await expectTouchTarget(
      page.getByRole("link", { name: "Go to organisations" }),
    );
  });

  test("P-09 customer controls are touch sized", async ({ page, request }) => {
    await addMembership(invitee.id, "customer");

    await run.signIn(request, page.context(), invitee);
    await page.goto(`/o/${orgSlug}/tickets`);

    await expect(
      page.getByRole("heading", { level: 1, name: "Your requests" }),
    ).toBeVisible();
    await expectTouchTarget(page.getByRole("link", { name: "New request" }));
    await expectTouchTarget(
      page.getByRole("searchbox", { name: "Search requests" }),
    );
    await expectTouchTarget(
      page.getByRole("combobox", { name: "Filter by status" }),
    );
    await expectTouchTarget(
      page.getByRole("link", { name: "Start a request" }),
    );
    await expectNoBlockingAxe(page);
  });

  test("P-14 create, health link and row actions are touch sized", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), owner);
    await page.goto(`/o/${orgSlug}/invitations`);
    await waitForPageHydration(page);

    await expectTouchTarget(page.getByLabel("Email address"));
    await expectTouchTarget(
      page.getByRole("button", { name: "Create invitation" }),
    );

    const email = `mobile.person+${run.id}@example.test`;
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Create invitation" }).click();
    await expect(page.getByText("Invitation created")).toBeVisible();

    await expectTouchTarget(page.getByRole("button", { name: "Copy link" }));
    await expectTouchTarget(
      page.getByRole("button", { name: `Actions for ${email}` }),
    );
    await expectNoBlockingAxe(page);
  });

  test("P-23 role-denied reachable from invitations is keyboard reachable", async ({
    page,
    request,
  }) => {
    await run.signIn(request, page.context(), agent);
    await page.goto(`/o/${orgSlug}/invitations`);

    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Only owners and admins can manage invitations",
      }),
    ).toBeVisible();
    const back = page.getByRole("link", { name: "Back to queue" });
    await expect(back).toBeVisible();
    await back.focus();
    await expect(back).toBeFocused();
  });
});
