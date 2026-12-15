import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import { listOrganizationsForClaims } from "../queries";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("org-queries");

const ids = {
  member: run.uuid(),
  nonmember: run.uuid(),
  suspended: run.uuid(),
  alpha: run.uuid(),
  beta: run.uuid(),
} as const;

for (const profileId of [ids.member, ids.nonmember, ids.suspended]) {
  run.trackProfile(profileId);
}
for (const organizationId of [ids.alpha, ids.beta]) {
  run.trackOrganization(organizationId);
}

const slugs = [
  run.slug("list-alpha"),
  run.slug("list-beta"),
  run.slug("list-alpha-old"),
] as const;

let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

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
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
    await getPool().end();
  }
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
