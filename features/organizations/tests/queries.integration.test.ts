import { existsSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import { listOrganizationsForClaims } from "../queries";

if (existsSync(".env.test")) {
  process.loadEnvFile(".env.test");
}

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const ids = {
  member: "92000000-0000-4000-8000-000000000001",
  nonmember: "92000000-0000-4000-8000-000000000002",
  suspended: "92000000-0000-4000-8000-000000000003",
  alpha: "9a200000-0000-4000-8000-000000000001",
  beta: "9a200000-0000-4000-8000-000000000002",
} as const;

const slugs = ["p3-list-alpha", "p3-list-beta", "p3-list-alpha-old"] as const;

let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

async function cleanFixtures() {
  await postgres.query(
    `delete from public.memberships
       where organization_id = any($1::uuid[]) or user_id = any($2::uuid[])`,
    [
      [ids.alpha, ids.beta],
      [ids.member, ids.nonmember, ids.suspended],
    ],
  );
  await postgres.query(
    `delete from public.organization_slugs where slug = any($1::text[])`,
    [slugs],
  );
  await postgres.query(
    `delete from public.organizations where id = any($1::uuid[])`,
    [[ids.alpha, ids.beta]],
  );
  await postgres.query(
    `delete from public.profiles where id = any($1::uuid[])`,
    [[ids.member, ids.nonmember, ids.suspended]],
  );
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  await cleanFixtures();

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Member'),
       ($2, 'Nonmember'),
       ($3, 'Suspended')`,
    [ids.member, ids.nonmember, ids.suspended],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Alpha Works', $3),
       ($2, 'Beta Labs', $4)`,
    [ids.alpha, ids.beta, slugs[0], slugs[1]],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3),
       ($2, $4),
       ($5, $3)`,
    [slugs[0], slugs[1], ids.alpha, ids.beta, slugs[2]],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'),
       ($4, $2, 'agent', 'active'),
       ($1, $3, 'customer', 'suspended')`,
    [ids.alpha, ids.member, ids.suspended, ids.beta],
  );
});

afterAll(async () => {
  await cleanFixtures();
  await postgres?.end();
  await getPool().end();
});

describe("listOrganizationsForClaims", () => {
  it("lists only the caller's active memberships with their role", async () => {
    const organizations = await listOrganizationsForClaims(
      claimsFor(ids.member),
    );

    expect(organizations).toEqual([
      { id: ids.alpha, name: "Alpha Works", slug: slugs[0], role: "owner" },
      { id: ids.beta, name: "Beta Labs", slug: slugs[1], role: "agent" },
    ]);
  });

  it("returns nothing for a non-member", async () => {
    expect(await listOrganizationsForClaims(claimsFor(ids.nonmember))).toEqual(
      [],
    );
  });

  it("omits a suspended membership", async () => {
    expect(await listOrganizationsForClaims(claimsFor(ids.suspended))).toEqual(
      [],
    );
  });

  it("returns nothing without a session", async () => {
    expect(await listOrganizationsForClaims(null)).toEqual([]);
  });
});
