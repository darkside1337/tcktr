import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getPool } from "@/lib/db/client";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import {
  createIntegrationRun,
  type TestAuthUser,
} from "@/tests/support/integration-run";
import { claimsFor } from "@/tests/support/attachments";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("inv-acceptance");
const INVITER_ID = run.uuid();
const CUSTOMER_ID = run.uuid();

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

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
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
  const slug = run.slug(label);
  const name = `Org ${run.id} ${label}`;
  const id = run.uuid();
  run.trackOrganization(id);
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [id, name, slug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, id],
  );
  return { id, name, slug };
}

async function seedInvitation(seed: InvitationSeed): Promise<SeededInvitation> {
  const user =
    seed.confirmed === false
      ? await run.createUnconfirmedUser(seed.key)
      : await run.createConfirmedUser(seed.key);
  run.trackProfile(user.id);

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
  run.track("invitations", inserted.rows[0].id);

  if (seed.membership) {
    const membership = await postgres.query<{ id: string }>(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, $3, $4) returning id`,
      [organization.id, user.id, seed.membership.role, seed.membership.status],
    );
    run.track("memberships", membership.rows[0].id);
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

// Seeds one invitation, calls accept as its owner (or the given subject),
// asserts the SQLSTATE and optional message, and hands the fixture back for
// the test's own post-conditions.
async function expectAcceptRejected(
  seed: InvitationSeed,
  expected: { code: string; message?: string },
  sub?: string | null,
): Promise<SeededInvitation> {
  const seeded = await seedInvitation(seed);
  const error = await callAccept(
    seeded.tokenHash,
    sub === undefined ? seeded.user.id : sub,
  ).catch((caught: unknown) => caught);

  expect(postgresError(error).code).toBe(expected.code);
  if (expected.message !== undefined) {
    expect(postgresError(error).message).toContain(expected.message);
  }

  return seeded;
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
  const membership = await postgres.query<{ id: string }>(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'customer', 'active') returning id`,
    [organizationId, CUSTOMER_ID],
  );
  run.track("memberships", membership.rows[0].id);
  const ticket = await postgres.query<{ id: string }>(
    `insert into public.tickets
       (organization_id, number, customer_user_id, assignee_user_id, subject, status, priority)
     values ($1, 1, $2, $3, 'Assigned ticket', $4, 'normal') returning id`,
    [organizationId, CUSTOMER_ID, assigneeUserId, status],
  );
  run.track("tickets", ticket.rows[0].id);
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
  run.trackProfile(INVITER_ID);
  run.trackProfile(CUSTOMER_ID);
  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Inviter'),
       ($2, 'Assigned Customer')`,
    [INVITER_ID, CUSTOMER_ID],
  );
});

afterAll(async () => {
  await run.cleanup({ db: postgres });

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
      run.uuid(),
    ).catch((caught: unknown) => caught);

    expect(postgresError(error).code).toBe("P0002");
  });

  it("rejects an expired invitation and changes nothing", async () => {
    const seeded = await expectAcceptRejected(
      { key: "expired", expiresAt: new Date(Date.now() - 1_000) },
      { code: "23514", message: "invitation_expired" },
    );

    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(0);
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(0);
  });

  it("rejects a revoked invitation and changes nothing", async () => {
    const seeded = await expectAcceptRejected(
      { key: "revoked", revokedAt: new Date() },
      { code: "23514", message: "invitation_revoked" },
    );

    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(0);
  });

  it("rejects an already accepted invitation", async () => {
    const seeded = await expectAcceptRejected(
      { key: "already-accepted", acceptedAt: new Date() },
      { code: "23514", message: "invitation_already_accepted" },
    );

    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(0);
  });

  it("rejects a verified address that does not match the invitation", async () => {
    const seeded = await expectAcceptRejected(
      {
        key: "wrong-address",
        invitationEmail: "someone-else@example.test",
      },
      { code: "42501", message: "email_mismatch" },
    );

    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(0);
  });

  it("rejects an unconfirmed address", async () => {
    const seeded = await expectAcceptRejected(
      { key: "unconfirmed", confirmed: false },
      { code: "42501", message: "email_not_verified" },
    );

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
    const seeded = await expectAcceptRejected(
      { key: "suspended", membership: { role: "agent", status: "suspended" } },
      { code: "42501", message: "membership_not_active" },
    );

    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
  });

  it("rejects a deleted_user membership", async () => {
    const seeded = await expectAcceptRejected(
      {
        key: "deleted-user",
        membership: { role: "customer", status: "deleted_user" },
      },
      { code: "42501", message: "membership_not_active" },
    );

    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
  });

  it("rejects a deleted profile with 42501 profile_deleted and changes nothing", async () => {
    const seeded = await seedInvitation({ key: "deleted-profile" });
    await postgres.query(
      "update public.profiles set is_deleted = true, display_name = 'Deleted User' where id = $1",
      [seeded.user.id],
    );

    const error = await callAccept(seeded.tokenHash, seeded.user.id).catch(
      (caught: unknown) => caught,
    );

    expect(postgresError(error).code).toBe("42501");
    expect(postgresError(error).message).toContain("profile_deleted");
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(0);
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(0);
  });

  it("rejects an unauthenticated caller with 28000", async () => {
    const seeded = await expectAcceptRejected(
      { key: "unauthenticated" },
      { code: "28000" },
      null,
    );

    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(0);
  });
});

describe("private.accept_invitation profile lock", () => {
  it("waits on the caller's profile row lock before deciding, and writes nothing when it times out", async () => {
    // An expired invitation fails after the profile decision in the old body,
    // so an uncommitted profile lock is the only thing that can hold it.
    const seeded = await seedInvitation({
      key: "accept-profile-lock",
      expiresAt: new Date(Date.now() - 1_000),
    });
    const lock = new pg.Client({ connectionString: directDatabaseUrl });
    await lock.connect();

    try {
      await lock.query("begin");
      await lock.query(
        "select id from public.profiles where id = $1 for update",
        [seeded.user.id],
      );

      const error = await withUserTransaction(
        claimsFor(seeded.user.id),
        async (tx) => {
          await tx.execute(sql`set local lock_timeout = '150ms'`);
          return tx.execute<AcceptRow>(
            sql`select * from private.accept_invitation(${seeded.tokenHash})`,
            "objects",
          );
        },
      ).catch((caught: unknown) => caught);

      expect(postgresError(error).code).toBe("55P03");
    } finally {
      await lock.query("rollback").catch(() => undefined);
      await lock.end();
    }

    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(
      await membershipRows(seeded.organizationId, seeded.user.id),
    ).toHaveLength(0);
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(0);
  });
});

describe("private.accept_invitation membership lock", () => {
  it("waits on the membership row lock before deciding, and writes nothing when it times out", async () => {
    const seeded = await seedInvitation({
      key: "accept-membership-lock",
      role: "customer",
      membership: { role: "customer", status: "active" },
    });
    const before = await membershipRows(seeded.organizationId, seeded.user.id);
    const lock = new pg.Client({ connectionString: directDatabaseUrl });
    await lock.connect();

    try {
      await lock.query("begin");
      await lock.query(
        "select id from public.memberships where organization_id = $1 and user_id = $2 for update",
        [seeded.organizationId, seeded.user.id],
      );

      const error = await withUserTransaction(
        claimsFor(seeded.user.id),
        async (tx) => {
          await tx.execute(sql`set local lock_timeout = '150ms'`);
          return tx.execute<AcceptRow>(
            sql`select * from private.accept_invitation(${seeded.tokenHash})`,
            "objects",
          );
        },
      ).catch((caught: unknown) => caught);

      expect(postgresError(error).code).toBe("55P03");
    } finally {
      await lock.query("rollback").catch(() => undefined);
      await lock.end();
    }

    expect(await membershipRows(seeded.organizationId, seeded.user.id)).toEqual(
      before,
    );
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(0);
  });

  it("rejects with membership_role_conflict when a removed membership is reactivated concurrently", async () => {
    const seeded = await seedInvitation({
      key: "accept-removed-race",
      role: "admin",
      membership: { role: "customer", status: "removed" },
    });
    const membershipId = (
      await membershipRows(seeded.organizationId, seeded.user.id)
    )[0].id;
    const lock = new pg.Client({ connectionString: directDatabaseUrl });
    await lock.connect();
    let committed = false;
    let outcomePromise:
      Promise<{ rows: AcceptRow[] | null; error: unknown }> | undefined;

    try {
      await lock.query("begin");
      // Holds the membership row lock; role stays customer (admin reactivate).
      await lock.query(
        "update public.memberships set status = 'active' where id = $1",
        [membershipId],
      );

      outcomePromise = callAccept(seeded.tokenHash, seeded.user.id).then(
        (rows) => ({ rows, error: null }),
        (error: unknown) => ({ rows: null, error }),
      );

      // Deterministic sync: wait until the accept backend is blocked on a lock.
      await vi.waitFor(
        async () => {
          const probe = await postgres.query(
            `select 1 from pg_stat_activity
              where wait_event_type = 'Lock'
                and query like '%accept_invitation%'`,
          );
          if (probe.rows.length === 0) {
            throw new Error(
              "accept backend has not blocked on the membership lock yet",
            );
          }
        },
        {
          timeout: 10_000,
          interval: 25,
          message:
            "accept backend never blocked on the membership lock within 10s",
        },
      );

      await lock.query("commit");
      committed = true;

      const outcome = await outcomePromise;
      expect(postgresError(outcome.error).code).toBe("23514");
      expect(postgresError(outcome.error).message).toContain(
        "membership_role_conflict",
      );
    } finally {
      if (!committed) {
        await lock.query("rollback").catch(() => undefined);
      }
      await lock.end();
      await outcomePromise?.catch(() => undefined);
    }

    const memberships = await membershipRows(
      seeded.organizationId,
      seeded.user.id,
    );
    expect(memberships).toHaveLength(1);
    expect(memberships[0]).toMatchObject({
      role: "customer",
      status: "active",
    });
    expect((await invitationRow(seeded.invitationId)).accepted_at).toBeNull();
    expect(await auditRowsFor(seeded.invitationId)).toHaveLength(0);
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
    // P-23 normally unassigns an open ticket when the membership leaves active
    // status; this stale-state fixture disables triggers for that update so
    // P-3's defensive removed-with-assigned-tickets guard stays reachable.
    await postgres.query("begin");
    try {
      await postgres.query("set local session_replication_role = replica");
      await postgres.query(
        `update public.memberships set status = 'removed'
          where organization_id = $1 and user_id = $2`,
        [seeded.organizationId, seeded.user.id],
      );
      await postgres.query("commit");
    } catch (error) {
      await postgres.query("rollback").catch(() => undefined);
      throw error;
    }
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

  it("rejects a customer invitation for a removed member with a closed assigned ticket", async () => {
    const seeded = await seedInvitation({
      key: "removed-closed-ticket-customer",
      role: "customer",
      membership: { role: "agent", status: "active" },
    });
    await seedAssignedTicket(seeded.organizationId, seeded.user.id, "closed");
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
