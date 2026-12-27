import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIntegrationRun } from "@/tests/support/integration-run";
import { withWorkerDatabaseRequest } from "@/lib/db/request-client";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import { claimsFor } from "@/tests/support/attachments";

const databaseUrl = process.env.DATABASE_URL;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!databaseUrl || !directDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("worker-request");

const ids = {
  owner: run.uuid(),
  staff: run.uuid(),
  rollbackProfile: run.uuid(),
} as const;

const rollbackSlug = run.slug("worker-rollback-org");

let postgres: pg.Client;

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  run.trackProfile(ids.owner);
  run.trackProfile(ids.staff);
  run.trackProfile(ids.rollbackProfile);
  run.track("organization_slugs", rollbackSlug);

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Worker Owner'),
       ($2, 'Worker Staff')`,
    [ids.owner, ids.staff],
  );
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
  }
});

describe("Worker request client against local Postgres", () => {
  it("binds tcktr_app and both claims without requiring DATABASE_SSL_CA", async () => {
    const originalCa = process.env.DATABASE_SSL_CA;
    delete process.env.DATABASE_SSL_CA;
    try {
      const rows = await withWorkerDatabaseRequest(databaseUrl, () =>
        withUserTransaction(claimsFor(ids.owner), (tx) =>
          tx.execute<{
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
          ),
        ),
      );

      expect(rows[0]).toEqual({
        current_user: "tcktr_app",
        current_user_id: ids.owner,
        claim_sub: ids.owner,
        json_sub: ids.owner,
      });
    } finally {
      if (originalCa !== undefined) {
        process.env.DATABASE_SSL_CA = originalCa;
      }
    }
  });

  it("rolls back a failed transaction and reuses the same client for a different identity", async () => {
    const outcome = await withWorkerDatabaseRequest(databaseUrl, async () => {
      const before = await withUserTransaction(claimsFor(ids.owner), (tx) =>
        tx.execute<{ pid: number }>(
          sql`select pg_backend_pid()::int as pid`,
          "objects",
        ),
      );

      await expect(
        withUserTransaction(claimsFor(ids.rollbackProfile), async (tx) => {
          await tx.execute(
            sql`select private.ensure_profile(${"Rollback User"})`,
          );
          await tx.execute(
            sql`select private.create_organization(${"Rollback Org"}, ${rollbackSlug})`,
          );
          throw new Error("forced rollback");
        }),
      ).rejects.toThrow("forced rollback");

      const after = await withUserTransaction(claimsFor(ids.staff), (tx) =>
        tx.execute<{
          pid: number;
          id: string | null;
          current_user: string;
        }>(
          sql`select
                pg_backend_pid()::int as pid,
                private.current_user_id()::text as id,
                current_user::text as current_user`,
          "objects",
        ),
      );

      return { beforePid: before[0]?.pid, after: after[0] };
    });

    expect(outcome.after).toEqual({
      pid: outcome.beforePid,
      id: ids.staff,
      current_user: "tcktr_app",
    });

    const counts = await postgres.query<{
      organizations: number;
      slugs: number;
      memberships: number;
      audits: number;
      profiles: number;
    }>(
      `
      select
        (select count(*)::int from public.organizations where slug = $1) as organizations,
        (select count(*)::int from public.organization_slugs where slug = $1) as slugs,
        (select count(*)::int from public.memberships where user_id = $2) as memberships,
        (select count(*)::int from public.audit_events
          where event_type = 'organization.created'
            and payload->>'slug' = $1) as audits,
        (select count(*)::int from public.profiles where id = $2) as profiles
    `,
      [rollbackSlug, ids.rollbackProfile],
    );

    expect(counts.rows[0]).toEqual({
      organizations: 0,
      slugs: 0,
      memberships: 0,
      audits: 0,
      profiles: 0,
    });
  });

  it("keeps concurrent Worker requests isolated on separate backend connections", async () => {
    let releaseOwner!: () => void;
    let releaseStaff!: () => void;
    const ownerReady = new Promise<void>((resolve) => {
      releaseOwner = resolve;
    });
    const staffReady = new Promise<void>((resolve) => {
      releaseStaff = resolve;
    });

    type IdentityRow = { pid: number; id: string | null };
    const identityQuery = sql`select
      pg_backend_pid()::int as pid,
      private.current_user_id()::text as id`;

    const [ownerResult, staffResult] = await Promise.all([
      withWorkerDatabaseRequest(databaseUrl, async () => {
        const first = await withUserTransaction(claimsFor(ids.owner), (tx) =>
          tx.execute<IdentityRow>(identityQuery, "objects"),
        );
        releaseOwner();
        await staffReady;
        const second = await withUserTransaction(claimsFor(ids.owner), (tx) =>
          tx.execute<IdentityRow>(identityQuery, "objects"),
        );
        return { first: first[0], second: second[0] };
      }),
      withWorkerDatabaseRequest(databaseUrl, async () => {
        const first = await withUserTransaction(claimsFor(ids.staff), (tx) =>
          tx.execute<IdentityRow>(identityQuery, "objects"),
        );
        releaseStaff();
        await ownerReady;
        const second = await withUserTransaction(claimsFor(ids.staff), (tx) =>
          tx.execute<IdentityRow>(identityQuery, "objects"),
        );
        return { first: first[0], second: second[0] };
      }),
    ]);

    expect(ownerResult.first?.id).toBe(ids.owner);
    expect(ownerResult.second?.id).toBe(ids.owner);
    expect(ownerResult.second?.pid).toBe(ownerResult.first?.pid);
    expect(staffResult.first?.id).toBe(ids.staff);
    expect(staffResult.second?.id).toBe(ids.staff);
    expect(staffResult.second?.pid).toBe(staffResult.first?.pid);
    expect(staffResult.first?.pid).not.toBe(ownerResult.first?.pid);
  });
});
