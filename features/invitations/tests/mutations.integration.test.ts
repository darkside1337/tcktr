import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import {
  createConfirmedAuthUser,
  createUnconfirmedAuthUser,
  deleteAuthUser,
  type TestAuthUser,
} from "../../../tests/support/auth-users";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from "../../../lib/observability/errors";
import { generateInvitationToken, hashInvitationToken } from "../domain/token";
import {
  acceptInvitation,
  createInvitation,
  regenerateInvitation,
} from "../mutations";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const RUN_ID = randomUUID().replace(/-/g, "").slice(0, 10);

const ids = {
  owner: "97000000-0000-4000-8000-000000000001",
  admin: "97000000-0000-4000-8000-000000000002",
  agent: "97000000-0000-4000-8000-000000000003",
  customer: "97000000-0000-4000-8000-000000000004",
  suspended: "97000000-0000-4000-8000-000000000005",
  nonmember: "97000000-0000-4000-8000-000000000006",
  otherOwner: "97000000-0000-4000-8000-000000000007",
  orgA: "9a700000-0000-4000-8000-000000000001",
  orgB: "9a700000-0000-4000-8000-000000000002",
} as const;

const fixtureProfiles = [
  ids.owner,
  ids.admin,
  ids.agent,
  ids.customer,
  ids.suspended,
  ids.nonmember,
  ids.otherOwner,
] as const;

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

async function seedAcceptance(
  options: AcceptanceSeedOptions,
): Promise<SeededAcceptance> {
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

  slugCounter += 1;
  const slug = `p2-accept-${RUN_ID}-${slugCounter}`;
  const organization = await postgres.query<{ id: string; name: string }>(
    "insert into public.organizations (name, slug) values ($1, $2) returning id, name",
    [`Acceptance ${slug}`, slug],
  );
  const organizationId = organization.rows[0].id;
  const organizationName = organization.rows[0].name;
  createdOrganizationIds.add(organizationId);
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, organizationId],
  );
  // The inviter needs an active administrator membership for regenerate.
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [organizationId, ids.owner],
  );
  // The ticket trigger needs a real customer; this row never belongs to the
  // accepting user.
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'customer', 'active')`,
    [organizationId, ids.customer],
  );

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

  if (options.membership) {
    await postgres.query(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, $3, $4)`,
      [
        organizationId,
        user.id,
        options.membership.role,
        options.assignedTicket ? "active" : options.membership.status,
      ],
    );
  }

  if (options.assignedTicket) {
    await postgres.query(
      `insert into public.tickets
         (organization_id, number, customer_user_id, assignee_user_id, subject, status, priority)
       values ($1, 1, $2, $3, 'Assigned ticket', $4, 'normal')`,
      [
        organizationId,
        ids.customer,
        user.id,
        options.assignedTicket === "closed" ? "closed" : "open",
      ],
    );
    // The membership existed while the ticket was created; removal is what P-3
    // sees, matching the real unassignment flow.
    if (options.membership) {
      await postgres.query(
        `update public.memberships set status = $3
          where organization_id = $1 and user_id = $2`,
        [organizationId, user.id, options.membership.status],
      );
    }
  }

  return {
    token,
    tokenHash,
    invitationId: invitation.rows[0].id,
    organizationId,
    organizationSlug: slug,
    organizationName,
    user,
  };
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  await postgres.query(
    `insert into public.profiles (id, display_name)
     select unnest($1::uuid[]), 'Invitation Fixture'`,
    [[...fixtureProfiles]],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Invitation Org A', 'p2-invitation-org-a'),
       ($2, 'Invitation Org B', 'p2-invitation-org-b')`,
    [ids.orgA, ids.orgB],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ('p2-invitation-org-a', $1),
       ('p2-invitation-org-b', $2)`,
    [ids.orgA, ids.orgB],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $3, 'owner', 'active'),
       ($1, $4, 'admin', 'active'),
       ($1, $5, 'agent', 'active'),
       ($1, $6, 'customer', 'active'),
       ($1, $7, 'admin', 'suspended'),
       ($2, $8, 'owner', 'active')`,
    [
      ids.orgA,
      ids.orgB,
      ids.owner,
      ids.admin,
      ids.agent,
      ids.customer,
      ids.suspended,
      ids.otherOwner,
    ],
  );
});

afterAll(async () => {
  const organizationIds = [ids.orgA, ids.orgB, ...createdOrganizationIds];
  const profileIds = [...fixtureProfiles, ...seededProfileIds];

  await postgres.query(
    "alter table public.audit_events disable trigger audit_events_append_only",
  );
  try {
    await postgres.query(
      "delete from public.audit_events where organization_id = any($1::uuid[])",
      [organizationIds],
    );
  } finally {
    await postgres.query(
      "alter table public.audit_events enable trigger audit_events_append_only",
    );
  }
  await postgres.query(
    "delete from public.tickets where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    "delete from public.invitations where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    "delete from public.memberships where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    "delete from public.organization_slugs where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    "delete from public.organizations where id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    "delete from public.profiles where id = any($1::uuid[])",
    [profileIds],
  );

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
