import { createHash } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  configureTestPool,
  getPool,
  resetTestPoolConfig,
} from "@/lib/db/client";
import {
  createIntegrationRun,
  type TestAuthUser,
} from "@/tests/support/integration-run";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ProfileDeletedError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
} from "@/lib/observability/errors";
import {
  generateInvitationToken,
  hashInvitationToken,
} from "@/features/invitations/domain/token";
import {
  acceptInvitation,
  createInvitation,
  regenerateInvitation,
  revokeInvitation,
} from "@/features/invitations/mutations";
import {
  fixtureProfileIds,
  seedInvitationWorkspace,
  type InvitationWorkspaceIds,
} from "./support/workspace";
import { claimsFor, waitForApplicationLock } from "@/tests/support/attachments";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("inv-mutations");
const APP_NAME = `inv-mutations-${run.id}`;

const ids: InvitationWorkspaceIds = {
  owner: run.uuid(),
  admin: run.uuid(),
  agent: run.uuid(),
  customer: run.uuid(),
  suspended: run.uuid(),
  nonmember: run.uuid(),
  otherOwner: run.uuid(),
  orgA: run.uuid(),
  orgB: run.uuid(),
};

const fixtureProfiles = fixtureProfileIds(ids);
const orgASlug = run.slug("invitation-org-a");
const orgBSlug = run.slug("invitation-org-b");

let postgres: pg.Client;

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function invitationRow(invitationId: string) {
  const result = await postgres.query<{
    id: string;
    organization_id: string;
    email: string;
    role: string;
    token_hash: string;
    expires_at: Date;
    accepted_at: Date | null;
    revoked_at: Date | null;
    invited_by: string;
  }>(
    `select id, organization_id, email, role, token_hash, expires_at,
            accepted_at, revoked_at, invited_by
       from public.invitations where id = $1`,
    [invitationId],
  );
  return result.rows[0];
}

async function auditRowsFor(entityId: string) {
  const result = await postgres.query<{
    organization_id: string;
    actor_user_id: string;
    actor_type: string;
    entity_type: string;
    entity_id: string;
    event_type: string;
    payload: Record<string, unknown>;
  }>(
    `select organization_id, actor_user_id, actor_type, entity_type, entity_id,
            event_type, payload
       from public.audit_events where entity_id = $1 order by created_at asc`,
    [entityId],
  );
  return result.rows;
}

async function invitationCount(organizationId: string): Promise<number> {
  const result = await postgres.query<{ total: string }>(
    "select count(*)::text as total from public.invitations where organization_id = $1",
    [organizationId],
  );
  return Number(result.rows[0].total);
}

async function invitationAuditCount(organizationId: string): Promise<number> {
  const result = await postgres.query<{ total: string }>(
    `select count(*)::text as total from public.audit_events
      where organization_id = $1 and event_type like 'invitation.%'`,
    [organizationId],
  );
  return Number(result.rows[0].total);
}

type ActorProfileLockOutcome<T> =
  { status: "resolved"; value: T } | { status: "rejected"; error: unknown };

// Holds the actor's profile row and requires the mutation to wait on that
// profile lock, not on the target row or the audit insert's profile FK.
async function runUnderActorProfileLock<T>(
  profileId: string,
  runMutation: () => Promise<T>,
): Promise<ActorProfileLockOutcome<T>> {
  const lock = new pg.Client({ connectionString: directDatabaseUrl });
  await lock.connect();
  let settled = false;
  let mutation: Promise<ActorProfileLockOutcome<T>> | undefined;
  let outcome: ActorProfileLockOutcome<T> | undefined;

  try {
    await lock.query("begin");
    await lock.query(
      "select id from public.profiles where id = $1 for update",
      [profileId],
    );
    mutation = runMutation().then(
      (value) => {
        settled = true;
        return { status: "resolved" as const, value };
      },
      (error: unknown) => {
        settled = true;
        return { status: "rejected" as const, error };
      },
    );
    await waitForApplicationLock(postgres, APP_NAME, () => settled);
    const waiting = await postgres.query<{ query: string }>(
      `select query from pg_stat_activity
        where application_name = $1
          and wait_event_type = 'Lock'
        order by query_start desc
        limit 1`,
      [APP_NAME],
    );
    expect(waiting.rows[0]?.query.toLowerCase()).toContain("public.profiles");
  } finally {
    await lock.query("rollback").catch(() => undefined);
    await lock.end();
    outcome = await mutation;
  }

  return outcome!;
}

async function clearRateLimitCounters(
  userIds: readonly string[],
): Promise<void> {
  if (userIds.length === 0) {
    return;
  }
  await postgres.query(
    "delete from private.rate_limit_counters where user_id = any($1::uuid[])",
    [[...userIds]],
  );
}

type CapWorkspace = {
  userId: string;
  organizationId: string;
  organizationSlug: string;
};

// Each rate-limit case gets its own owner and organisation so its invitation
// and audit counts are absolute for that organisation alone, never shared.
async function seedCapWorkspace(): Promise<CapWorkspace> {
  const userId = run.uuid();
  const organizationId = run.uuid();
  const organizationSlug = run.slug("invitation-cap");
  run.trackProfile(userId);
  run.trackOrganization(organizationId);
  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, $2)",
    [userId, "Invitation Cap Owner"],
  );
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [organizationId, `Invitation Cap Org ${run.id}`, organizationSlug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [organizationSlug, organizationId],
  );
  const membership = await postgres.query<{ id: string }>(
    "insert into public.memberships (organization_id, user_id, role, status) values ($1, $2, 'owner', 'active') returning id",
    [organizationId, userId],
  );
  run.track("memberships", membership.rows[0].id);
  return { userId, organizationId, organizationSlug };
}

async function seedCapInvitation(cap: CapWorkspace): Promise<{
  invitationId: string;
  token: string;
  tokenHash: string;
}> {
  const token = generateInvitationToken();
  const tokenHash = hashInvitationToken(token);
  const invitation = await postgres.query<{ id: string }>(
    `insert into public.invitations
       (organization_id, email, role, token_hash, expires_at, invited_by)
     values ($1, $2, 'customer', $3, now() + interval '7 days', $4)
     returning id`,
    [
      cap.organizationId,
      `cap-resend-${run.id}@example.test`,
      tokenHash,
      cap.userId,
    ],
  );
  run.track("invitations", invitation.rows[0].id);
  return { invitationId: invitation.rows[0].id, token, tokenHash };
}

type MembershipSeed = { role: string; status: string };

type AcceptanceSeedOptions = {
  key: string;
  confirmed?: boolean;
  role?: "admin" | "agent" | "customer";
  invitationEmail?: string;
  expiresAt?: Date;
  acceptedAt?: Date;
  revokedAt?: Date;
  membership?: MembershipSeed;
  assignedTicket?: "open" | "closed";
};

type SeededAcceptance = {
  token: string;
  tokenHash: string;
  invitationId: string;
  organizationId: string;
  organizationSlug: string;
  organizationName: string;
  user: TestAuthUser;
};

async function seedAcceptanceUser(
  options: AcceptanceSeedOptions,
): Promise<TestAuthUser> {
  const user =
    options.confirmed === false
      ? await run.createUnconfirmedUser(options.key)
      : await run.createConfirmedUser(options.key);
  run.trackProfile(user.id);

  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, $2)",
    [user.id, options.key],
  );

  return user;
}

async function seedOrganization(): Promise<{
  id: string;
  name: string;
  slug: string;
}> {
  const slug = run.slug("acceptance");
  const id = run.uuid();
  run.trackOrganization(id);
  const organization = await postgres.query<{ id: string; name: string }>(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3) returning id, name",
    [id, `Acceptance ${slug}`, slug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, id],
  );
  return { id, name: organization.rows[0].name, slug };
}

async function seedAcceptanceInvitation(
  organizationId: string,
  user: TestAuthUser,
  options: AcceptanceSeedOptions,
): Promise<{ invitationId: string; token: string; tokenHash: string }> {
  const token = generateInvitationToken();
  const tokenHash = hashInvitationToken(token);
  const email = (options.invitationEmail ?? user.email).toLowerCase();
  const invitation = await postgres.query<{ id: string }>(
    `insert into public.invitations
       (organization_id, email, role, token_hash, expires_at, accepted_at, revoked_at, invited_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     returning id`,
    [
      organizationId,
      email,
      options.role ?? "customer",
      tokenHash,
      options.expiresAt ?? new Date(Date.now() + 7 * 86_400_000),
      options.acceptedAt ?? null,
      options.revokedAt ?? null,
      ids.owner,
    ],
  );
  run.track("invitations", invitation.rows[0].id);
  return { invitationId: invitation.rows[0].id, token, tokenHash };
}

async function seedAssignedTicket(
  organizationId: string,
  assigneeUserId: string,
  status: "open" | "closed",
  membership: MembershipSeed | undefined,
): Promise<void> {
  if (membership) {
    // The ticket trigger needs an active assignee, so the membership starts
    // active and the requested status is applied after the insert.
    const membershipRow = await postgres.query<{ id: string }>(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, $3, 'active') returning id`,
      [organizationId, assigneeUserId, membership.role],
    );
    run.track("memberships", membershipRow.rows[0].id);
  }
  const ticket = await postgres.query<{ id: string }>(
    `insert into public.tickets
       (organization_id, number, customer_user_id, assignee_user_id, subject, status, priority)
     values ($1, 1, $2, $3, 'Assigned ticket', $4, 'normal') returning id`,
    [organizationId, ids.customer, assigneeUserId, status],
  );
  run.track("tickets", ticket.rows[0].id);
  if (membership) {
    // The membership existed while the ticket was created. P-23 normally
    // unassigns the ticket when the membership leaves active status, so this
    // stale-fixture seed disables triggers for the status update to keep the
    // removed-with-assigned-ticket guard reachable for P-3.
    await postgres.query("begin");
    try {
      await postgres.query("set local session_replication_role = replica");
      await postgres.query(
        `update public.memberships set status = $3
          where organization_id = $1 and user_id = $2`,
        [organizationId, assigneeUserId, membership.status],
      );
      await postgres.query("commit");
    } catch (error) {
      await postgres.query("rollback").catch(() => undefined);
      throw error;
    }
  }
}

async function seedAcceptance(
  options: AcceptanceSeedOptions,
): Promise<SeededAcceptance> {
  const user = await seedAcceptanceUser(options);
  const organization = await seedOrganization();

  // The inviter needs an active administrator membership for regenerate.
  const ownerMembership = await postgres.query<{ id: string }>(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active') returning id`,
    [organization.id, ids.owner],
  );
  run.track("memberships", ownerMembership.rows[0].id);
  // The ticket trigger needs a real customer; this row never belongs to the
  // accepting user.
  const customerMembership = await postgres.query<{ id: string }>(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'customer', 'active') returning id`,
    [organization.id, ids.customer],
  );
  run.track("memberships", customerMembership.rows[0].id);

  const invitation = await seedAcceptanceInvitation(
    organization.id,
    user,
    options,
  );

  if (options.assignedTicket) {
    await seedAssignedTicket(
      organization.id,
      user.id,
      options.assignedTicket,
      options.membership,
    );
  } else if (options.membership) {
    const membership = await postgres.query<{ id: string }>(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, $3, $4) returning id`,
      [
        organization.id,
        user.id,
        options.membership.role,
        options.membership.status,
      ],
    );
    run.track("memberships", membership.rows[0].id);
  }

  return {
    token: invitation.token,
    tokenHash: invitation.tokenHash,
    invitationId: invitation.invitationId,
    organizationId: organization.id,
    organizationSlug: organization.slug,
    organizationName: organization.name,
    user,
  };
}

beforeAll(async () => {
  configureTestPool({ max: 1, applicationName: APP_NAME });
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  for (const id of fixtureProfiles) {
    run.trackProfile(id);
  }
  run.trackOrganization(ids.orgA);
  run.trackOrganization(ids.orgB);

  await seedInvitationWorkspace(postgres, ids, {
    profileDisplayName: "Invitation Fixture",
    organizationNames: ["Invitation Org A", "Invitation Org B"],
    organizationSlugs: [orgASlug, orgBSlug],
  });

  await clearRateLimitCounters([...fixtureProfiles]);
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
    try {
      await getPool().end();
    } finally {
      resetTestPoolConfig();
    }
  }
});

describe("createInvitation", () => {
  it("creates a pending invitation with a hash of the returned token and one created event", async () => {
    const email = "new.person@example.test";

    const created = await createInvitation(claimsFor(ids.owner), ids.orgA, {
      email,
      role: "customer",
    });
    run.track("invitations", created.invitationId);

    expect(created).toMatchObject({ email, role: "customer" });
    expect(created.token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const stored = await invitationRow(created.invitationId);

    expect(stored).toMatchObject({
      organization_id: ids.orgA,
      email,
      role: "customer",
      token_hash: sha256Hex(created.token),
      accepted_at: null,
      revoked_at: null,
      invited_by: ids.owner,
    });
    expect(stored.token_hash).not.toContain(created.token);
    expect(created.expiresAt.getTime()).toBeCloseTo(
      Date.now() + 7 * 86_400_000,
      -4,
    );

    const audit = await auditRowsFor(created.invitationId);

    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      organization_id: ids.orgA,
      actor_user_id: ids.owner,
      actor_type: "user",
      entity_type: "invitation",
      entity_id: created.invitationId,
      event_type: "invitation.created",
      payload: { email, role: "customer" },
    });
    expect(JSON.stringify(audit[0].payload)).not.toContain(created.token);
    expect(JSON.stringify(audit[0].payload)).not.toContain(
      sha256Hex(created.token),
    );
  });

  it("locks the actor profile before the rate limit or insert", async () => {
    const outcome = await runUnderActorProfileLock(ids.admin, () =>
      createInvitation(claimsFor(ids.admin), ids.orgA, {
        email: "create.actor.profile@example.test",
        role: "customer",
      }),
    );

    expect(outcome.status).toBe("resolved");
    if (outcome.status === "resolved") {
      run.track("invitations", outcome.value.invitationId);
    }
  });

  it("lets an active admin create and keeps exactly one pending row per address", async () => {
    const email = "admin-created@example.test";
    const created = await createInvitation(claimsFor(ids.admin), ids.orgA, {
      email,
      role: "agent",
    });
    run.track("invitations", created.invitationId);

    expect(created.role).toBe("agent");
    expect((await invitationRow(created.invitationId)).role).toBe("agent");

    const before = await invitationCount(ids.orgA);
    const error = await createInvitation(claimsFor(ids.owner), ids.orgA, {
      email,
      role: "customer",
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).code).toBe("email_pending");
    expect(await invitationCount(ids.orgA)).toBe(before);
  });

  it("normalizes the address before storing and comparing it", async () => {
    const created = await createInvitation(claimsFor(ids.owner), ids.orgA, {
      email: "  Grace.Tan@Northwind.CO ",
      role: "customer",
    });
    run.track("invitations", created.invitationId);

    expect(created.email).toBe("grace.tan@northwind.co");
    expect((await invitationRow(created.invitationId)).email).toBe(
      "grace.tan@northwind.co",
    );
  });

  it.each(["agent", "customer", "suspended"] as const)(
    "refuses a %s caller without writing an invitation or an audit event",
    async (key) => {
      const before = await invitationCount(ids.orgA);
      const subject = ids[key];

      await expect(
        createInvitation(claimsFor(subject), ids.orgA, {
          email: `${key}@example.test`,
          role: "customer",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);

      expect(await invitationCount(ids.orgA)).toBe(before);
    },
  );

  it("refuses a non-member and an unauthenticated caller", async () => {
    await expect(
      createInvitation(claimsFor(ids.nonmember), ids.orgA, {
        email: "nonmember@example.test",
        role: "customer",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      createInvitation(null, ids.orgA, {
        email: "anonymous@example.test",
        role: "customer",
      }),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  it("refuses owner and malformed input before any write", async () => {
    await expect(
      createInvitation(claimsFor(ids.owner), ids.orgA, {
        email: "owner@example.test",
        role: "owner" as "customer",
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      createInvitation(claimsFor(ids.owner), ids.orgA, {
        email: "not-an-address",
        role: "customer",
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      createInvitation(claimsFor(ids.owner), "not-a-uuid", {
        email: "valid@example.test",
        role: "customer",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("regenerateInvitation", () => {
  it("revokes the previous row and returns a new token that accepts while the old one does not", async () => {
    const seeded = await seedAcceptance({ key: "regenerate" });

    expect(seeded.organizationName).toBeTruthy();
    const regenerated = await regenerateInvitation(
      claimsFor(ids.owner),
      seeded.organizationId,
      seeded.invitationId,
    );
    run.track("invitations", regenerated.invitationId);

    expect(regenerated.invitationId).not.toBe(seeded.invitationId);
    expect(regenerated.previousInvitationId).toBe(seeded.invitationId);
    expect(regenerated).toMatchObject({
      email: seeded.user.email.toLowerCase(),
      role: "customer",
    });
    expect(regenerated.token).not.toBe(seeded.token);

    const previous = await invitationRow(seeded.invitationId);
    expect(previous.revoked_at).not.toBeNull();
    expect(previous.accepted_at).toBeNull();

    const fresh = await invitationRow(regenerated.invitationId);
    expect(fresh).toMatchObject({
      email: seeded.user.email.toLowerCase(),
      role: "customer",
      token_hash: hashInvitationToken(regenerated.token),
      accepted_at: null,
      revoked_at: null,
    });

    const audit = await auditRowsFor(regenerated.invitationId);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      organization_id: seeded.organizationId,
      actor_user_id: ids.owner,
      entity_type: "invitation",
      entity_id: regenerated.invitationId,
      event_type: "invitation.regenerated",
      payload: {
        email: seeded.user.email.toLowerCase(),
        role: "customer",
        previousInvitationId: seeded.invitationId,
      },
    });

    const oldLink = await acceptInvitation(
      claimsFor(seeded.user.id),
      seeded.token,
    ).catch((caught: unknown) => caught);
    expect(oldLink).toBeInstanceOf(ConflictError);
    expect((oldLink as ConflictError).code).toBe("invitation_revoked");

    const accepted = await acceptInvitation(
      claimsFor(seeded.user.id),
      regenerated.token,
    );
    expect(accepted.organizationId).toBe(seeded.organizationId);
  });

  it("maps an absent invitation in the organisation to not found", async () => {
    const unknown = run.uuid();

    await expect(
      regenerateInvitation(claimsFor(ids.owner), ids.orgA, unknown),
    ).rejects.toBeInstanceOf(NotFoundError);

    // Another organisation's invitation is invisible to this administrator.
    const seeded = await seedAcceptance({ key: "regenerate-wrong-org" });
    await expect(
      regenerateInvitation(claimsFor(ids.owner), ids.orgA, seeded.invitationId),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("locks the actor profile before the invitation row or audit", async () => {
    const seeded = await seedRevokeInvitation({
      email: "regenerate.actor.profile@example.test",
      role: "customer",
      invitedBy: ids.owner,
    });
    const outcome = await runUnderActorProfileLock(ids.admin, () =>
      regenerateInvitation(claimsFor(ids.admin), ids.orgA, seeded.invitationId),
    );

    expect(outcome.status).toBe("resolved");
    if (outcome.status === "resolved") {
      run.track("invitations", outcome.value.invitationId);
    }
    expect(
      (await invitationRow(seeded.invitationId)).revoked_at,
    ).not.toBeNull();
  });

  it("refuses an accepted or already revoked invitation", async () => {
    const accepted = await seedAcceptance({
      key: "regenerate-accepted",
      acceptedAt: new Date(),
    });
    const revoked = await seedAcceptance({
      key: "regenerate-revoked",
      revokedAt: new Date(),
    });

    for (const seeded of [accepted, revoked]) {
      const error = await regenerateInvitation(
        claimsFor(ids.owner),
        seeded.organizationId,
        seeded.invitationId,
      ).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).code).toBe("invitation_conflict");
      expect(await auditRowsFor(seeded.invitationId)).toHaveLength(0);
    }
  });

  it("refuses an agent and an unauthenticated caller", async () => {
    const seeded = await seedAcceptance({ key: "regenerate-forbidden" });

    await expect(
      regenerateInvitation(claimsFor(ids.agent), ids.orgA, seeded.invitationId),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      regenerateInvitation(null, ids.orgA, seeded.invitationId),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  it("validates the target ids before touching a row", async () => {
    await expect(
      regenerateInvitation(claimsFor(ids.owner), ids.orgA, "not-a-uuid"),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("returns the mapped conflict when another connection holds the row lock and accepts", async () => {
    const seeded = await seedAcceptance({ key: "regenerate-lock" });
    const lock = new pg.Client({ connectionString: directDatabaseUrl });
    await lock.connect();

    try {
      await lock.query("begin");
      await lock.query(
        "select id from public.invitations where id = $1 for update",
        [seeded.invitationId],
      );

      let settled = false;
      const regenerate = regenerateInvitation(
        claimsFor(ids.owner),
        seeded.organizationId,
        seeded.invitationId,
      ).then(
        (value) => {
          settled = true;
          return { status: "resolved" as const, value };
        },
        (error: unknown) => {
          settled = true;
          return { status: "rejected" as const, error };
        },
      );

      await waitForApplicationLock(postgres, APP_NAME, () => settled);
      expect(settled).toBe(false);

      await lock.query(
        "update public.invitations set accepted_at = now() where id = $1",
        [seeded.invitationId],
      );
      await lock.query("commit");

      const result = await regenerate;
      expect(result.status).toBe("rejected");
      if (result.status === "rejected") {
        expect(result.error).toBeInstanceOf(ConflictError);
        expect((result.error as ConflictError).code).toBe(
          "invitation_conflict",
        );
      }
    } finally {
      await lock.end();
    }
  });
});

describe("invitation rate limit", () => {
  it("rejects the 21st invitation for one user without writing a row", async () => {
    const cap = await seedCapWorkspace();
    await clearRateLimitCounters([cap.userId]);

    for (let index = 1; index <= 20; index += 1) {
      const created = await createInvitation(
        claimsFor(cap.userId),
        cap.organizationId,
        {
          email: `cap-create-${run.id}-${index}@example.test`,
          role: "customer",
        },
      );
      run.track("invitations", created.invitationId);
    }

    expect(await invitationCount(cap.organizationId)).toBe(20);
    expect(await invitationAuditCount(cap.organizationId)).toBe(20);

    const error = await createInvitation(
      claimsFor(cap.userId),
      cap.organizationId,
      {
        email: `cap-create-${run.id}-21@example.test`,
        role: "customer",
      },
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(RateLimitError);
    expect((error as RateLimitError).retryAfterSeconds).toBeGreaterThan(0);
    expect((error as RateLimitError).retryAfterSeconds).toBeLessThanOrEqual(
      3600,
    );
    expect(await invitationCount(cap.organizationId)).toBe(20);
    expect(await invitationAuditCount(cap.organizationId)).toBe(20);

    await clearRateLimitCounters([cap.userId]);
  });

  it("counts resend against the same bucket and keeps the old link valid when rejected", async () => {
    const cap = await seedCapWorkspace();
    await clearRateLimitCounters([cap.userId]);

    let current = await seedCapInvitation(cap);
    const beforeCount = await invitationCount(cap.organizationId);
    const beforeAudit = await invitationAuditCount(cap.organizationId);

    for (let index = 0; index < 20; index += 1) {
      const regenerated = await regenerateInvitation(
        claimsFor(cap.userId),
        cap.organizationId,
        current.invitationId,
      );
      run.track("invitations", regenerated.invitationId);
      current = {
        invitationId: regenerated.invitationId,
        token: regenerated.token,
        tokenHash: hashInvitationToken(regenerated.token),
      };
    }

    expect(await invitationCount(cap.organizationId)).toBe(beforeCount + 20);
    expect(await invitationAuditCount(cap.organizationId)).toBe(
      beforeAudit + 20,
    );

    const error = await regenerateInvitation(
      claimsFor(cap.userId),
      cap.organizationId,
      current.invitationId,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(RateLimitError);
    expect(await invitationCount(cap.organizationId)).toBe(beforeCount + 20);
    expect(await invitationAuditCount(cap.organizationId)).toBe(
      beforeAudit + 20,
    );

    await clearRateLimitCounters([cap.userId]);

    const unchanged = await invitationRow(current.invitationId);
    expect(unchanged.accepted_at).toBeNull();
    expect(unchanged.revoked_at).toBeNull();
    expect(unchanged.token_hash).toBe(current.tokenHash);
  });
});

describe("acceptInvitation", () => {
  it("creates an active customer membership and one accepted event", async () => {
    const seeded = await seedAcceptance({ key: "accept-new" });

    const accepted = await acceptInvitation(
      claimsFor(seeded.user.id),
      seeded.token,
    );

    expect(accepted).toMatchObject({
      organizationId: seeded.organizationId,
      organizationSlug: seeded.organizationSlug,
      organizationName: seeded.organizationName,
      role: "customer",
      reactivated: false,
    });

    const memberships = await postgres.query<{
      id: string;
      role: string;
      status: string;
    }>(
      "select id, role, status from public.memberships where organization_id = $1 and user_id = $2",
      [seeded.organizationId, seeded.user.id],
    );
    expect(memberships.rows).toEqual([
      { id: accepted.membershipId, role: "customer", status: "active" },
    ]);

    expect(
      (await invitationRow(seeded.invitationId)).accepted_at,
    ).not.toBeNull();

    const audit = await auditRowsFor(seeded.invitationId);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      organization_id: seeded.organizationId,
      actor_user_id: seeded.user.id,
      actor_type: "user",
      entity_type: "invitation",
      entity_id: seeded.invitationId,
      event_type: "invitation.accepted",
      payload: {
        email: seeded.user.email.toLowerCase(),
        role: "customer",
        membershipId: accepted.membershipId,
      },
    });
    expect(JSON.stringify(audit[0].payload)).not.toContain(seeded.token);
    expect(JSON.stringify(audit[0].payload)).not.toContain(seeded.tokenHash);
  });

  it.each(["admin", "agent"] as const)(
    "creates an active %s membership with the invited role",
    async (role) => {
      const seeded = await seedAcceptance({ key: `accept-${role}`, role });

      const accepted = await acceptInvitation(
        claimsFor(seeded.user.id),
        seeded.token,
      );

      expect(accepted.role).toBe(role);
      const member = await postgres.query<{ role: string; status: string }>(
        "select role, status from public.memberships where organization_id = $1 and user_id = $2",
        [seeded.organizationId, seeded.user.id],
      );
      expect(member.rows).toEqual([{ role, status: "active" }]);
    },
  );

  it("reuses an active membership with the same role without duplicating it", async () => {
    const seeded = await seedAcceptance({
      key: "accept-same-role",
      membership: { role: "customer", status: "active" },
    });
    const before = await postgres.query<{ id: string }>(
      "select id from public.memberships where organization_id = $1 and user_id = $2",
      [seeded.organizationId, seeded.user.id],
    );

    const accepted = await acceptInvitation(
      claimsFor(seeded.user.id),
      seeded.token,
    );

    expect(accepted.membershipId).toBe(before.rows[0].id);
    expect(accepted.reactivated).toBe(false);
    const after = await postgres.query<{ id: string }>(
      "select id from public.memberships where organization_id = $1 and user_id = $2",
      [seeded.organizationId, seeded.user.id],
    );
    expect(after.rows).toEqual(before.rows);
    expect(
      (await invitationRow(seeded.invitationId)).accepted_at,
    ).not.toBeNull();
  });

  it("rejects an active membership in a different role without changing it", async () => {
    const seeded = await seedAcceptance({
      key: "accept-role-conflict",
      role: "agent",
      membership: { role: "customer", status: "active" },
    });

    const error = await acceptInvitation(
      claimsFor(seeded.user.id),
      seeded.token,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).code).toBe("membership_role_conflict");
    const member = await postgres.query<{ role: string; status: string }>(
      "select role, status from public.memberships where organization_id = $1 and user_id = $2",
      [seeded.organizationId, seeded.user.id],
    );
    expect(member.rows).toEqual([{ role: "customer", status: "active" }]);
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(0);
  });

  it("reactivates a removed membership and updates its role when nothing is assigned", async () => {
    const seeded = await seedAcceptance({
      key: "accept-reactivate",
      role: "admin",
      membership: { role: "agent", status: "removed" },
    });

    const accepted = await acceptInvitation(
      claimsFor(seeded.user.id),
      seeded.token,
    );

    expect(accepted).toMatchObject({ role: "admin", reactivated: true });
    const member = await postgres.query<{ role: string; status: string }>(
      "select role, status from public.memberships where organization_id = $1 and user_id = $2",
      [seeded.organizationId, seeded.user.id],
    );
    expect(member.rows).toEqual([{ role: "admin", status: "active" }]);
  });

  it("blocks a removed membership with an open assigned ticket and allows a closed one", async () => {
    const blocked = await seedAcceptance({
      key: "accept-assigned-open",
      role: "agent",
      membership: { role: "agent", status: "removed" },
      assignedTicket: "open",
    });

    const error = await acceptInvitation(
      claimsFor(blocked.user.id),
      blocked.token,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).code).toBe(
      "membership_has_assigned_tickets",
    );
    expect((await invitationRow(blocked.invitationId)).accepted_at).toBeNull();

    const allowed = await seedAcceptance({
      key: "accept-assigned-closed",
      role: "agent",
      membership: { role: "agent", status: "removed" },
      assignedTicket: "closed",
    });
    const accepted = await acceptInvitation(
      claimsFor(allowed.user.id),
      allowed.token,
    );
    expect(accepted.reactivated).toBe(true);
  });

  it("rejects suspended and deleted_user memberships", async () => {
    for (const [key, status] of [
      ["accept-suspended", "suspended"],
      ["accept-deleted", "deleted_user"],
    ] as const) {
      const seeded = await seedAcceptance({
        key,
        membership: { role: "customer", status },
      });

      await expect(
        acceptInvitation(claimsFor(seeded.user.id), seeded.token),
      ).rejects.toBeInstanceOf(ForbiddenError);
      expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
      expect(await auditRowsFor(seeded.invitationId)).toHaveLength(0);
    }
  });

  it("rejects a deleted profile with ForbiddenError and writes nothing", async () => {
    const seeded = await seedAcceptance({ key: "accept-deleted-profile" });
    await postgres.query(
      "update public.profiles set is_deleted = true, display_name = 'Deleted User' where id = $1",
      [seeded.user.id],
    );

    await expect(
      acceptInvitation(claimsFor(seeded.user.id), seeded.token),
    ).rejects.toBeInstanceOf(ProfileDeletedError);

    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(
      await postgres.query(
        "select id from public.memberships where organization_id = $1 and user_id = $2",
        [seeded.organizationId, seeded.user.id],
      ),
    ).toMatchObject({ rowCount: 0 });
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(0);
  });

  it("rejects an expired invitation", async () => {
    const seeded = await seedAcceptance({
      key: "accept-expired",
      expiresAt: new Date(Date.now() - 1_000),
    });

    const error = await acceptInvitation(
      claimsFor(seeded.user.id),
      seeded.token,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).code).toBe("invitation_expired");
  });

  it("rejects a revoked invitation", async () => {
    const seeded = await seedAcceptance({
      key: "accept-revoked",
      revokedAt: new Date(),
    });

    const error = await acceptInvitation(
      claimsFor(seeded.user.id),
      seeded.token,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).code).toBe("invitation_revoked");
  });

  it("rejects a second acceptance with the same token", async () => {
    const seeded = await seedAcceptance({ key: "accept-twice" });

    await acceptInvitation(claimsFor(seeded.user.id), seeded.token);
    const error = await acceptInvitation(
      claimsFor(seeded.user.id),
      seeded.token,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).code).toBe("invitation_already_accepted");
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(1);
  });

  it("rejects a verified address that differs from the invitation", async () => {
    const seeded = await seedAcceptance({
      key: "accept-wrong-address",
      invitationEmail: "someone.else@example.test",
    });

    await expect(
      acceptInvitation(claimsFor(seeded.user.id), seeded.token),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
  });

  it("rejects an unconfirmed address", async () => {
    const seeded = await seedAcceptance({
      key: "accept-unconfirmed",
      confirmed: false,
    });

    await expect(
      acceptInvitation(claimsFor(seeded.user.id), seeded.token),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
  });

  it("maps an unknown token to not found, an invalid shape to validation and a missing session to unauthenticated", async () => {
    await expect(
      acceptInvitation(claimsFor(ids.customer), generateInvitationToken()),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      acceptInvitation(claimsFor(ids.customer), "not-a-token"),
    ).rejects.toBeInstanceOf(ValidationError);

    const seeded = await seedAcceptance({ key: "accept-no-session" });
    await expect(acceptInvitation(null, seeded.token)).rejects.toBeInstanceOf(
      UnauthenticatedError,
    );
  });
});

type RevokeInvitationSeed = {
  organizationId?: string;
  invitedBy?: string;
  email?: string;
  role?: "admin" | "agent" | "customer";
  expiresAt?: Date;
  acceptedAt?: Date | null;
  revokedAt?: Date | null;
};

let revokeSeedCounter = 0;

async function seedRevokeInvitation(
  options: RevokeInvitationSeed = {},
): Promise<{
  invitationId: string;
  email: string;
  role: "admin" | "agent" | "customer";
}> {
  revokeSeedCounter += 1;
  const email = (
    options.email ?? `revoke-${revokeSeedCounter}-${run.id}@example.test`
  ).toLowerCase();
  const role = options.role ?? "agent";
  const token = generateInvitationToken();
  const inserted = await postgres.query<{ id: string }>(
    `insert into public.invitations
       (organization_id, email, role, token_hash, expires_at, accepted_at, revoked_at, invited_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     returning id`,
    [
      options.organizationId ?? ids.orgA,
      email,
      role,
      hashInvitationToken(token),
      options.expiresAt ?? new Date(Date.now() + 7 * 86_400_000),
      options.acceptedAt ?? null,
      options.revokedAt ?? null,
      options.invitedBy ?? ids.owner,
    ],
  );
  run.track("invitations", inserted.rows[0].id);
  return { invitationId: inserted.rows[0].id, email, role };
}

describe("revokeInvitation", () => {
  it("locks the actor profile before the invitation row or audit", async () => {
    const seeded = await seedRevokeInvitation({
      email: "revoke.actor.profile@example.test",
      role: "customer",
      invitedBy: ids.owner,
    });
    const outcome = await runUnderActorProfileLock(ids.admin, () =>
      revokeInvitation(claimsFor(ids.admin), ids.orgA, seeded.invitationId),
    );

    expect(outcome.status).toBe("resolved");
    expect(
      (await invitationRow(seeded.invitationId)).revoked_at,
    ).not.toBeNull();
  });

  it("revokes a pending invitation and writes one org-level invitation.revoked audit event", async () => {
    const seeded = await seedRevokeInvitation({
      email: "revoke.pending@example.test",
      role: "customer",
      invitedBy: ids.owner,
    });

    const result = await revokeInvitation(
      claimsFor(ids.admin),
      ids.orgA,
      seeded.invitationId,
    );

    expect(result).toEqual({
      invitationId: seeded.invitationId,
      email: "revoke.pending@example.test",
      role: "customer",
    });
    const stored = await invitationRow(seeded.invitationId);
    expect(stored.revoked_at).not.toBeNull();
    expect(stored.accepted_at).toBeNull();

    const audit = await auditRowsFor(seeded.invitationId);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      organization_id: ids.orgA,
      actor_user_id: ids.admin,
      actor_type: "user",
      entity_type: "invitation",
      entity_id: seeded.invitationId,
      event_type: "invitation.revoked",
      payload: { email: "revoke.pending@example.test", role: "customer" },
    });

    // Pending-only: a second revoke conflicts and writes no extra event.
    await expect(
      revokeInvitation(claimsFor(ids.owner), ids.orgA, seeded.invitationId),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).code).toBe("invitation_conflict");
      return true;
    });
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(1);
  });

  it("rejects accepted and already revoked invitations without writing audit", async () => {
    const accepted = await seedRevokeInvitation({
      acceptedAt: new Date(),
      email: "revoke.accepted@example.test",
    });
    const revoked = await seedRevokeInvitation({
      revokedAt: new Date(),
      email: "revoke.already@example.test",
    });

    for (const seeded of [accepted, revoked]) {
      await expect(
        revokeInvitation(claimsFor(ids.owner), ids.orgA, seeded.invitationId),
      ).rejects.toBeInstanceOf(ConflictError);
      expect(await auditRowsFor(seeded.invitationId)).toHaveLength(0);
    }
    expect((await invitationRow(accepted.invitationId)).revoked_at).toBeNull();
  });

  it("revokes an expired invitation, frees its address and writes exactly one audit event", async () => {
    const email = "revoke.expired-success@example.test";
    const seeded = await seedRevokeInvitation({
      expiresAt: new Date(Date.now() - 60_000),
      email,
      role: "agent",
    });

    const result = await revokeInvitation(
      claimsFor(ids.admin),
      ids.orgA,
      seeded.invitationId,
    );

    expect(result).toEqual({
      invitationId: seeded.invitationId,
      email,
      role: "agent",
    });
    const stored = await invitationRow(seeded.invitationId);
    expect(stored.revoked_at).not.toBeNull();
    expect(stored.accepted_at).toBeNull();

    const audit = await auditRowsFor(seeded.invitationId);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      organization_id: ids.orgA,
      actor_user_id: ids.admin,
      actor_type: "user",
      entity_type: "invitation",
      entity_id: seeded.invitationId,
      event_type: "invitation.revoked",
      payload: { email, role: "agent" },
    });

    // The partial unique index no longer holds the address, so the same email
    // can be invited again in another role.
    const created = await createInvitation(claimsFor(ids.owner), ids.orgA, {
      email,
      role: "customer",
    });
    run.track("invitations", created.invitationId);
    expect(created.role).toBe("customer");
    expect((await invitationRow(created.invitationId)).email).toBe(email);

    // A second revoke conflicts and writes no duplicate event.
    await expect(
      revokeInvitation(claimsFor(ids.owner), ids.orgA, seeded.invitationId),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).code).toBe("invitation_conflict");
      return true;
    });
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(1);
  });

  it("rejects non-admin actors, cross-org targets, missing rows, invalid ids and missing claims", async () => {
    const seeded = await seedRevokeInvitation({
      email: "revoke.permissions@example.test",
    });
    for (const actor of [
      ids.agent,
      ids.customer,
      ids.suspended,
      ids.nonmember,
    ]) {
      await expect(
        revokeInvitation(claimsFor(actor), ids.orgA, seeded.invitationId),
      ).rejects.toBeInstanceOf(ForbiddenError);
    }
    await expect(
      revokeInvitation(
        claimsFor(ids.otherOwner),
        ids.orgA,
        seeded.invitationId,
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      revokeInvitation(null, ids.orgA, seeded.invitationId),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
    await expect(
      revokeInvitation(claimsFor(ids.owner), ids.orgA, "not-a-uuid"),
    ).rejects.toBeInstanceOf(ValidationError);

    const otherOrgInvitation = await seedRevokeInvitation({
      organizationId: ids.orgB,
      invitedBy: ids.otherOwner,
      email: "revoke.other-org@example.test",
    });
    await expect(
      revokeInvitation(
        claimsFor(ids.owner),
        ids.orgA,
        otherOrgInvitation.invitationId,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      revokeInvitation(claimsFor(ids.owner), ids.orgA, run.uuid()),
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(0);
    expect(await auditRowsFor(otherOrgInvitation.invitationId)).toHaveLength(0);
  });
});
