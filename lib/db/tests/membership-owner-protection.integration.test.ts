import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import { getPool } from "../client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../with-user-transaction";

// Ponytail audit finding 1: the active owner row must not be movable, even by
// an admin whose RLS predicate covers every membership in the organisation.

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("membership-owner-protection");

const ids = {
  organization: run.uuid(),
  owner: run.uuid(),
  admin: run.uuid(),
  customer: run.uuid(),
  intruder: run.uuid(),
  membershipOwner: run.uuid(),
  membershipAdmin: run.uuid(),
  membershipCustomer: run.uuid(),
} as const;

const organizationSlug = run.slug("owner-protection");

let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

type Attempt<T> =
  { status: "resolved"; value: T } | { status: "rejected"; error: unknown };

async function attempt<T>(statement: () => Promise<T>): Promise<Attempt<T>> {
  try {
    return { status: "resolved", value: await statement() };
  } catch (error) {
    return { status: "rejected", error };
  }
}

async function membershipOwnerOf(membershipId: string): Promise<string> {
  const result = await postgres.query<{ user_id: string }>(
    "select user_id from public.memberships where id = $1",
    [membershipId],
  );
  return result.rows[0]?.user_id ?? "";
}

function errorCode(error: unknown): string | undefined {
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

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  run.trackOrganization(ids.organization);
  for (const id of [ids.owner, ids.admin, ids.customer, ids.intruder]) {
    run.trackProfile(id);
  }
  for (const id of [
    ids.membershipOwner,
    ids.membershipAdmin,
    ids.membershipCustomer,
  ]) {
    run.track("memberships", id);
  }
  run.track("organization_slugs", organizationSlug);

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Owner'), ($2, 'Admin'), ($3, 'Customer'), ($4, 'Intruder')`,
    [ids.owner, ids.admin, ids.customer, ids.intruder],
  );
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [ids.organization, "Owner protection", organizationSlug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [organizationSlug, ids.organization],
  );
  await postgres.query(
    `insert into public.memberships (id, organization_id, user_id, role, status) values
       ($1, $4, $5, 'owner', 'active'),
       ($2, $4, $6, 'admin', 'active'),
       ($3, $4, $7, 'customer', 'active')`,
    [
      ids.membershipOwner,
      ids.membershipAdmin,
      ids.membershipCustomer,
      ids.organization,
      ids.owner,
      ids.admin,
      ids.customer,
    ],
  );
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
  await getPool().end();
});

describe("active owner membership protection", () => {
  it("an admin can update an ordinary member but cannot move the active owner row to another user", async () => {
    // Control: the admin's RLS predicate really does cover ordinary rows, so a
    // rejection below is the owner guard and not a broken fixture.
    const control = await withUserTransaction(claimsFor(ids.admin), (tx) =>
      tx.execute<{ id: string }>(
        sql`update public.memberships set role = 'agent'
            where id = ${ids.membershipCustomer} returning id`,
        "objects",
      ),
    );
    expect(control.map((row) => row.id)).toEqual([ids.membershipCustomer]);

    const outcome = await attempt(() =>
      withUserTransaction(claimsFor(ids.admin), (tx) =>
        tx.execute<{ id: string; user_id: string }>(
          sql`update public.memberships set user_id = ${ids.intruder}
              where id = ${ids.membershipOwner} returning id, user_id`,
          "objects",
        ),
      ),
    );

    // Accept any of the three legitimate fixes: the update is rejected, it
    // matches zero rows, or it leaves the owner row unchanged. What must never
    // happen is the owner row ending up on another user.
    expect(await membershipOwnerOf(ids.membershipOwner)).toBe(ids.owner);
    if (outcome.status === "resolved") {
      expect(outcome.value.map((row) => row.user_id)).not.toContain(
        ids.intruder,
      );
    }
  });

  it("an admin can still change a non-owner role and status, but not the active owner role or status", async () => {
    const updated = await withUserTransaction(claimsFor(ids.admin), (tx) =>
      tx.execute<{ id: string; role: string; status: string }>(
        sql`update public.memberships
               set role = 'agent', status = 'suspended'
               where id = ${ids.membershipCustomer}
               returning id, role, status`,
        "objects",
      ),
    );
    expect(updated).toEqual([
      { id: ids.membershipCustomer, role: "agent", status: "suspended" },
    ]);

    for (const statement of [
      sql`update public.memberships set role = 'admin'
          where id = ${ids.membershipOwner}`,
      sql`update public.memberships set status = 'suspended'
          where id = ${ids.membershipOwner}`,
    ]) {
      const outcome = await attempt(() =>
        withUserTransaction(claimsFor(ids.admin), (tx) =>
          tx.execute(statement, "objects"),
        ),
      );
      expect(outcome.status).toBe("rejected");
      if (outcome.status === "rejected") {
        expect(errorCode(outcome.error)).toBe("23514");
      }
    }

    const owner = await postgres.query<{ role: string; status: string }>(
      "select role, status from public.memberships where id = $1",
      [ids.membershipOwner],
    );
    expect(owner.rows).toEqual([{ role: "owner", status: "active" }]);
  });

  it("the trigger rejects direct identity changes on the active owner row", async () => {
    const attempts = [
      { column: "id", value: run.uuid() },
      { column: "user_id", value: ids.intruder },
      { column: "organization_id", value: run.uuid() },
    ];
    for (const { column, value } of attempts) {
      const outcome = await attempt(() =>
        postgres.query(
          `update public.memberships set ${column} = $1 where id = $2`,
          [value, ids.membershipOwner],
        ),
      );
      expect(outcome.status).toBe("rejected");
      if (outcome.status === "rejected") {
        expect(errorCode(outcome.error)).toBe("23514");
      }
    }

    const owner = await postgres.query<{
      id: string;
      organization_id: string;
      user_id: string;
    }>(
      "select id, organization_id, user_id from public.memberships where id = $1",
      [ids.membershipOwner],
    );
    expect(owner.rows).toEqual([
      {
        id: ids.membershipOwner,
        organization_id: ids.organization,
        user_id: ids.owner,
      },
    ]);

    const updated = await postgres.query<{ status: string }>(
      "update public.memberships set status = 'suspended' where id = $1 returning status",
      [ids.membershipCustomer],
    );
    expect(updated.rows).toEqual([{ status: "suspended" }]);
    await postgres.query(
      "update public.memberships set status = 'active' where id = $1",
      [ids.membershipCustomer],
    );
  });
});
