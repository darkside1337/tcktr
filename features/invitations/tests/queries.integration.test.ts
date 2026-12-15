import { createHash } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import {
  countInvitationsForClaims,
  getInvitationPreview,
  getViewerMembershipForClaims,
  listInvitationsForClaims,
} from "../queries";
import {
  fixtureProfileIds,
  seedInvitationWorkspace,
  type InvitationWorkspaceIds,
} from "./support/workspace";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("inv-queries");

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
const orgAName = "Query Org A";
const orgBName = "Query Org B";
const orgASlug = run.slug("query-org-a");
const orgBSlug = run.slug("query-org-b");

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
  run.track("invitations", inserted.rows[0].id);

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

  for (const id of fixtureProfiles) {
    run.trackProfile(id);
  }
  run.trackOrganization(ids.orgA);
  run.trackOrganization(ids.orgB);

  await seedInvitationWorkspace(postgres, ids, {
    profileDisplayName: "Invitation Query Fixture",
    ownerDisplayName: "Inviting Owner",
    organizationNames: [orgAName, orgBName],
    organizationSlugs: [orgASlug, orgBSlug],
  });
});

afterAll(async () => {
  await run.cleanup({ db: postgres });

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

    const storedOrgA = await postgres.query<{ total: string }>(
      "select count(*)::text as total from public.invitations where organization_id = $1",
      [ids.orgA],
    );
    expect(
      await countInvitationsForClaims(claimsFor(ids.owner), ids.orgA),
    ).toBe(Number(storedOrgA.rows[0].total));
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
      organizationName: orgAName,
      organizationSlug: orgASlug,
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
