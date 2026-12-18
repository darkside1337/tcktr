import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { requiredEnv } from "../../../tests/support/env";

const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");

describe("pending attachment expiry partial index", () => {
  let postgres: pg.Client;

  beforeAll(async () => {
    postgres = new pg.Client({ connectionString: directDatabaseUrl });
    await postgres.connect();
  });

  afterAll(async () => {
    await postgres.end();
  });

  it("indexes stale pending attachments by created_at and id", async () => {
    const result = await postgres.query<{ indexdef: string }>(
      `select indexdef
       from pg_indexes
       where schemaname = 'public'
         and tablename = 'message_attachments'
         and indexname = 'message_attachments_pending_expiry_idx'`,
    );
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.indexdef).toContain("(created_at, id)");
    expect(result.rows[0]?.indexdef).toContain(
      "WHERE (status = 'pending'::text)",
    );
  });
});
