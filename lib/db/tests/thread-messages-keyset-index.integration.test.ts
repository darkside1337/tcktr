import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

describe("thread messages keyset index", () => {
  let postgres: pg.Client;

  beforeAll(async () => {
    postgres = new pg.Client({ connectionString: directDatabaseUrl });
    await postgres.connect();
  });

  afterAll(async () => {
    await postgres.end();
  });

  it("indexes messages by organisation, ticket, created_at and id", async () => {
    const result = await postgres.query<{ indexdef: string }>(
      `select indexdef
       from pg_indexes
       where schemaname = 'public'
         and tablename = 'messages'
         and indexname = 'messages_organization_id_ticket_id_created_at_id_idx'`,
    );
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.indexdef).toContain(
      "(organization_id, ticket_id, created_at, id)",
    );
  });
});
