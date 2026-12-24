import { sql, type SQL } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import { createIntegrationRun } from "@/tests/support/integration-run";
import { claimsFor, sqlState } from "@/tests/support/attachments";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("notifications-update-grant");
const ids = {
  organizationId: run.uuid(),
  userId: run.uuid(),
  notificationId: run.uuid(),
} as const;

let postgres: pg.Client;

async function rejectedUpdate(statement: SQL): Promise<unknown> {
  try {
    await withUserTransaction(claimsFor(ids.userId), (tx) =>
      tx.execute(statement, "objects"),
    );
  } catch (error) {
    return error;
  }
  throw new Error("expected the update to be rejected");
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  const slug = run.slug("notif-update-grant");
  run.trackOrganization(ids.organizationId);
  run.trackProfile(ids.userId);
  run.track("notifications", ids.notificationId);
  run.track("organization_slugs", slug);

  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, 'Grant Owner')",
    [ids.userId],
  );
  await postgres.query(
    "insert into public.organizations (id, name, slug, next_ticket_number) values ($1, $2, $3, 2)",
    [ids.organizationId, `Grant org ${run.id}`, slug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, ids.organizationId],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [ids.organizationId, ids.userId],
  );
  await postgres.query(
    `insert into public.notifications
       (id, recipient_user_id, organization_id, ticket_id, type, payload, created_at)
     values ($1, $2, $3, null, 'ticket.status_changed', '{}'::jsonb, '2026-12-16T09:00:00Z')`,
    [ids.notificationId, ids.userId, ids.organizationId],
  );
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
  }
});

describe("notifications UPDATE column grant", () => {
  it("rejects changing notification metadata as tcktr_app while keeping the row intact", async () => {
    const before = await postgres.query<{
      type: string;
      payload: Record<string, unknown>;
      created_at: Date;
      read_at: Date | null;
    }>(
      "select type, payload, created_at, read_at from public.notifications where id = $1",
      [ids.notificationId],
    );

    const statements = [
      sql`update public.notifications
             set type = 'ticket.assigned'
           where id = ${ids.notificationId}`,
      sql`update public.notifications
             set payload = '{"tampered":true}'::jsonb
           where id = ${ids.notificationId}`,
      sql`update public.notifications
             set created_at = created_at - interval '1 day'
           where id = ${ids.notificationId}`,
    ];
    for (const statement of statements) {
      const error = await rejectedUpdate(statement);
      expect(sqlState(error)).toBe("42501");
    }

    const after = await postgres.query(
      "select type, payload, created_at, read_at from public.notifications where id = $1",
      [ids.notificationId],
    );
    expect(after.rows[0]).toEqual(before.rows[0]);
  });

  it("allows updating only read_at as tcktr_app", async () => {
    const rows = await withUserTransaction(claimsFor(ids.userId), (tx) =>
      tx.execute<{ id: string; read_at: Date | string | null }>(
        sql`update public.notifications
               set read_at = now()
             where id = ${ids.notificationId}
            returning id, read_at`,
        "objects",
      ),
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(ids.notificationId);
    expect(rows[0]?.read_at).not.toBeNull();
  });
});
