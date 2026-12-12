import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
} from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import {
  createConfirmedAuthUser,
  createUnconfirmedAuthUser,
  deleteAuthUser,
  type TestAuthUser,
} from "../../../tests/support/auth-users";
import { deleteRunOwnedRows } from "../../../tests/support/cleanup";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
} from "../../../lib/observability/errors";
import { generateInvitationToken, hashInvitationToken } from "../domain/token";
import {
  acceptInvitation,
  createInvitation,
  regenerateInvitation,
} from "../mutations";
import {
  fixtureProfileIds,
  invitationWorkspaceIds,
  seedInvitationWorkspace,
} from "./support/workspace";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const RUN_ID = randomUUID().replace(/-/g, "").slice(0, 10);

const ids = invitationWorkspaceIds({
  users: "97000000",
  organizations: "9a700000",
});

const fixtureProfiles = fixtureProfileIds(ids);

// Dedicated owner and organisation for the per-user cap cases. They never
// share a counter with the identity or acceptance fixtures above.
const capUser = randomUUID();
const capOrganization = randomUUID();
const capOrganizationSlug = `p2-invitation-cap-${RUN_ID}`;

let postgres: pg.Client;
let slugCounter = 0;
const createdOrganizationIds = new Set<string>();
const seededProfileIds = new Set<string>();
const authUserIds = new Set<string>();

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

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

async function seedCapInvitation(): Promise<{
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
    [capOrganization, `cap-resend-${RUN_ID}@example.test`, tokenHash, capUser],
  );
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
      ? await createUnconfirmedAuthUser(RUN_ID, options.key)
      : await createConfirmedAuthUser(RUN_ID, options.key);
  authUserIds.add(user.id);
  seededProfileIds.add(user.id);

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
  slugCounter += 1;
  const slug = `p2-accept-${RUN_ID}-${slugCounter}`;
  const organization = await postgres.query<{ id: string; name: string }>(
    "insert into public.organizations (name, slug) values ($1, $2) returning id, name",
    [`Acceptance ${slug}`, slug],
  );
  const id = organization.rows[0].id;
  createdOrganizationIds.add(id);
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
    await postgres.query(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, $3, 'active')`,
      [organizationId, assigneeUserId, membership.role],
    );
  }
  await postgres.query(
    `insert into public.tickets
       (organization_id, number, customer_user_id, assignee_user_id, subject, status, priority)
     values ($1, 1, $2, $3, 'Assigned ticket', $4, 'normal')`,
    [organizationId, ids.customer, assigneeUserId, status],
  );
  if (membership) {
    // The membership existed while the ticket was created; removal is what P-3
    // sees, matching the real unassignment flow.
    await postgres.query(
      `update public.memberships set status = $3
        where organization_id = $1 and user_id = $2`,
      [organizationId, assigneeUserId, membership.status],
    );
  }
}

async function seedAcceptance(
  options: AcceptanceSeedOptions,
): Promise<SeededAcceptance> {
  const user = await seedAcceptanceUser(options);
  const organization = await seedOrganization();

  // The inviter needs an active administrator membership for regenerate.
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [organization.id, ids.owner],
  );
  // The ticket trigger needs a real customer; this row never belongs to the
  // accepting user.
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'customer', 'active')`,
    [organization.id, ids.customer],
  );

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
    await postgres.query(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, $3, $4)`,
      [
        organization.id,
        user.id,
        options.membership.role,
        options.membership.status,
      ],
    );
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
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  await seedInvitationWorkspace(postgres, ids, {
    profileDisplayName: "Invitation Fixture",
    organizationNames: ["Invitation Org A", "Invitation Org B"],
    organizationSlugs: ["p2-invitation-org-a", "p2-invitation-org-b"],
  });

  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, $2)",
    [capUser, "Invitation Cap Owner"],
  );
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [capOrganization, "Invitation Cap Org", capOrganizationSlug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [capOrganizationSlug, capOrganization],
  );
  await postgres.query(
    "insert into public.memberships (organization_id, user_id, role, status) values ($1, $2, 'owner', 'active')",
    [capOrganization, capUser],
  );
  createdOrganizationIds.add(capOrganization);
  seededProfileIds.add(capUser);

  await clearRateLimitCounters([...fixtureProfiles, capUser]);
});

afterAll(async () => {
  await clearRateLimitCounters([...fixtureProfiles, ...seededProfileIds]);

  await deleteRunOwnedRows(postgres, {
    organizationIds: [ids.orgA, ids.orgB, ...createdOrganizationIds],
    userIds: [...fixtureProfiles, ...seededProfileIds],
  });

  for (const id of authUserIds) {
    await deleteAuthUser(id);
  }

  await postgres?.end();
  await getPool().end();
});

describe("createInvitation", () => {
  it("creates a pending invitation with a hash of the returned token and one created event", async () => {
    const email = "new.person@example.test";

    const created = await createInvitation(claimsFor(ids.owner), ids.orgA, {
      email,
      role: "customer",
    });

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

  it("lets an active admin create and keeps exactly one pending row per address", async () => {
    const email = "admin-created@example.test";
    const created = await createInvitation(claimsFor(ids.admin), ids.orgA, {
      email,
      role: "agent",
    });

    expect(created.role).toBe("agent");
    expect((await invitationRow(created.invitationId)).role).toBe("agent");

    const before = await invitationCount(ids.orgA);
    const error = await createInvitation(claimsFor(ids.owner), ids.orgA, {
      email,
      role: "customer",
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).message).toBe("email");
    expect(await invitationCount(ids.orgA)).toBe(before);
  });

  it("normalizes the address before storing and comparing it", async () => {
    const created = await createInvitation(claimsFor(ids.owner), ids.orgA, {
      email: "  Grace.Tan@Northwind.CO ",
      role: "customer",
    });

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
    expect((oldLink as ConflictError).message).toBe("invitation_revoked");

    const accepted = await acceptInvitation(
      claimsFor(seeded.user.id),
      regenerated.token,
    );
    expect(accepted.organizationId).toBe(seeded.organizationId);
  });

  it("maps an absent invitation in the organisation to not found", async () => {
    const unknown = "9a800000-0000-4000-8000-000000000001";

    await expect(
      regenerateInvitation(claimsFor(ids.owner), ids.orgA, unknown),
    ).rejects.toBeInstanceOf(NotFoundError);

    // Another organisation's invitation is invisible to this administrator.
    const seeded = await seedAcceptance({ key: "regenerate-wrong-org" });
    await expect(
      regenerateInvitation(claimsFor(ids.owner), ids.orgA, seeded.invitationId),
    ).rejects.toBeInstanceOf(NotFoundError);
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
      expect((error as ConflictError).message).toBe("invitation");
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

      const settled = regenerateInvitation(
        claimsFor(ids.owner),
        seeded.organizationId,
        seeded.invitationId,
      ).then(
        (value) => ({ status: "resolved" as const, value }),
        (error: unknown) => ({ status: "rejected" as const, error }),
      );

      const notYet = Symbol("not-yet");
      const raced = await Promise.race([
        settled,
        new Promise((resolve) => setTimeout(() => resolve(notYet), 300)),
      ]);
      expect(raced).toBe(notYet);

      await lock.query(
        "update public.invitations set accepted_at = now() where id = $1",
        [seeded.invitationId],
      );
      await lock.query("commit");

      const result = await settled;
      expect(result.status).toBe("rejected");
      if (result.status === "rejected") {
        expect(result.error).toBeInstanceOf(ConflictError);
        expect((result.error as ConflictError).message).toBe("invitation");
      }
    } finally {
      await lock.end();
    }
  });
});

describe("invitation rate limit", () => {
  beforeEach(async () => {
    await clearRateLimitCounters([capUser]);
  });

  afterEach(async () => {
    await clearRateLimitCounters([capUser]);
  });

  it("rejects the 21st invitation for one user without writing a row", async () => {
    for (let index = 1; index <= 20; index += 1) {
      await createInvitation(claimsFor(capUser), capOrganization, {
        email: `cap-create-${RUN_ID}-${index}@example.test`,
        role: "customer",
      });
    }

    expect(await invitationCount(capOrganization)).toBe(20);
    expect(await invitationAuditCount(capOrganization)).toBe(20);

    const error = await createInvitation(claimsFor(capUser), capOrganization, {
      email: `cap-create-${RUN_ID}-21@example.test`,
      role: "customer",
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(RateLimitError);
    expect((error as RateLimitError).retryAfterSeconds).toBeGreaterThan(0);
    expect((error as RateLimitError).retryAfterSeconds).toBeLessThanOrEqual(
      3600,
    );
    expect(await invitationCount(capOrganization)).toBe(20);
    expect(await invitationAuditCount(capOrganization)).toBe(20);
  });

  it("counts resend against the same bucket and keeps the old link valid when rejected", async () => {
    let current = await seedCapInvitation();
    const beforeCount = await invitationCount(capOrganization);
    const beforeAudit = await invitationAuditCount(capOrganization);

    for (let index = 0; index < 20; index += 1) {
      const regenerated = await regenerateInvitation(
        claimsFor(capUser),
        capOrganization,
        current.invitationId,
      );
      current = {
        invitationId: regenerated.invitationId,
        token: regenerated.token,
        tokenHash: hashInvitationToken(regenerated.token),
      };
    }

    expect(await invitationCount(capOrganization)).toBe(beforeCount + 20);
    expect(await invitationAuditCount(capOrganization)).toBe(beforeAudit + 20);

    const error = await regenerateInvitation(
      claimsFor(capUser),
      capOrganization,
      current.invitationId,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(RateLimitError);
    expect(await invitationCount(capOrganization)).toBe(beforeCount + 20);
    expect(await invitationAuditCount(capOrganization)).toBe(beforeAudit + 20);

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
    expect((error as ConflictError).message).toBe("membership_role_conflict");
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
    expect((error as ConflictError).message).toBe(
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
    expect((error as ConflictError).message).toBe("invitation_expired");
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
    expect((error as ConflictError).message).toBe("invitation_revoked");
  });

  it("rejects a second acceptance with the same token", async () => {
    const seeded = await seedAcceptance({ key: "accept-twice" });

    await acceptInvitation(claimsFor(seeded.user.id), seeded.token);
    const error = await acceptInvitation(
      claimsFor(seeded.user.id),
      seeded.token,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).message).toBe(
      "invitation_already_accepted",
    );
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
