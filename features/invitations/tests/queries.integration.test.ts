import { createHash } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import {
  countInvitationsForClaims,
  getInvitationPreview,
  getViewerMembershipForClaims,
  listInvitationsForClaims,
} from "../queries";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const ids = {
  owner: "97100000-0000-4000-8000-000000000001",
  admin: "97100000-0000-4000-8000-000000000002",
  agent: "97100000-0000-4000-8000-000000000003",
  customer: "97100000-0000-4000-8000-000000000004",
  suspended: "97100000-0000-4000-8000-000000000005",
  nonmember: "97100000-0000-4000-8000-000000000006",
  otherOwner: "97100000-0000-4000-8000-000000000007",
  orgA: "9a710000-0000-4000-8000-000000000001",
  orgB: "9a710000-0000-4000-8000-000000000002",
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

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

type SeededInvitation = {
  id: string;
  email: string;
  role: string;
  token: string;
  tokenHash: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
};

let seedCounter = 0;

async function seedInvitation(options: {
  organizationId: string;
  email: string;
  role?: "admin" | "agent" | "customer";
  expiresAt?: Date;
  acceptedAt?: Date;
  revokedAt?: Date;
  createdAt?: Date;
  invitedBy?: string;
}): Promise<SeededInvitation> {
  seedCounter += 1;
  const token = `token-${seedCounter}-${"x".repeat(43)}`;
  const tokenHash = sha256Hex(token);
  const expiresAt = options.expiresAt ?? new Date(Date.now() + 7 * 86_400_000);
  const createdAt = options.createdAt ?? new Date();

  const inserted = await postgres.query<{ id: string }>(
    `insert into public.invitations
       (organization_id, email, role, token_hash, expires_at, accepted_at, revoked_at, invited_by, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     returning id`,
    [
      options.organizationId,
      options.email.toLowerCase(),
      options.role ?? "customer",
      tokenHash,
      expiresAt,
      options.acceptedAt ?? null,
      options.revokedAt ?? null,
      options.invitedBy ?? ids.owner,
      createdAt,
    ],
  );

  return {
    id: inserted.rows[0].id,
    email: options.email.toLowerCase(),
    role: options.role ?? "customer",
    token,
    tokenHash,
    expiresAt,
    acceptedAt: options.acceptedAt ?? null,
    revokedAt: options.revokedAt ?? null,
    createdAt,
  };
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  await postgres.query(
    `insert into public.profiles (id, display_name)
     select unnest($1::uuid[]), 'Invitation Query Fixture'`,
    [[...fixtureProfiles]],
  );
  await postgres.query(
    "update public.profiles set display_name = 'Inviting Owner' where id = $1",
    [ids.owner],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Query Org A', 'p2-query-org-a'),
       ($2, 'Query Org B', 'p2-query-org-b')`,
    [ids.orgA, ids.orgB],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ('p2-query-org-a', $1),
       ('p2-query-org-b', $2)`,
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
  await postgres.query(
    "alter table public.audit_events disable trigger audit_events_append_only",
  );
  try {
    await postgres.query(
      "delete from public.audit_events where organization_id = any($1::uuid[])",
      [[ids.orgA, ids.orgB]],
    );
  } finally {
    await postgres.query(
      "alter table public.audit_events enable trigger audit_events_append_only",
    );
  }
  await postgres.query(
    "delete from public.invitations where organization_id = any($1::uuid[])",
    [[ids.orgA, ids.orgB]],
  );
  await postgres.query(
    "delete from public.memberships where organization_id = any($1::uuid[])",
    [[ids.orgA, ids.orgB]],
  );
  await postgres.query(
    "delete from public.organization_slugs where organization_id = any($1::uuid[])",
    [[ids.orgA, ids.orgB]],
  );
  await postgres.query(
    "delete from public.organizations where id = any($1::uuid[])",
    [[ids.orgA, ids.orgB]],
  );
  await postgres.query(
    "delete from public.profiles where id = any($1::uuid[])",
    [[...fixtureProfiles]],
  );

  await postgres?.end();
  await getPool().end();
});

describe("listInvitationsForClaims", () => {
  it("lists newest first with the inviter's display name and never a token hash", async () => {
    const older = await seedInvitation({
      organizationId: ids.orgA,
      email: "older@example.test",
      createdAt: new Date("2026-12-01T09:00:00.000Z"),
    });
    const newer = await seedInvitation({
      organizationId: ids.orgA,
      email: "newer@example.test",
      role: "agent",
      createdAt: new Date("2026-12-02T09:00:00.000Z"),
    });

    const rows = await listInvitationsForClaims(claimsFor(ids.owner), ids.orgA);

    const seededRows = rows.filter((row) =>
      [older.id, newer.id].includes(row.id),
    );
    expect(seededRows.map((row) => row.id)).toEqual([newer.id, older.id]);
    expect(seededRows[0]).toMatchObject({
      email: "newer@example.test",
      role: "agent",
      inviterDisplayName: "Inviting Owner",
    });
    expect(seededRows[0].acceptedAt).toBeNull();
    expect(seededRows[0].revokedAt).toBeNull();
    expect(JSON.stringify(rows)).not.toContain(older.tokenHash);
    expect(JSON.stringify(rows)).not.toContain(newer.tokenHash);
  });

  it("lets an active admin list and hides another organisation's invitations", async () => {
    const own = await seedInvitation({
      organizationId: ids.orgA,
      email: "admin-list@example.test",
    });
    const other = await seedInvitation({
      organizationId: ids.orgB,
      email: "other-org@example.test",
      invitedBy: ids.otherOwner,
    });

    const adminRows = await listInvitationsForClaims(
      claimsFor(ids.admin),
      ids.orgA,
    );
    expect(adminRows.map((row) => row.id)).toContain(own.id);
    expect(adminRows.map((row) => row.id)).not.toContain(other.id);

    const otherRows = await listInvitationsForClaims(
      claimsFor(ids.otherOwner),
      ids.orgB,
    );
    expect(otherRows.map((row) => row.id)).toEqual([other.id]);
  });

  it.each(["agent", "customer", "suspended", "nonmember"] as const)(
    "returns nothing to a %s caller",
    async (key) => {
      await seedInvitation({
        organizationId: ids.orgA,
        email: `${key}-list@example.test`,
      });

      const rows = await listInvitationsForClaims(
        claimsFor(ids[key]),
        ids.orgA,
      );
      expect(rows).toEqual([]);
    },
  );

  it("returns nothing without claims", async () => {
    expect(await listInvitationsForClaims(null, ids.orgA)).toEqual([]);
  });
});

describe("countInvitationsForClaims", () => {
  it("counts every invitation in the organisation for an owner or admin", async () => {
    await seedInvitation({
      organizationId: ids.orgB,
      email: "count-one@example.test",
      invitedBy: ids.otherOwner,
    });
    await seedInvitation({
      organizationId: ids.orgB,
      email: "count-two@example.test",
      acceptedAt: new Date(),
      invitedBy: ids.otherOwner,
    });

    const stored = await postgres.query<{ total: string }>(
      "select count(*)::text as total from public.invitations where organization_id = $1",
      [ids.orgB],
    );
    expect(
      await countInvitationsForClaims(claimsFor(ids.otherOwner), ids.orgB),
    ).toBe(Number(stored.rows[0].total));
    expect(
      await countInvitationsForClaims(claimsFor(ids.owner), ids.orgA),
    ).toBeGreaterThanOrEqual(0);
  });

  it.each(["agent", "customer", "suspended", "nonmember"] as const)(
    "returns zero to a %s caller",
    async (key) => {
      expect(
        await countInvitationsForClaims(claimsFor(ids[key]), ids.orgA),
      ).toBe(0);
    },
  );

  it("returns zero without claims", async () => {
    expect(await countInvitationsForClaims(null, ids.orgA)).toBe(0);
  });
});

describe("getInvitationPreview", () => {
  it("returns the facts for a pending token without claims", async () => {
    const seeded = await seedInvitation({
      organizationId: ids.orgA,
      email: "preview@example.test",
      role: "agent",
    });

    const preview = await getInvitationPreview(seeded.token);

    expect(preview).toMatchObject({
      invitationId: seeded.id,
      organizationId: ids.orgA,
      organizationName: "Query Org A",
      organizationSlug: "p2-query-org-a",
      email: "preview@example.test",
      role: "agent",
      acceptedAt: null,
      revokedAt: null,
    });
    expect(preview?.expiresAt).toBe(seeded.expiresAt.toISOString());
    expect(JSON.stringify(preview)).not.toContain(seeded.tokenHash);
    expect(JSON.stringify(preview)).not.toContain(seeded.token);
  });

  it("returns the state timestamps for accepted, revoked and expired invitations", async () => {
    const accepted = await seedInvitation({
      organizationId: ids.orgA,
      email: "preview-accepted@example.test",
      acceptedAt: new Date("2026-12-03T09:00:00.000Z"),
    });
    const revoked = await seedInvitation({
      organizationId: ids.orgA,
      email: "preview-revoked@example.test",
      revokedAt: new Date("2026-12-04T09:00:00.000Z"),
    });
    const expired = await seedInvitation({
      organizationId: ids.orgA,
      email: "preview-expired@example.test",
      expiresAt: new Date("2026-12-05T09:00:00.000Z"),
    });

    expect((await getInvitationPreview(accepted.token))?.acceptedAt).toBe(
      "2026-12-03T09:00:00.000Z",
    );
    expect((await getInvitationPreview(revoked.token))?.revokedAt).toBe(
      "2026-12-04T09:00:00.000Z",
    );
    expect((await getInvitationPreview(expired.token))?.expiresAt).toBe(
      "2026-12-05T09:00:00.000Z",
    );
  });

  it("returns null for an unknown or malformed token", async () => {
    expect(await getInvitationPreview(sha256Hex("unknown"))).toBeNull();
    expect(await getInvitationPreview("not-a-token")).toBeNull();
  });
});

describe("getViewerMembershipForClaims", () => {
  it("returns the caller's own active, suspended and removed membership", async () => {
    expect(
      await getViewerMembershipForClaims(claimsFor(ids.owner), ids.orgA),
    ).toEqual({ role: "owner", status: "active" });

    await postgres.query(
      "update public.memberships set status = 'removed' where organization_id = $1 and user_id = $2",
      [ids.orgA, ids.agent],
    );
    expect(
      await getViewerMembershipForClaims(claimsFor(ids.agent), ids.orgA),
    ).toEqual({ role: "agent", status: "removed" });

    expect(
      await getViewerMembershipForClaims(claimsFor(ids.suspended), ids.orgA),
    ).toEqual({ role: "admin", status: "suspended" });
  });

  it("returns null for a non-member, another organisation and no claims", async () => {
    expect(
      await getViewerMembershipForClaims(claimsFor(ids.nonmember), ids.orgA),
    ).toBeNull();
    expect(
      await getViewerMembershipForClaims(claimsFor(ids.owner), ids.orgB),
    ).toBeNull();
    expect(await getViewerMembershipForClaims(null, ids.orgA)).toBeNull();
  });
});
