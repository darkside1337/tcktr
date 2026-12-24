import { randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

describe("default privileges on private functions", () => {
  let postgres: pg.Client;

  beforeAll(async () => {
    postgres = new pg.Client({ connectionString: directDatabaseUrl });
    await postgres.connect();
  });

  afterAll(async () => {
    await postgres.end();
  });

  it("does not grant EXECUTE on a newly created private function to authenticated or tcktr_app", async () => {
    const name = `__r4_default_priv_${randomBytes(8).toString("hex")}`;
    try {
      await postgres.query("begin");
      await postgres.query(
        `create function private.${name}() returns integer
           language sql
           as $$ select 1 $$`,
      );
      const result = await postgres.query<{
        authenticated_execute: boolean;
        anon_execute: boolean;
        tcktr_app_execute: boolean;
        postgres_execute: boolean;
      }>(
        `select has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
                has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
                has_function_privilege('tcktr_app', p.oid, 'EXECUTE') as tcktr_app_execute,
                has_function_privilege('postgres', p.oid, 'EXECUTE') as postgres_execute
           from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'private' and p.proname = $1`,
        [name],
      );
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]).toEqual({
        authenticated_execute: false,
        anon_execute: false,
        tcktr_app_execute: false,
        postgres_execute: true,
      });
    } finally {
      await postgres.query("rollback");
    }
  });
});
