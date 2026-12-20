import { createHash, randomBytes } from "node:crypto";
import { expectNoBlockingAxe } from "@/tests/support/axe";
import { box } from "@/tests/support/geometry";
import { waitForPageHydration } from "@/tests/support/hydration";
import { supabaseCodeVerifierCookieName } from "@/tests/support/supabase-cookie";
import {
  expect,
  test,
  type E2eUser,
  type InvitationSeed,
  type Run,
} from "@/tests/support/run";

const DAY_MS = 24 * 60 * 60 * 1000;

function isoInDays(days: number): string {
  return new Date(Date.now() + days * DAY_MS).toISOString();
}

const EXPIRED_AT = isoInDays(-1);

function cookiePath(value: string | undefined): string {
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function inviteReturnCookie(page: import("@playwright/test").Page) {
  const cookies = await page.context().cookies();
  return cookies.find((cookie) => cookie.name === "tcktr_invite_return");
}

type OtpExchange = { code: string; verifier: string };

type MailpitMessage = {
  ID: string;
  To: { Address: string }[];
};

async function readJson<T>(
  url: URL,
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  try {
    const response = await fetch(url);
    const status = response.status;
    if (!response.ok) {
      return { ok: false, status, error: `HTTP ${status}` };
    }

    try {
      const data = (await response.json()) as T;
      return { ok: true, status, data };
    } catch (error) {
      return {
        ok: false,
        status,
        error:
          error instanceof Error
            ? `invalid JSON: ${error.message}`
            : "invalid JSON response",
      };
    }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function waitForVerifyUrl(
  mailpitUrl: URL,
  email: string,
): Promise<string> {
  let lastMessagesStatus = "not requested";
  let lastMessageStatus = "not requested";
  let lastMessageDetailIssue = "none";
  let verifyUrl = "";

  try {
    await expect
      .poll(
        async () => {
          const listResult = await readJson<{ messages?: MailpitMessage[] }>(
            new URL("/api/v1/messages", mailpitUrl),
          );
          lastMessagesStatus = String(listResult.status);
          if (!listResult.ok || !listResult.data) {
            lastMessageDetailIssue =
              listResult.error ?? "messages request failed";
            return "";
          }

          const message = listResult.data.messages?.find((candidate) =>
            candidate.To.some(
              (recipient) =>
                recipient.Address.toLowerCase() === email.toLowerCase(),
            ),
          );

          if (!message) {
            lastMessageStatus = "not requested";
            lastMessageDetailIssue = "no matching message";
            return "";
          }

          const detailResult = await readJson<{ Text?: string }>(
            new URL(`/api/v1/message/${message.ID}`, mailpitUrl),
          );
          lastMessageStatus = String(detailResult.status);
          if (!detailResult.ok || !detailResult.data) {
            lastMessageDetailIssue =
              detailResult.error ?? "message detail request failed";
            return "";
          }

          const match = detailResult.data.Text?.match(
            /https?:\/\/\S+\/verify\?[^\s]+/,
          )?.[0];
          if (!match) {
            lastMessageDetailIssue = "verify URL missing in message text";
            return "";
          }

          lastMessageDetailIssue = "none";
          verifyUrl = match;
          return match;
        },
        { intervals: [100, 250, 500, 1000], timeout: 15_000 },
      )
      .not.toBe("");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `the local sign-in email did not arrive for ${email} (messages status: ${lastMessagesStatus}, message status: ${lastMessageStatus}, detail: ${lastMessageDetailIssue}): ${reason}`,
    );
  }

  return verifyUrl;
}

// A real local PKCE code: the app's invite return is exercised through the
// same /auth/callback the Google provider reaches, via the local email
// provider's one-time link. The challenge and verifier are ours, so the
// callback's server client can complete the exchange.
async function pkceCodeForEmail(
  email: string,
  baseURL: string,
): Promise<OtpExchange> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    throw new Error("The local Supabase URL and publishable key are required");
  }

  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  const otp = await fetch(`${supabaseUrl}/auth/v1/otp`, {
    method: "POST",
    headers: { apikey: publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      create_user: false,
      code_challenge: challenge,
      code_challenge_method: "s256",
      redirect_to: `${baseURL}/auth/callback`,
    }),
  });
  if (!otp.ok) {
    throw new Error(`could not request a local sign-in link: ${otp.status}`);
  }

  const mailpitUrl = new URL(supabaseUrl);
  mailpitUrl.port = "54324";

  const verifyUrl = await waitForVerifyUrl(mailpitUrl, email);

  const verified = await fetch(verifyUrl, { redirect: "manual" });
  const location = verified.headers.get("location");
  const code = location ? new URL(location).searchParams.get("code") : null;

  if (!code) {
    throw new Error("the local sign-in link did not return a PKCE code");
  }

  return { code, verifier };
}

type MembershipRow = { role: string; status: string };

type JoinedWindow = Window & { __joinedSeen?: string };

async function recordJoinedConfirmation(
  page: import("@playwright/test").Page,
  expected: string,
) {
  await page.evaluate((text) => {
    const record = window as JoinedWindow;
    record.__joinedSeen = "";
    const check = () => {
      if (document.body?.innerText.includes(text)) {
        record.__joinedSeen = document.body.innerText;
      }
    };
    check();
    new MutationObserver(check).observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }, expected);
}

async function expectRecordedJoinedConfirmation(
  page: import("@playwright/test").Page,
  expected: string[],
) {
  await expect
    .poll(() =>
      page.evaluate(() => (window as JoinedWindow).__joinedSeen ?? ""),
    )
    .toContain(expected[0]);

  const text = await page.evaluate(
    () => (window as JoinedWindow).__joinedSeen ?? "",
  );
  for (const part of expected) {
    expect(text).toContain(part);
  }
}

test.describe("P-06 invitation acceptance", () => {
  let run: Run;
  let owner: E2eUser;
  let invitee: E2eUser;
  let other: E2eUser;
  let orgSlug: string;
  let orgName: string;
  let organizationId: string;

  test.beforeEach(async ({ run: fixture }) => {
    run = fixture;
    owner = await run.createUser("invite-owner", "Invite Owner");
    invitee = await run.createUser("invite-invitee", "Invite Invitee");
    other = await run.createUser("invite-other", "Invite Other");

    orgSlug = `e2e-${run.id}-invite`;
    orgName = `E2E ${run.id} Invite`;
    organizationId = await run.seedOrganization({
      name: orgName,
      slug: orgSlug,
      members: [{ userId: owner.id, role: "owner" }],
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

  function seedInvite(overrides: Partial<InvitationSeed> = {}) {
    return run.seedInvitation({
      organizationId,
      email: invitee.email,
      role: "customer",
      invitedBy: owner.id,
      ...overrides,
    });
  }

  async function membershipFor(userId: string): Promise<MembershipRow[]> {
    const result = await run.pg.query<MembershipRow>(
      "select role, status from public.memberships where organization_id = $1 and user_id = $2",
      [organizationId, userId],
    );
    return result.rows;
  }

  async function invitationState(id: string) {
    const result = await run.pg.query<{
      accepted_at: Date | null;
      revoked_at: Date | null;
    }>("select accepted_at, revoked_at from public.invitations where id = $1", [
      id,
    ]);
    return result.rows[0];
  }

  async function auditCount(action: string): Promise<number> {
    const result = await run.pg.query<{ count: string }>(
      "select count(*)::text as count from public.audit_events where organization_id = $1 and event_type = $2",
      [organizationId, action],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async function openInvitation(
    page: import("@playwright/test").Page,
    link: string,
  ) {
    await page.goto(link);
  }

  async function acceptInvitation(page: import("@playwright/test").Page) {
    await waitForPageHydration(page);
    await page.getByRole("button", { name: "Accept invitation" }).click();
  }

  test("a customer accepts from a second context and lands on P-09 with its confirmation", async ({
    browser,
    request,
  }) => {
    const baseURL = process.env.NEXT_PUBLIC_APP_URL;
    expect(baseURL).toBeTruthy();

    const adminContext = await browser.newContext({ baseURL });
    const inviteeContext = await browser.newContext({ baseURL });
    const adminPage = await adminContext.newPage();
    const inviteePage = await inviteeContext.newPage();
    const facts = inviteePage.locator("#auth-card dl");
    let link = "";

    try {
      await test.step("the owner has a seeded customer invitation", async () => {
        const invitation = await seedInvite({ email: invitee.email });
        link = `/invite/${invitation.token}`;
        expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
        await run.signIn(request, adminContext, owner);
        await adminPage.goto(`/o/${orgSlug}/invitations`);
      });

      await test.step("the invitee opens it and sees the join card", async () => {
        await run.signIn(request, inviteeContext, invitee);
        await openInvitation(inviteePage, link);
        await inviteePage.setViewportSize({ width: 1440, height: 900 });

        await expect(
          inviteePage.getByRole("heading", {
            level: 1,
            name: `Join ${orgName}`,
          }),
        ).toBeVisible();
        await expect(
          inviteePage.getByText(
            "You have been invited as a customer. Accept to join the organisation.",
          ),
        ).toBeVisible();

        await expect(
          facts.getByText("Organisation", { exact: true }),
        ).toBeVisible();
        await expect(facts.getByText(orgName, { exact: true })).toBeVisible();
        await expect(facts.getByText("Role", { exact: true })).toBeVisible();
        await expect(
          facts.getByText("Customer", { exact: true }),
        ).toBeVisible();
        await expect(
          facts.getByText("Invited address", { exact: true }),
        ).toBeVisible();
        await expect(
          facts.getByText(invitee.email, { exact: true }),
        ).toBeVisible();

        await expect(
          inviteePage.getByText("Invite Invitee", { exact: true }),
        ).toBeVisible();
        await expect(
          inviteePage.getByRole("button", { name: "Use a different account" }),
        ).toBeVisible();

        await expectNoBlockingAxe(inviteePage);
      });

      await test.step("accepting shows progress and lands on P-09 with its confirmation", async () => {
        await recordJoinedConfirmation(inviteePage, `You've joined ${orgName}`);

        // Hold the Server Action so the accepting state is observable.
        let releaseAccept!: () => void;
        const acceptHeld = new Promise<void>((resolve) => {
          releaseAccept = resolve;
        });
        await inviteePage.route(/\/invite\/[^/]+$/, async (route) => {
          if (route.request().method() === "POST") {
            await acceptHeld;
          }
          await route.continue();
        });

        await acceptInvitation(inviteePage);

        const accepting = inviteePage.getByRole("button", {
          name: "Accepting invitation",
        });
        await expect(accepting).toBeDisabled();
        await expect(
          inviteePage.getByText("This takes a moment. Keep this page open."),
        ).toBeVisible();
        await expect(
          inviteePage.getByRole("button", { name: "Use a different account" }),
        ).toBeEnabled();
        await expect(facts.getByText(orgName, { exact: true })).toBeVisible();

        releaseAccept();
        await expect(inviteePage).toHaveURL(
          new RegExp(`/o/${orgSlug}/tickets`),
        );
        await expect(
          inviteePage.getByRole("heading", { level: 1, name: "Your requests" }),
        ).toBeVisible();
        await expectRecordedJoinedConfirmation(inviteePage, [
          `You've joined ${orgName}`,
          "Your requests are now available.",
        ]);
        await expect(inviteePage).toHaveURL(
          new RegExp(`/o/${orgSlug}/tickets$`),
        );

        await expectNoBlockingAxe(inviteePage);
      });

      await test.step("the database records the acceptance", async () => {
        const memberships = await membershipFor(invitee.id);
        expect(memberships).toEqual([{ role: "customer", status: "active" }]);

        const accepted = await run.pg.query<{
          organization_id: string;
          accepted_at: Date | null;
        }>(
          "select organization_id, accepted_at from public.invitations where organization_id = $1 and email = $2",
          [organizationId, invitee.email],
        );
        expect(accepted.rows).toHaveLength(1);
        expect(accepted.rows[0].accepted_at).not.toBeNull();
        expect(await auditCount("invitation.accepted")).toBe(1);
      });

      await test.step("P-14 shows the invitation's own state", async () => {
        await adminPage.reload();
        const row = adminPage.locator("[data-invitation-row]", {
          hasText: invitee.email,
        });
        await expect(row).toContainText("Accepted");
      });
    } finally {
      await adminContext.close();
      await inviteeContext.close();
    }
  });

  test("a staff invitee lands on P-08 with the staff confirmation and role", async ({
    page,
    request,
  }) => {
    const invitation = await seedInvite({ role: "agent" });

    await run.signIn(request, page.context(), invitee);
    await openInvitation(page, `/invite/${invitation.token}`);
    await page.setViewportSize({ width: 1440, height: 900 });

    await expect(
      page.getByRole("heading", { level: 1, name: `Join ${orgName}` }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "You have been invited as an agent. Accept to join the organisation.",
      ),
    ).toBeVisible();

    await recordJoinedConfirmation(page, `You've joined ${orgName}`);
    await acceptInvitation(page);

    await expect(page).toHaveURL(new RegExp(`/o/${orgSlug}/tickets$`));
    await expect(
      page.getByRole("heading", { level: 1, name: "Queue" }),
    ).toBeVisible();
    await expectRecordedJoinedConfirmation(page, [
      `You've joined ${orgName}`,
      "You can start working the queue.",
    ]);

    expect(await membershipFor(invitee.id)).toEqual([
      { role: "agent", status: "active" },
    ]);
  });

  test("a wrong signed-in account is refused, and switching keeps the invitation return", async ({
    page,
    request,
  }) => {
    const invitation = await seedInvite();

    await run.signIn(request, page.context(), other);
    await openInvitation(page, `/invite/${invitation.token}`);

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: `This invitation is for ${invitee.email}`,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        `You are signed in as ${other.email}. Use the invited account, or ask an administrator to send the invitation to your address.`,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Accept invitation" }),
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Use a different account" }).click();
    await expect(page).toHaveURL(/\/login$/);

    const returnCookie = await inviteReturnCookie(page);
    expect(cookiePath(returnCookie?.value)).toBe(`/invite/${invitation.token}`);
    expect(returnCookie?.httpOnly).toBe(true);
    expect(returnCookie?.sameSite).toBe("Lax");

    // The matching sign-in opens the invitation again.
    await run.signIn(request, page.context(), invitee);
    await openInvitation(page, `/invite/${invitation.token}`);
    await expect(
      page.getByRole("heading", { level: 1, name: `Join ${orgName}` }),
    ).toBeVisible();

    expect(await membershipFor(invitee.id)).toEqual([]);
  });

  test("expired, revoked and accepted invitations are copy-only states", async ({
    page,
    request,
  }) => {
    const expired = await seedInvite({ expiresAt: EXPIRED_AT });
    await run.signIn(request, page.context(), invitee);

    await openInvitation(page, `/invite/${expired.token}`);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "This invitation has expired",
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Invitations last seven days. Ask an administrator to resend it.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Go to organisations" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Accept invitation" }),
    ).toHaveCount(0);

    const revoked = await seedInvite({
      revokedAt: isoInDays(-1),
    });
    await openInvitation(page, `/invite/${revoked.token}`);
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

    const accepted = await seedInvite({
      acceptedAt: isoInDays(-2),
    });
    await openInvitation(page, `/invite/${accepted.token}`);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "This invitation was already accepted",
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Each invitation can be used once. Sign in to open your organisation.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Accept invitation" }),
    ).toHaveCount(0);

    expect(await membershipFor(invitee.id)).toEqual([]);
  });

  test("an invalid token shape is refused while signed out, with no login redirect", async ({
    page,
  }) => {
    const response = await page.goto("/invite/not-a-valid-token");
    expect(response?.status()).toBe(200);

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "This invitation link is not valid",
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Check the link, or ask the person who invited you for a new one.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Go to organisations" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/invite\/not-a-valid-token$/);
    await expect(
      page.getByRole("heading", { name: "This page does not exist" }),
    ).toHaveCount(0);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByText("Application error")).toHaveCount(0);
  });

  test("a valid-shape unknown token is refused after auth", async ({
    page,
    request,
  }) => {
    const unknown = "A".repeat(43);
    await run.signIn(request, page.context(), invitee);
    await page.goto(`/invite/${unknown}`);

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "This invitation link is not valid",
      }),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/invite/${unknown}$`));
  });

  test("an active different-role membership is blocked", async ({
    page,
    request,
  }) => {
    await addMembership(invitee.id, "agent");
    const invitation = await seedInvite();

    await run.signIn(request, page.context(), invitee);
    await openInvitation(page, `/invite/${invitation.token}`);

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: `You are already a member of ${orgName}`,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Your role cannot be changed by accepting an invitation. Ask an owner or admin to update your membership.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Go to organisations" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Accept invitation" }),
    ).toHaveCount(0);
    expect(await membershipFor(invitee.id)).toEqual([
      { role: "agent", status: "active" },
    ]);
  });

  test("a removed membership is reactivated by acceptance", async ({
    page,
    request,
  }) => {
    await addMembership(invitee.id, "customer", "removed");
    const invitation = await seedInvite();

    await run.signIn(request, page.context(), invitee);
    await openInvitation(page, `/invite/${invitation.token}`);

    await expect(
      page.getByRole("heading", { level: 1, name: `Join ${orgName}` }),
    ).toBeVisible();
    await expect(
      page.getByText(
        `You were removed from ${orgName}. Accepting this invitation restores your membership as a customer.`,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Accept invitation" }),
    ).toBeVisible();

    await acceptInvitation(page);
    await expect(page).toHaveURL(new RegExp(`/o/${orgSlug}/tickets$`));

    expect(await membershipFor(invitee.id)).toEqual([
      { role: "customer", status: "active" },
    ]);
    expect((await invitationState(invitation.id)).accepted_at).not.toBeNull();
  });

  test("an active same-role invitation is accepted idempotently", async ({
    page,
    request,
  }) => {
    await addMembership(invitee.id, "customer");
    const invitation = await seedInvite();

    await run.signIn(request, page.context(), invitee);
    await openInvitation(page, `/invite/${invitation.token}`);

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: `You are already a member of ${orgName}`,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "You already have the customer role. Accepting this invitation marks it as used.",
      ),
    ).toBeVisible();

    await acceptInvitation(page);
    await expect(page).toHaveURL(new RegExp(`/o/${orgSlug}/tickets$`));

    expect(await membershipFor(invitee.id)).toEqual([
      { role: "customer", status: "active" },
    ]);
    expect((await invitationState(invitation.id)).accepted_at).not.toBeNull();
  });

  test("suspended and deleted memberships are blocked with their headings", async ({
    page,
    request,
  }) => {
    const suspendedUser = await run.createUser(
      "invite-suspended",
      "Suspended Person",
    );
    await addMembership(suspendedUser.id, "customer", "suspended");
    const suspendedInvitation = await seedInvite({
      email: suspendedUser.email,
    });

    await run.signIn(request, page.context(), suspendedUser);
    await openInvitation(page, `/invite/${suspendedInvitation.token}`);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: `Your access to ${orgName} is suspended`,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Ask an owner or admin to restore access before accepting this invitation.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Accept invitation" }),
    ).toHaveCount(0);

    const deletedUser = await run.createUser(
      "invite-deleted",
      "Deleted Person",
    );
    await addMembership(deletedUser.id, "customer", "deleted_user");
    const deletedInvitation = await seedInvite({
      email: deletedUser.email,
    });

    await run.signIn(request, page.context(), deletedUser);
    await openInvitation(page, `/invite/${deletedInvitation.token}`);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "This membership is no longer active",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Accept invitation" }),
    ).toHaveCount(0);
  });

  test("a removed membership holding assigned tickets is refused without a membership change", async ({
    page,
    request,
  }) => {
    const removedAgent = await run.createUser(
      "invite-removed-ticket",
      "Removed Ticket Agent",
    );
    await addMembership(removedAgent.id, "agent");
    await addMembership(invitee.id, "customer");
    const ticketId = await run.seedTicket({
      organizationId,
      number: 1,
      customerUserId: invitee.id,
      subject: "Still assigned",
      status: "open",
    });
    await run.pg.query(
      "update public.tickets set assignee_user_id = $1 where id = $2",
      [removedAgent.id, ticketId],
    );
    // P-23 normally unassigns non-closed tickets when a membership leaves
    // active status; this stale-state fixture disables triggers for that
    // update so P-3's defensive removed-with-assigned-tickets guard stays
    // reachable.
    await run.pg.query("set session_replication_role = replica");
    try {
      await run.pg.query(
        "update public.memberships set status = 'removed' where organization_id = $1 and user_id = $2",
        [organizationId, removedAgent.id],
      );
    } finally {
      await run.pg.query("set session_replication_role = default");
    }

    const invitation = await seedInvite({ email: removedAgent.email });

    await run.signIn(request, page.context(), removedAgent);
    await openInvitation(page, `/invite/${invitation.token}`);

    // The page does not pre-detect assigned tickets: P-3 is authoritative.
    await expect(
      page.getByRole("heading", { level: 1, name: `Join ${orgName}` }),
    ).toBeVisible();
    await acceptInvitation(page);

    await expect(
      page.getByText("This membership still has assigned tickets"),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Ask an admin to unassign them before accepting this invitation.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Go to organisations" }),
    ).toBeVisible();

    expect(await membershipFor(removedAgent.id)).toEqual([
      { role: "agent", status: "removed" },
    ]);
    expect((await invitationState(invitation.id)).accepted_at).toBeNull();
  });

  test("a revoked invitation submitted after render returns the conflict with no membership", async ({
    page,
    request,
  }) => {
    const invitation = await seedInvite();

    await run.signIn(request, page.context(), invitee);
    await openInvitation(page, `/invite/${invitation.token}`);
    await expect(
      page.getByRole("heading", { level: 1, name: `Join ${orgName}` }),
    ).toBeVisible();

    await run.pg.query(
      "update public.invitations set revoked_at = now() where id = $1",
      [invitation.id],
    );

    await acceptInvitation(page);
    await expect(page.getByText("This invitation was revoked")).toBeVisible();
    await expect(
      page.getByText(
        "The link no longer works. Ask an administrator for a new invitation.",
      ),
    ).toBeVisible();

    // The raw token never appears in the rendered failure.
    const body = await page.locator("body").innerText();
    expect(body).not.toContain(invitation.token);

    expect(await membershipFor(invitee.id)).toEqual([]);
    expect(await auditCount("invitation.accepted")).toBe(0);
  });

  test("signed out, the invite return cookie carries the invitation without the token in the URL", async ({
    page,
    request,
  }) => {
    const invitation = await seedInvite();
    const link = `/invite/${invitation.token}`;

    await page.goto(link);
    await expect(page).toHaveURL(/\/login$/);
    expect(page.url()).not.toContain(invitation.token);
    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();

    const returnCookie = await inviteReturnCookie(page);
    expect(cookiePath(returnCookie?.value)).toBe(link);
    expect(returnCookie?.httpOnly).toBe(true);
    expect(returnCookie?.sameSite).toBe("Lax");
    expect(returnCookie?.path).toBe("/");

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(supabaseUrl).toBeTruthy();
    let authorizeUrl = "";
    await page.route(`${supabaseUrl}/auth/v1/authorize**`, async (route) => {
      authorizeUrl = route.request().url();
      await route.fulfill({ status: 204, body: "" });
    });

    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(
      page.getByRole("button", { name: "Redirecting to Google…" }),
    ).toBeDisabled();
    await expect.poll(() => authorizeUrl).toContain("/auth/v1/authorize");
    expect(authorizeUrl).not.toContain(invitation.token);
    expect(new URL(authorizeUrl).searchParams.get("redirect_to")).not.toContain(
      invitation.token,
    );

    // The callback's own failure path never echoes the token either.
    await page.goto("/auth/callback");
    await expect(page).toHaveURL(/\/login\?reason=provider-error/);
    expect(page.url()).not.toContain(invitation.token);

    // With a matching session the invitation is the page the return lands on.
    await run.signIn(request, page.context(), invitee);
    await page.goto(link);
    await expect(
      page.getByRole("heading", { level: 1, name: `Join ${orgName}` }),
    ).toBeVisible();
  });

  test("the callback consumes the invite return after a real PKCE exchange", async ({
    page,
  }) => {
    const invitation = await seedInvite();
    const link = `/invite/${invitation.token}`;

    await page.goto(link);
    await expect(page).toHaveURL(/\/login$/);

    const baseURL = process.env.NEXT_PUBLIC_APP_URL;
    if (!baseURL) {
      throw new Error("NEXT_PUBLIC_APP_URL is required");
    }
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supabaseUrl) {
      throw new Error("NEXT_PUBLIC_SUPABASE_URL is required");
    }

    const { code, verifier } = await pkceCodeForEmail(invitee.email, baseURL);

    // The server client reads this verifier from its cookie storage during the
    // PKCE exchange; @supabase/ssr derives the key from the project URL host.
    await page.context().addCookies([
      {
        name: supabaseCodeVerifierCookieName(supabaseUrl),
        value: JSON.stringify(verifier),
        url: baseURL,
      },
    ]);

    const callbackPattern = /\/auth\/callback\?code=/;
    const [callbackResponse] = await Promise.all([
      page.waitForResponse(
        (response) =>
          callbackPattern.test(response.url()) &&
          response.status() >= 300 &&
          response.status() < 400,
      ),
      page.goto(`/auth/callback?code=${code}`),
    ]);

    await expect(page).toHaveURL(new RegExp(`/invite/${invitation.token}$`));
    await expect(
      page.getByRole("heading", { level: 1, name: `Join ${orgName}` }),
    ).toBeVisible();
    await expect(page.getByText("Invited address")).toBeVisible();

    // The callback consumes the handoff in its redirect response. The invite
    // destination re-arms it because the proxy sets it on every invite request.
    const headers = await callbackResponse.headersArray();
    const cleared = headers.filter(
      (header) =>
        header.name.toLowerCase() === "set-cookie" &&
        header.value.includes("tcktr_invite_return="),
    );
    expect(cleared.length).toBeGreaterThan(0);
  });

  test("the card is 400 at 1440, 358 at 390 with stacked facts, and keyboard reaches the actions", async ({
    page,
    request,
  }) => {
    const invitation = await seedInvite();

    await run.signIn(request, page.context(), invitee);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openInvitation(page, `/invite/${invitation.token}`);

    const card = page.locator("#auth-card");
    expect(Math.round((await box(card)).width)).toBe(400);

    // Keyboard: the skip link is first, then the bell the verified session
    // adds to the header, then the accept action, then the exit.
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("link", { name: "Skip to sign-in" }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: /^Notifications/ }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: "Accept invitation" }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: "Use a different account" }),
    ).toBeFocused();

    await page.setViewportSize({ width: 390, height: 844 });
    expect(Math.round((await box(card)).width)).toBe(358);

    const facts = page.locator("#auth-card dl > div");
    await expect(facts).toHaveCount(3);
    const [organisation, role, address] = await Promise.all([
      box(facts.nth(0)),
      box(facts.nth(1)),
      box(facts.nth(2)),
    ]);
    expect(role.y).toBeGreaterThan(organisation.y);
    expect(address.y).toBeGreaterThan(role.y);
    expect(Math.round(role.x)).toBe(Math.round(organisation.x));

    await expectNoBlockingAxe(page);
  });
});
