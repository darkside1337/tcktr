import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../../lib/db/with-user-transaction";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const ids = {
  owner: "95000000-0000-4000-8000-000000000001",
  admin: "95000000-0000-4000-8000-000000000002",
  agent: "95000000-0000-4000-8000-000000000003",
  customer: "95000000-0000-4000-8000-000000000004",
  suspended: "95000000-0000-4000-8000-000000000005",
  nonmember: "95000000-0000-4000-8000-000000000006",
  orgA: "9a500000-0000-4000-8000-000000000001",
  orgB: "9a500000-0000-4000-8000-000000000002",
} as const;

const slugs = {
  orgA: "p5-org-a",
  orgAOld: "p5-org-a-old",
  orgARenamed: "p5-org-a-renamed",
  orgAAdmin: "p5-org-a-admin",
  orgB: "p5-org-b",
  orgBOld: "p5-org-b-old",
} as const;

const userProfileIds = [
  ids.owner,
  ids.admin,
  ids.agent,
  ids.customer,
  ids.suspended,
  ids.nonmember,
];

const organizationIds = [ids.orgA, ids.orgB];

let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

// Drizzle wraps driver failures, so the SQLSTATE lives on the cause chain.
function postgresErrorCode(error: unknown): string | undefined {
  let current: unknown = error;

  for (let depth = 0; depth < 5 && current; depth += 1) {
    if (typeof current === "object" && current !== null && "code" in current) {
      const code = (current as { code?: unknown }).code;
      if (typeof code === "string") {
        return code;
      }
    }
    current = current instanceof Error ? current.cause : undefined;
  }

  return undefined;
}

async function updateSlugAs(
  userId: string,
  organizationId: string,
  slug: string,
  name?: string,
) {
  return withUserTransaction(claimsFor(userId), async (tx) => {
    if (name === undefined) {
      return tx.execute<{ id: string }>(
        sql`update public.organizations
               set slug = ${slug}
             where id = ${organizationId}
         returning id`,
        "objects",
      );
    }

    return tx.execute<{ id: string }>(
      sql`update public.organizations
             set name = ${name}, slug = ${slug}
           where id = ${organizationId}
       returning id`,
      "objects",
    );
  });
}

async function historySlugs(organizationId: string) {
  const result = await postgres.query<{ slug: string }>(
    "select slug from public.organization_slugs where organization_id = $1 order by slug",
    [organizationId],
  );
  return result.rows.map((row) => row.slug);
}

async function organizationRow(organizationId: string) {
  const result = await postgres.query<{ name: string; slug: string }>(
    "select name, slug from public.organizations where id = $1",
    [organizationId],
  );
  return result.rows[0];
}

async function cleanFixtures() {
  await postgres.query(
    "delete from public.memberships where organization_id = any($1::uuid[]) or user_id = any($2::uuid[])",
    [organizationIds, userProfileIds],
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
    [userProfileIds],
  );
}

// Restore the baseline the cases start from: org A renamed back, org B's
// current and historical slugs, and the active membership fixtures.
async function resetFixtures() {
  await postgres.query(
    "update public.organizations set name = 'Org A', slug = $1 where id = $2",
    [slugs.orgA, ids.orgA],
  );
  await postgres.query(
    "update public.organizations set name = 'Org B', slug = $1 where id = $2",
    [slugs.orgB, ids.orgB],
  );
  await postgres.query(
    "delete from public.organization_slugs where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3),
       ($2, $3),
       ($4, $5),
       ($6, $5)`,
    [slugs.orgA, slugs.orgAOld, ids.orgA, slugs.orgB, ids.orgB, slugs.orgBOld],
  );
  await postgres.query(
    "delete from public.memberships where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'),
       ($1, $3, 'admin', 'active'),
       ($1, $4, 'agent', 'active'),
       ($1, $5, 'customer', 'active'),
       ($1, $6, 'agent', 'suspended')`,
    [ids.orgA, ids.owner, ids.admin, ids.agent, ids.customer, ids.suspended],
  );
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  await cleanFixtures();

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Owner'),
       ($2, 'Admin'),
       ($3, 'Agent'),
       ($4, 'Customer'),
       ($5, 'Suspended'),
       ($6, 'Nonmember')`,
    [
      ids.owner,
      ids.admin,
      ids.agent,
      ids.customer,
      ids.suspended,
      ids.nonmember,
    ],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Org A', $3),
       ($2, 'Org B', $4)`,
    [ids.orgA, ids.orgB, slugs.orgA, slugs.orgB],
  );
});

beforeEach(async () => {
  await resetFixtures();
});

afterAll(async () => {
  await cleanFixtures();
  await postgres?.end();
  await getPool().end();
});

describe("organisation slug history trigger", () => {
  it("records the new slug for an owner and keeps the previous row", async () => {
    await updateSlugAs(ids.owner, ids.orgA, slugs.orgARenamed);

    expect(await organizationRow(ids.orgA)).toEqual({
      name: "Org A",
      slug: slugs.orgARenamed,
    });
    expect(await historySlugs(ids.orgA)).toEqual([
      slugs.orgA,
      slugs.orgAOld,
      slugs.orgARenamed,
    ]);
  });

  it("records the new slug for an active admin", async () => {
    await updateSlugAs(ids.admin, ids.orgA, slugs.orgAAdmin);

    expect(await organizationRow(ids.orgA)).toEqual({
      name: "Org A",
      slug: slugs.orgAAdmin,
    });
    expect(await historySlugs(ids.orgA)).toEqual([
      slugs.orgA,
      slugs.orgAAdmin,
      slugs.orgAOld,
    ]);
  });

  it("does not record history for a name-only update", async () => {
    await withUserTransaction(claimsFor(ids.owner), async (tx) =>
      tx.execute<{ id: string }>(
        sql`update public.organizations
               set name = 'Org A Renamed'
             where id = ${ids.orgA}
         returning id`,
        "objects",
      ),
    );

    expect(await organizationRow(ids.orgA)).toEqual({
      name: "Org A Renamed",
      slug: slugs.orgA,
    });
    expect(await historySlugs(ids.orgA)).toEqual([slugs.orgA, slugs.orgAOld]);
  });

  it("re-adopts the organisation's own historical slug without duplicating the row", async () => {
    await updateSlugAs(ids.owner, ids.orgA, slugs.orgAOld);

    expect(await organizationRow(ids.orgA)).toEqual({
      name: "Org A",
      slug: slugs.orgAOld,
    });
    expect(await historySlugs(ids.orgA)).toEqual([slugs.orgA, slugs.orgAOld]);

    const duplicate = await postgres.query<{ count: number }>(
      "select count(*)::int as count from public.organization_slugs where slug = $1",
      [slugs.orgAOld],
    );
    expect(duplicate.rows[0]?.count).toBe(1);
  });

  it("rejects another organisation's historical slug with 23505 and changes nothing", async () => {
    const error = await updateSlugAs(
      ids.owner,
      ids.orgA,
      slugs.orgBOld,
      "Renamed",
    ).catch((caught: unknown) => caught);

    expect(postgresErrorCode(error)).toBe("23505");
    expect(await organizationRow(ids.orgA)).toEqual({
      name: "Org A",
      slug: slugs.orgA,
    });
    expect(await historySlugs(ids.orgA)).toEqual([slugs.orgA, slugs.orgAOld]);
  });

  it("rejects another organisation's current slug with 23505 and changes nothing", async () => {
    const error = await updateSlugAs(
      ids.owner,
      ids.orgA,
      slugs.orgB,
      "Renamed",
    ).catch((caught: unknown) => caught);

    expect(postgresErrorCode(error)).toBe("23505");
    expect(await organizationRow(ids.orgA)).toEqual({
      name: "Org A",
      slug: slugs.orgA,
    });
    expect(await historySlugs(ids.orgA)).toEqual([slugs.orgA, slugs.orgAOld]);
  });

  it.each([
    ["agent", ids.agent],
    ["customer", ids.customer],
    ["suspended agent", ids.suspended],
    ["non-member", ids.nonmember],
  ])("does not let a %s update the slug", async (label, userId) => {
    const target = `${slugs.orgA}-${label.replace(/\s+/g, "-")}`;
    const rows = await updateSlugAs(userId, ids.orgA, target);

    expect(rows).toEqual([]);
    expect(await organizationRow(ids.orgA)).toEqual({
      name: "Org A",
      slug: slugs.orgA,
    });
    expect(await historySlugs(ids.orgA)).toEqual([slugs.orgA, slugs.orgAOld]);
  });

  it("denies direct INSERT, UPDATE and DELETE on organization_slugs with 42501", async () => {
    const insertError = await withUserTransaction(
      claimsFor(ids.owner),
      async (tx) =>
        tx.execute(
          sql`insert into public.organization_slugs (slug, organization_id)
              values (${slugs.orgARenamed}, ${ids.orgA})`,
        ),
    ).catch((caught: unknown) => caught);
    expect(postgresErrorCode(insertError)).toBe("42501");

    const updateError = await withUserTransaction(
      claimsFor(ids.owner),
      async (tx) =>
        tx.execute(
          sql`update public.organization_slugs
                 set organization_id = ${ids.orgB}
               where slug = ${slugs.orgA}`,
        ),
    ).catch((caught: unknown) => caught);
    expect(postgresErrorCode(updateError)).toBe("42501");

    const deleteError = await withUserTransaction(
      claimsFor(ids.owner),
      async (tx) =>
        tx.execute(
          sql`delete from public.organization_slugs where slug = ${slugs.orgA}`,
        ),
    ).catch((caught: unknown) => caught);
    expect(postgresErrorCode(deleteError)).toBe("42501");

    expect(await historySlugs(ids.orgA)).toEqual([slugs.orgA, slugs.orgAOld]);
  });

  it("refuses a direct call to the trigger function with 0A000", async () => {
    const error = await withUserTransaction(claimsFor(ids.owner), async (tx) =>
      tx.execute(sql`select private.record_organization_slug()`),
    ).catch((caught: unknown) => caught);

    expect(postgresErrorCode(error)).toBe("0A000");
  });

  it("still hides another organisation's history from the SELECT policy", async () => {
    const rows = await withUserTransaction(claimsFor(ids.owner), async (tx) =>
      tx.execute<{ organization_id: string }>(
        sql`select organization_id from public.organization_slugs`,
        "objects",
      ),
    );

    expect(rows.map((row) => row.organization_id)).toEqual([
      ids.orgA,
      ids.orgA,
    ]);
    expect(rows.some((row) => row.organization_id === ids.orgB)).toBe(false);
  });
});
