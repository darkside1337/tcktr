import { existsSync } from "node:fs";
import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../client";
import { withUserTransaction } from "../with-user-transaction";

if (existsSync(".env.test")) {
  process.loadEnvFile(".env.test");
}

const databaseUrl = process.env.DATABASE_URL;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!databaseUrl || !directDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const ids = {
  owner: "90000000-0000-4000-8000-000000000001",
  staff: "90000000-0000-4000-8000-000000000002",
  customer: "90000000-0000-4000-8000-000000000003",
  rollback: "90000000-0000-4000-8000-000000000004",
  rollbackProfile: "90000000-0000-4000-8000-000000000005",
  orgA: "9a000000-0000-4000-8000-000000000001",
  orgB: "9a000000-0000-4000-8000-000000000002",
} as const;

const profileIds = [ids.owner, ids.staff, ids.customer, ids.rollback];
const cleanupProfileIds = [...profileIds, ids.rollbackProfile];

let postgres: pg.Client;

function claimsFor(sub: string) {
  return { sub, claims: { sub, role: "authenticated" } };
}

async function cleanFixtures() {
  await postgres.query(
    `delete from public.audit_events
       where organization_id = any($1::uuid[])
          or payload->>'slug' = 'rollback-org'`,
    [[ids.orgA, ids.orgB]],
  );
  await postgres.query(
    `delete from public.memberships
       where organization_id = any($1::uuid[])
          or user_id = any($2::uuid[])`,
    [[ids.orgA, ids.orgB], cleanupProfileIds],
  );
  await postgres.query(
    `delete from public.organization_slugs
       where organization_id = any($1::uuid[])
          or slug = 'rollback-org'`,
    [[ids.orgA, ids.orgB]],
  );
  await postgres.query(
    `delete from public.organizations
       where id = any($1::uuid[])
          or slug = 'rollback-org'`,
    [[ids.orgA, ids.orgB]],
  );
  await postgres.query(
    `delete from public.profiles where id = any($1::uuid[])`,
    [cleanupProfileIds],
  );
}

async function currentUserIdFor(sub: string) {
  const rows = await withUserTransaction(claimsFor(sub), async (tx) => {
    return tx.execute<{ id: string | null }>(
      sql`select private.current_user_id()::text as id`,
      "objects",
    );
  });
  return rows[0]?.id ?? null;
}

async function currentUserId() {
  return currentUserIdFor(ids.owner);
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  await cleanFixtures();

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Owner'),
       ($2, 'Staff'),
       ($3, 'Customer'),
       ($4, 'Rollback')`,
    profileIds,
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Org A', 'db-org-a'),
       ($2, 'Org B', 'db-org-b')`,
    [ids.orgA, ids.orgB],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ('db-org-a', $1),
       ('db-org-b', $2)`,
    [ids.orgA, ids.orgB],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'),
       ($1, $3, 'agent', 'active'),
       ($1, $4, 'customer', 'active')`,
    [ids.orgA, ids.owner, ids.staff, ids.customer],
  );
});

afterAll(async () => {
  await cleanFixtures();
  await postgres?.end();
  await getPool().end();
});

describe("request-scoped transaction", () => {
  it("fails closed without the wrapper", async () => {
    await expect(
      getPool().query("select count(*) from public.tickets"),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("binds the tcktr_app role and both claim settings inside the callback", async () => {
    const rows = await withUserTransaction(claimsFor(ids.owner), async (tx) => {
      return tx.execute<{
        current_user: string;
        current_user_id: string | null;
        claim_sub: string | null;
        json_sub: string | null;
      }>(
        sql`select
              current_user::text as current_user,
              private.current_user_id()::text as current_user_id,
              current_setting('request.jwt.claim.sub', true) as claim_sub,
              current_setting('request.jwt.claims', true)::jsonb->>'sub' as json_sub`,
        "objects",
      );
    });

    expect(rows[0]).toEqual({
      current_user: "tcktr_app",
      current_user_id: ids.owner,
      claim_sub: ids.owner,
      json_sub: ids.owner,
    });
    expect(await currentUserId()).toBe(ids.owner);
  });

  it("does not leak identity across sequential transactions on a max:1 pool", async () => {
    expect(getPool().options.max).toBe(1);

    expect(await currentUserIdFor(ids.owner)).toBe(ids.owner);
    expect(await currentUserIdFor(ids.staff)).toBe(ids.staff);

    // The role and claims must not outlive the transaction: an unwrapped query
    // on the same single connection still fails closed.
    await expect(
      getPool().query("select count(*) from public.tickets"),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("treats null claims as anonymous", async () => {
    const rows = await withUserTransaction(null, async (tx) => {
      return tx.execute<{ id: string | null; current_user: string }>(
        sql`select
              private.current_user_id()::text as id,
              current_user::text as current_user`,
        "objects",
      );
    });

    expect(rows[0]).toEqual({ id: null, current_user: "tcktr_app" });
  });

  it("exposes the role helpers to tcktr_app and resolves them from the claim", async () => {
    type HelperRow = {
      staff_a: boolean;
      admin_a: boolean;
      customer_a: boolean;
      staff_b: boolean;
    };

    const helperQuery = sql`select
      private.is_active_staff(${ids.orgA}) as staff_a,
      private.is_active_admin_or_owner(${ids.orgA}) as admin_a,
      private.is_active_customer(${ids.orgA}) as customer_a,
      private.is_active_staff(${ids.orgB}) as staff_b`;

    const ownerRows = await withUserTransaction(claimsFor(ids.owner), (tx) =>
      tx.execute<HelperRow>(helperQuery, "objects"),
    );
    expect(ownerRows[0]).toEqual({
      staff_a: true,
      admin_a: true,
      customer_a: false,
      staff_b: false,
    });

    const customerRows = await withUserTransaction(
      claimsFor(ids.customer),
      (tx) => tx.execute<HelperRow>(helperQuery, "objects"),
    );
    expect(customerRows[0]).toEqual({
      staff_a: false,
      admin_a: false,
      customer_a: true,
      staff_b: false,
    });
  });

  it("treats an empty-string or malformed subject as anonymous", async () => {
    for (const sub of ["", "not-a-uuid"]) {
      const rows = await withUserTransaction({ sub, claims: { sub } }, (tx) =>
        tx.execute<{ id: string | null }>(
          sql`select private.current_user_id()::text as id`,
          "objects",
        ),
      );
      expect(rows[0]?.id, `sub ${JSON.stringify(sub)}`).toBeNull();
    }
  });

  it("rolls back every row written inside the callback when it throws", async () => {
    await expect(
      withUserTransaction(claimsFor(ids.rollbackProfile), async (tx) => {
        await tx.execute(
          sql`select private.ensure_profile(${"Rollback User"})`,
        );
        await tx.execute(
          sql`select private.create_organization(${"Rollback Org"}, ${"rollback-org"})`,
        );
        throw new Error("forced rollback");
      }),
    ).rejects.toThrow("forced rollback");

    const counts = await postgres.query<{
      organizations: number;
      slugs: number;
      memberships: number;
      audits: number;
      profiles: number;
    }>(`
      select
        (select count(*)::int from public.organizations where slug = 'rollback-org') as organizations,
        (select count(*)::int from public.organization_slugs where slug = 'rollback-org') as slugs,
        (select count(*)::int from public.memberships where user_id = '${ids.rollbackProfile}') as memberships,
        (select count(*)::int from public.audit_events
          where event_type = 'organization.created'
            and payload->>'slug' = 'rollback-org') as audits,
        (select count(*)::int from public.profiles where id = '${ids.rollbackProfile}') as profiles
    `);

    expect(counts.rows[0]).toEqual({
      organizations: 0,
      slugs: 0,
      memberships: 0,
      audits: 0,
      profiles: 0,
    });

    // The connection was released and is reusable after the throw.
    expect(await currentUserIdFor(ids.owner)).toBe(ids.owner);
  });
});
