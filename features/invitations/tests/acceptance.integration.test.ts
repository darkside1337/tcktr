import { createHash, randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../../lib/db/with-user-transaction";
import {
  createConfirmedAuthUser,
  createUnconfirmedAuthUser,
  deleteAuthUser,
  type TestAuthUser,
} from "../../../tests/support/auth-users";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const RUN_ID = randomUUID().replace(/-/g, "").slice(0, 10);
const INVITER_ID = "96000000-0000-4000-8000-000000000001";
const CUSTOMER_ID = "96000000-0000-4000-8000-000000000002";

type InvitationRole = "admin" | "agent" | "customer";

type AcceptRow = {
  organization_id: string;
  organization_slug: string;
  organization_name: string;
  role: string;
  membership_id: string;
  reactivated: boolean;
};

type InvitationSeed = {
  key: string;
  role?: InvitationRole;
  confirmed?: boolean;
  invitationEmail?: string;
  expiresAt?: Date;
  acceptedAt?: Date | null;
  revokedAt?: Date | null;
  membership?: { role: string; status: string } | null;
};

type SeededInvitation = {
  token: string;
  tokenHash: string;
  invitationId: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  user: TestAuthUser;
};

type PreviewRow = {
  invitation_id: string;
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  email: string;
  role: string;
  expires_at: Date;
  accepted_at: Date | null;
  revoked_at: Date | null;
};

let postgres: pg.Client;
let slugCounter = 0;
const organizationIds = new Set<string>();
const profileIds = new Set<string>();
const authUserIds = new Set<string>();

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

// Drizzle wraps driver failures, so the SQLSTATE lives on the cause chain.
function postgresError(error: unknown): { code?: string; message: string } {
  const messages: string[] = [];
  let code: string | undefined;
  let current: unknown = error;

  for (let depth = 0; depth < 6 && current; depth += 1) {
    if (typeof current === "object" && current !== null) {
      const record = current as { code?: unknown; message?: unknown };
      if (code === undefined && typeof record.code === "string") {
        code = record.code;
      }
      if (typeof record.message === "string") {
        messages.push(record.message);
      }
      current = (current as Error).cause;
    } else {
      break;
    }
  }

  return { code, message: messages.join(" | ") };
}

async function seedOrganization(label: string) {
  slugCounter += 1;
  const slug = `e2e-${RUN_ID}-${slugCounter}-${label}`;
  const name = `Org ${RUN_ID} ${slugCounter}`;
  const inserted = await postgres.query<{ id: string }>(
    "insert into public.organizations (name, slug) values ($1, $2) returning id",
    [name, slug],
  );
  const id = inserted.rows[0].id;
  organizationIds.add(id);
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, id],
  );
  return { id, name, slug };
}

async function seedInvitation(seed: InvitationSeed): Promise<SeededInvitation> {
  const user =
    seed.confirmed === false
      ? await createUnconfirmedAuthUser(RUN_ID, seed.key)
      : await createConfirmedAuthUser(RUN_ID, seed.key);
  authUserIds.add(user.id);
  profileIds.add(user.id);

  // P-3 reads the verified address from Auth and the membership FK needs the
  // profile. A missing profile is a fixture bug (23503), not the intended red.
  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, $2)",
    [user.id, seed.key],
  );

  const organization = await seedOrganization(seed.key);
  const token = randomBytes(32).toString("base64url");
  const tokenHash = sha256Hex(token);
  const invitationEmail = (seed.invitationEmail ?? user.email).toLowerCase();
  const expiresAt = seed.expiresAt ?? new Date(Date.now() + 7 * 86_400_000);

  const inserted = await postgres.query<{ id: string }>(
    `insert into public.invitations
       (organization_id, email, role, token_hash, expires_at, accepted_at, revoked_at, invited_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     returning id`,
    [
      organization.id,
      invitationEmail,
      seed.role ?? "customer",
      tokenHash,
      expiresAt,
      seed.acceptedAt ?? null,
      seed.revokedAt ?? null,
      INVITER_ID,
    ],
  );

  if (seed.membership) {
    await postgres.query(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, $3, $4)`,
      [organization.id, user.id, seed.membership.role, seed.membership.status],
    );
  }

  return {
    token,
    tokenHash,
    invitationId: inserted.rows[0].id,
    organizationId: organization.id,
    organizationName: organization.name,
    organizationSlug: organization.slug,
    user,
  };
}

function callAccept(tokenHash: string, sub: string | null) {
  return withUserTransaction(sub ? claimsFor(sub) : null, async (tx) =>
    tx.execute<AcceptRow>(
      sql`select * from private.accept_invitation(${tokenHash})`,
      "objects",
    ),
  );
}

function callPreview(tokenHash: string) {
  return withUserTransaction(null, async (tx) =>
    tx.execute<PreviewRow>(
      sql`select * from private.preview_invitation(${tokenHash})`,
      "objects",
    ),
  );
}

// Runs one statement as a bare Supabase role with no domain grants.
async function runAsRole(
  role: "anon" | "authenticated",
  text: string,
  values: unknown[],
) {
  await postgres.query("begin");
  try {
    await postgres.query(`set local role ${role}`);
    return await postgres.query(text, values);
  } finally {
    await postgres.query("rollback");
  }
}

async function auditRowsFor(invitationId: string) {
  const result = await postgres.query<{
    actor_user_id: string;
    actor_type: string;
    entity_type: string;
    entity_id: string;
    event_type: string;
    payload: Record<string, unknown>;
  }>(
    `select actor_user_id, actor_type, entity_type, entity_id, event_type, payload
       from public.audit_events where entity_id = $1`,
    [invitationId],
  );
  return result.rows;
}

// A non-closed assigned ticket blocks reactivation of a removed member. The
// ticket insert needs an active assignee and an active customer member, so seed
// it before flipping the membership to removed.
async function seedAssignedTicket(
  organizationId: string,
  assigneeUserId: string,
  status: "open" | "closed",
) {
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'customer', 'active')`,
    [organizationId, CUSTOMER_ID],
  );
  await postgres.query(
    `insert into public.tickets
       (organization_id, number, customer_user_id, assignee_user_id, subject, status, priority)
     values ($1, 1, $2, $3, 'Assigned ticket', $4, 'normal')`,
    [organizationId, CUSTOMER_ID, assigneeUserId, status],
  );
}

async function membershipRows(organizationId: string, userId: string) {
  const result = await postgres.query<{
    id: string;
    role: string;
    status: string;
  }>(
    `select id, role, status from public.memberships
      where organization_id = $1 and user_id = $2`,
    [organizationId, userId],
  );
  return result.rows;
}

async function invitationRow(invitationId: string) {
  const result = await postgres.query<{
    accepted_at: Date | null;
    revoked_at: Date | null;
  }>("select accepted_at, revoked_at from public.invitations where id = $1", [
    invitationId,
  ]);
  return result.rows[0];
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  profileIds.add(INVITER_ID);
  profileIds.add(CUSTOMER_ID);
  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Inviter'),
       ($2, 'Assigned Customer')`,
    [INVITER_ID, CUSTOMER_ID],
  );
});

afterAll(async () => {
  const organizations = [...organizationIds];
  const profiles = [...profileIds];

  if (organizations.length > 0) {
    await postgres.query(
      "alter table public.audit_events disable trigger audit_events_append_only",
    );
    try {
      await postgres.query(
        "delete from public.audit_events where organization_id = any($1::uuid[])",
        [organizations],
      );
    } finally {
      await postgres.query(
        "alter table public.audit_events enable trigger audit_events_append_only",
      );
    }
    await postgres.query(
      "delete from public.tickets where organization_id = any($1::uuid[])",
      [organizations],
    );
    await postgres.query(
      "delete from public.invitations where organization_id = any($1::uuid[])",
      [organizations],
    );
    await postgres.query(
      "delete from public.memberships where organization_id = any($1::uuid[])",
      [organizations],
    );
    await postgres.query(
      "delete from public.organization_slugs where organization_id = any($1::uuid[])",
      [organizations],
    );
    await postgres.query(
      "delete from public.organizations where id = any($1::uuid[])",
      [organizations],
    );
  }

  await postgres.query(
    "delete from public.profiles where id = any($1::uuid[])",
    [profiles],
  );

  for (const id of authUserIds) {
    await deleteAuthUser(id);
  }

  await postgres?.end();
  await getPool().end();
});

describe("private.accept_invitation", () => {
  it("accepts a pending invitation for a confirmed matching user", async () => {
    const seeded = await seedInvitation({ key: "accepted" });

    const rows = await callAccept(seeded.tokenHash, seeded.user.id);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      organization_id: seeded.organizationId,
      organization_slug: seeded.organizationSlug,
      organization_name: seeded.organizationName,
      role: "customer",
      reactivated: false,
    });

    const memberships = await membershipRows(
      seeded.organizationId,
      seeded.user.id,
    );
    expect(memberships).toHaveLength(1);
    expect(memberships[0]).toMatchObject({
      role: "customer",
      status: "active",
    });
    expect(memberships[0].id).toBe(rows[0].membership_id);

    const invitation = await invitationRow(seeded.invitationId);
    expect(invitation.accepted_at).not.toBeNull();

    const audits = await auditRowsFor(seeded.invitationId);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actor_user_id: seeded.user.id,
      actor_type: "user",
      entity_type: "invitation",
      entity_id: seeded.invitationId,
      event_type: "invitation.accepted",
      payload: {
        email: seeded.user.email,
        role: "customer",
        membershipId: rows[0].membership_id,
      },
    });
    expect(JSON.stringify(audits[0].payload)).not.toContain(seeded.token);
    expect(JSON.stringify(audits[0].payload)).not.toContain(seeded.tokenHash);
  });
});

describe("private.preview_invitation", () => {
  it("returns the invitation facts for a pending token without a membership", async () => {
    const seeded = await seedInvitation({ key: "preview-pending" });

    const rows = await callPreview(seeded.tokenHash);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      invitation_id: seeded.invitationId,
      organization_id: seeded.organizationId,
      organization_name: seeded.organizationName,
      organization_slug: seeded.organizationSlug,
      email: seeded.user.email,
      role: "customer",
    });
    expect(rows[0].accepted_at).toBeNull();
    expect(rows[0].revoked_at).toBeNull();
    expect(new Date(rows[0].expires_at).getTime()).toBeGreaterThan(Date.now());
  });

  it("returns zero rows for an unknown token", async () => {
    const rows = await callPreview(sha256Hex("not-an-invitation"));
    expect(rows).toEqual([]);
  });

  it("returns facts and the state timestamps for expired, revoked and accepted invitations", async () => {
    const expiredAt = new Date(Date.now() - 60_000);
    const revokedAt = new Date(Date.now() - 30_000);
    const acceptedAt = new Date(Date.now() - 20_000);

    const expired = await seedInvitation({
      key: "preview-expired",
      expiresAt: expiredAt,
    });
    const revoked = await seedInvitation({
      key: "preview-revoked",
      revokedAt,
    });
    const accepted = await seedInvitation({
      key: "preview-accepted",
      acceptedAt,
    });

    const expiredRows = await callPreview(expired.tokenHash);
    expect(expiredRows).toHaveLength(1);
    expect(new Date(expiredRows[0].expires_at).getTime()).toBe(
      expiredAt.getTime(),
    );
    expect(expiredRows[0].accepted_at).toBeNull();
    expect(expiredRows[0].revoked_at).toBeNull();

    const revokedRows = await callPreview(revoked.tokenHash);
    expect(revokedRows).toHaveLength(1);
    expect(new Date(revokedRows[0].revoked_at as Date).getTime()).toBe(
      revokedAt.getTime(),
    );
    expect(revokedRows[0].accepted_at).toBeNull();

    const acceptedRows = await callPreview(accepted.tokenHash);
    expect(acceptedRows).toHaveLength(1);
    expect(new Date(acceptedRows[0].accepted_at as Date).getTime()).toBe(
      acceptedAt.getTime(),
    );
    expect(acceptedRows[0].revoked_at).toBeNull();
  });
});

describe("private.accept_invitation rejections", () => {
  it("rejects a second acceptance and keeps one membership and one audit event", async () => {
    const seeded = await seedInvitation({ key: "single-use" });

    await callAccept(seeded.tokenHash, seeded.user.id);
    const error = await callAccept(seeded.tokenHash, seeded.user.id).catch(
      (caught: unknown) => caught,
    );

    expect(postgresError(error).code).toBe("23514");
    expect(postgresError(error).message).toContain(
      "invitation_already_accepted",
    );
    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(1);
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(1);
  });

  it("rejects an unknown token with P0002 before reading identity", async () => {
    const error = await callAccept(
      sha256Hex("unknown-token"),
      randomUUID(),
    ).catch((caught: unknown) => caught);

    expect(postgresError(error).code).toBe("P0002");
  });

  it("rejects an expired invitation and changes nothing", async () => {
    const seeded = await seedInvitation({
      key: "expired",
      expiresAt: new Date(Date.now() - 1_000),
    });

    const error = await callAccept(seeded.tokenHash, seeded.user.id).catch(
      (caught: unknown) => caught,
    );

    expect(postgresError(error).code).toBe("23514");
    expect(postgresError(error).message).toContain("invitation_expired");
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(0);
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(0);
  });

  it("rejects a revoked invitation and changes nothing", async () => {
    const seeded = await seedInvitation({
      key: "revoked",
      revokedAt: new Date(),
    });

    const error = await callAccept(seeded.tokenHash, seeded.user.id).catch(
      (caught: unknown) => caught,
    );

    expect(postgresError(error).code).toBe("23514");
    expect(postgresError(error).message).toContain("invitation_revoked");
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(0);
  });

  it("rejects an already accepted invitation", async () => {
    const seeded = await seedInvitation({
      key: "already-accepted",
      acceptedAt: new Date(),
    });

    const error = await callAccept(seeded.tokenHash, seeded.user.id).catch(
      (caught: unknown) => caught,
    );

    expect(postgresError(error).code).toBe("23514");
    expect(postgresError(error).message).toContain(
      "invitation_already_accepted",
    );
    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(0);
  });

  it("rejects a verified address that does not match the invitation", async () => {
    const seeded = await seedInvitation({
      key: "wrong-address",
      invitationEmail: "someone-else@example.test",
    });

    const error = await callAccept(seeded.tokenHash, seeded.user.id).catch(
      (caught: unknown) => caught,
    );

    expect(postgresError(error).code).toBe("42501");
    expect(postgresError(error).message).toContain("email_mismatch");
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(0);
  });

  it("rejects an unconfirmed address", async () => {
    const seeded = await seedInvitation({
      key: "unconfirmed",
      confirmed: false,
    });

    const error = await callAccept(seeded.tokenHash, seeded.user.id).catch(
      (caught: unknown) => caught,
    );

    expect(postgresError(error).code).toBe("42501");
    expect(postgresError(error).message).toContain("email_not_verified");
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(0);
  });

  it("rejects an active membership with a different role without changing it", async () => {
    const seeded = await seedInvitation({
      key: "role-conflict",
      role: "agent",
      membership: { role: "customer", status: "active" },
    });
    const before = await membershipRows(seeded.organizationId, seeded.user.id);

    const error = await callAccept(seeded.tokenHash, seeded.user.id).catch(
      (caught: unknown) => caught,
    );

    expect(postgresError(error).code).toBe("23514");
    expect(postgresError(error).message).toContain("membership_role_conflict");
    expect(await membershipRows(seeded.organizationId, seeded.user.id)).toEqual(
      before,
    );
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
  });

  it("rejects a suspended membership", async () => {
    const seeded = await seedInvitation({
      key: "suspended",
      membership: { role: "agent", status: "suspended" },
    });

    const error = await callAccept(seeded.tokenHash, seeded.user.id).catch(
      (caught: unknown) => caught,
    );

    expect(postgresError(error).code).toBe("42501");
    expect(postgresError(error).message).toContain("membership_not_active");
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
  });

  it("rejects a deleted_user membership", async () => {
    const seeded = await seedInvitation({
      key: "deleted-user",
      membership: { role: "customer", status: "deleted_user" },
    });

    const error = await callAccept(seeded.tokenHash, seeded.user.id).catch(
      (caught: unknown) => caught,
    );

    expect(postgresError(error).code).toBe("42501");
    expect(postgresError(error).message).toContain("membership_not_active");
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
  });

  it("rejects an unauthenticated caller with 28000", async () => {
    const seeded = await seedInvitation({ key: "unauthenticated" });

    const error = await callAccept(seeded.tokenHash, null).catch(
      (caught: unknown) => caught,
    );

    expect(postgresError(error).code).toBe("28000");
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(0);
  });
});

describe("private.accept_invitation membership matrix", () => {
  it("reuses an active membership with the same role without duplicating it", async () => {
    const seeded = await seedInvitation({
      key: "same-role",
      role: "customer",
      membership: { role: "customer", status: "active" },
    });
    const before = await membershipRows(seeded.organizationId, seeded.user.id);

    const rows = await callAccept(seeded.tokenHash, seeded.user.id);

    expect(rows[0]).toMatchObject({
      role: "customer",
      reactivated: false,
      membership_id: before[0].id,
    });
    expect(await membershipRows(seeded.organizationId, seeded.user.id)).toEqual(
      before,
    );
    expect(
      (await invitationRow(seeded.invitationId)).accepted_at,
    ).not.toBeNull();
  });

  it("reactivates a removed membership and updates its role when no live assignments remain", async () => {
    const seeded = await seedInvitation({
      key: "removed-closed-ticket",
      role: "admin",
      membership: { role: "agent", status: "active" },
    });
    // A closed ticket is assigned to the member before removal; it must not
    // block reactivation.
    await seedAssignedTicket(seeded.organizationId, seeded.user.id, "closed");
    await postgres.query(
      `update public.memberships set status = 'removed'
        where organization_id = $1 and user_id = $2`,
      [seeded.organizationId, seeded.user.id],
    );

    const rows = await callAccept(seeded.tokenHash, seeded.user.id);

    expect(rows[0]).toMatchObject({ role: "admin", reactivated: true });
    const memberships = await membershipRows(
      seeded.organizationId,
      seeded.user.id,
    );
    expect(memberships).toHaveLength(1);
    expect(memberships[0]).toMatchObject({ role: "admin", status: "active" });
    expect(
      (await invitationRow(seeded.invitationId)).accepted_at,
    ).not.toBeNull();
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(1);
  });

  it("rejects a removed membership with a non-closed assigned ticket and changes nothing", async () => {
    const seeded = await seedInvitation({
      key: "removed-live-ticket",
      role: "agent",
      membership: { role: "agent", status: "active" },
    });
    await seedAssignedTicket(seeded.organizationId, seeded.user.id, "open");
    await postgres.query(
      `update public.memberships set status = 'removed'
        where organization_id = $1 and user_id = $2`,
      [seeded.organizationId, seeded.user.id],
    );
    const membershipsBefore = await membershipRows(
      seeded.organizationId,
      seeded.user.id,
    );

    const error = await callAccept(seeded.tokenHash, seeded.user.id).catch(
      (caught: unknown) => caught,
    );

    expect(postgresError(error).code).toBe("23514");
    expect(postgresError(error).message).toContain(
      "membership_has_assigned_tickets",
    );
    expect(await membershipRows(seeded.organizationId, seeded.user.id)).toEqual(
      membershipsBefore,
    );
    expect(membershipsBefore[0]).toMatchObject({
      role: "agent",
      status: "removed",
    });
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(0);

    const tickets = await postgres.query<{
      status: string;
      assignee_user_id: string;
    }>(
      "select status, assignee_user_id from public.tickets where organization_id = $1",
      [seeded.organizationId],
    );
    expect(tickets.rows).toEqual([
      { status: "open", assignee_user_id: seeded.user.id },
    ]);
  });

  it.each(["admin", "agent", "customer"] as const)(
    "creates an active %s membership with the invited role",
    async (role) => {
      const seeded = await seedInvitation({ key: `role-${role}`, role });

      const rows = await callAccept(seeded.tokenHash, seeded.user.id);

      expect(rows[0]).toMatchObject({ role, reactivated: false });
      const memberships = await membershipRows(
        seeded.organizationId,
        seeded.user.id,
      );
      expect(memberships).toHaveLength(1);
      expect(memberships[0]).toMatchObject({ role, status: "active" });
    },
  );
});

describe("function privileges", () => {
  it("denies direct calls as tcktr_login with 42501", async () => {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is required");
    }
    const login = new pg.Client({ connectionString });
    await login.connect();

    try {
      for (const statement of [
        "select * from private.preview_invitation($1)",
        "select * from private.accept_invitation($1)",
      ]) {
        const error = await login
          .query(statement, [sha256Hex("login-probe")])
          .catch((caught: unknown) => caught);
        expect(postgresError(error).code).toBe("42501");
      }
    } finally {
      await login.end();
    }
  });

  it("is not executable by anon or authenticated", async () => {
    const privileges = await postgres.query<Record<string, boolean>>(`
      select
        has_function_privilege('anon', 'private.preview_invitation(text)', 'execute') as anon_preview,
        has_function_privilege('anon', 'private.accept_invitation(text)', 'execute') as anon_accept,
        has_function_privilege('authenticated', 'private.preview_invitation(text)', 'execute') as authenticated_preview,
        has_function_privilege('authenticated', 'private.accept_invitation(text)', 'execute') as authenticated_accept
    `);
    expect(privileges.rows[0]).toEqual({
      anon_preview: false,
      anon_accept: false,
      authenticated_preview: false,
      authenticated_accept: false,
    });

    const anonError = await runAsRole(
      "anon",
      "select * from private.preview_invitation($1)",
      [sha256Hex("anon-probe")],
    ).catch((caught: unknown) => caught);
    expect(postgresError(anonError).code).toBe("42501");

    const authenticatedError = await runAsRole(
      "authenticated",
      "select * from private.accept_invitation($1)",
      [sha256Hex("authenticated-probe")],
    ).catch((caught: unknown) => caught);
    expect(postgresError(authenticatedError).code).toBe("42501");
  });
});
