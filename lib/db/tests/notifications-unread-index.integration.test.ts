import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

describe("notifications unread partial index", () => {
  let postgres: pg.Client;

  beforeAll(async () => {
    postgres = new pg.Client({ connectionString: directDatabaseUrl });
    await postgres.connect();
  });

  afterAll(async () => {
    await postgres.end();
  });

  it("indexes unread notifications by recipient", async () => {
    const result = await postgres.query<{ indexdef: string }>(
      `select indexdef
       from pg_indexes
       where schemaname = 'public'
         and tablename = 'notifications'
         and indexname = 'notifications_recipient_user_id_unread_idx'`,
    );
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.indexdef).toContain("(recipient_user_id)");
    expect(result.rows[0]?.indexdef).toContain("WHERE (read_at IS NULL)");
  });
});
