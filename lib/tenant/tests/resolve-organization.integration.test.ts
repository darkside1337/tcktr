import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../db/client";
import type { VerifiedClaims } from "../../db/with-user-transaction";
import { resolveOrganizationForClaims } from "../resolve-organization";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const ids = {
  admin: "93000000-0000-4000-8000-000000000001",
  nonmember: "93000000-0000-4000-8000-000000000002",
  suspended: "93000000-0000-4000-8000-000000000003",
  removed: "93000000-0000-4000-8000-000000000004",
  organization: "9a300000-0000-4000-8000-000000000001",
} as const;

const slugs = {
  current: "p3-tenant-current",
  previous: "p3-tenant-previous",
  unknown: "p3-tenant-unknown",
} as const;

let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

async function cleanFixtures() {
  await postgres.query(
    `delete from public.memberships
       where organization_id = $1 or user_id = any($2::uuid[])`,
    [ids.organization, [ids.admin, ids.nonmember, ids.suspended, ids.removed]],
  );
  await postgres.query(
    `delete from public.organization_slugs where slug = any($1::text[])`,
    [[slugs.current, slugs.previous, slugs.unknown]],
  );
  await postgres.query(`delete from public.organizations where id = $1`, [
    ids.organization,
  ]);
  await postgres.query(
    `delete from public.profiles where id = any($1::uuid[])`,
    [[ids.admin, ids.nonmember, ids.suspended, ids.removed]],
  );
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  await cleanFixtures();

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
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'admin', 'active'),
       ($1, $3, 'customer', 'suspended'),
       ($1, $4, 'customer', 'removed')`,
    [ids.organization, ids.admin, ids.suspended, ids.removed],
  );
});

afterAll(async () => {
  await cleanFixtures();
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

  it("returns null without a session", async () => {
    expect(await resolveOrganizationForClaims(null, slugs.current)).toBeNull();
  });
});
