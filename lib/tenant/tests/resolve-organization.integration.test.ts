import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../db/client";
import type { VerifiedClaims } from "../../db/with-user-transaction";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import { resolveOrganizationForClaims } from "../resolve-organization";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("resolve-organization");

const ids = {
  admin: run.uuid(),
  nonmember: run.uuid(),
  suspended: run.uuid(),
  removed: run.uuid(),
  organization: run.uuid(),
} as const;

const membershipIds = {
  admin: run.uuid(),
  suspended: run.uuid(),
  removed: run.uuid(),
} as const;

const slugs = {
  current: run.slug("tenant-current"),
  previous: run.slug("tenant-previous"),
  unknown: run.slug("tenant-unknown"),
} as const;

let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  for (const id of [ids.admin, ids.nonmember, ids.suspended, ids.removed]) {
    run.trackProfile(id);
  }
  run.trackOrganization(ids.organization);
  run.track("organization_slugs", slugs.current);
  run.track("organization_slugs", slugs.previous);
  for (const id of Object.values(membershipIds)) {
    run.track("memberships", id);
  }

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Admin'),
       ($2, 'Nonmember'),
       ($3, 'Suspended'),
       ($4, 'Removed')`,
    [ids.admin, ids.nonmember, ids.suspended, ids.removed],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values ($1, 'Tenant Works', $2)`,
    [ids.organization, slugs.current],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3),
       ($2, $3)`,
    [slugs.current, slugs.previous, ids.organization],
  );
  await postgres.query(
    `insert into public.memberships (id, organization_id, user_id, role, status) values
       ($5, $1, $2, 'admin', 'active'),
       ($6, $1, $3, 'customer', 'suspended'),
       ($7, $1, $4, 'customer', 'removed')`,
    [
      ids.organization,
      ids.admin,
      ids.suspended,
      ids.removed,
      membershipIds.admin,
      membershipIds.suspended,
      membershipIds.removed,
    ],
  );
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
  await getPool().end();
});

describe("resolveOrganizationForClaims", () => {
  it("resolves the current slug with the viewer's active membership", async () => {
    await expect(
      resolveOrganizationForClaims(claimsFor(ids.admin), slugs.current),
    ).resolves.toEqual({
      organization: {
        id: ids.organization,
        name: "Tenant Works",
        slug: slugs.current,
      },
      membership: { role: "admin", status: "active" },
      requestedSlug: slugs.current,
    });
  });

  it("resolves an old slug and exposes the canonical slug for the redirect", async () => {
    const resolved = await resolveOrganizationForClaims(
      claimsFor(ids.admin),
      slugs.previous,
    );

    expect(resolved).toEqual({
      organization: {
        id: ids.organization,
        name: "Tenant Works",
        slug: slugs.current,
      },
      membership: { role: "admin", status: "active" },
      requestedSlug: slugs.previous,
    });
    expect(resolved?.organization.slug).not.toBe(slugs.previous);
  });

  it("returns null for an unknown slug", async () => {
    expect(
      await resolveOrganizationForClaims(claimsFor(ids.admin), slugs.unknown),
    ).toBeNull();
  });

  it("returns null for a non-member", async () => {
    expect(
      await resolveOrganizationForClaims(
        claimsFor(ids.nonmember),
        slugs.current,
      ),
    ).toBeNull();
  });

  it("returns null for a removed membership", async () => {
    expect(
      await resolveOrganizationForClaims(claimsFor(ids.removed), slugs.current),
    ).toBeNull();
  });

  it("returns null for a suspended membership", async () => {
    expect(
      await resolveOrganizationForClaims(
        claimsFor(ids.suspended),
        slugs.current,
      ),
    ).toBeNull();
  });

  it("denies a suspended or removed membership through an old slug too", async () => {
    await expect(
      resolveOrganizationForClaims(claimsFor(ids.suspended), slugs.previous),
    ).resolves.toBeNull();
    await expect(
      resolveOrganizationForClaims(claimsFor(ids.removed), slugs.previous),
    ).resolves.toBeNull();
  });

  it("returns null without a session", async () => {
    expect(await resolveOrganizationForClaims(null, slugs.current)).toBeNull();
  });
});
