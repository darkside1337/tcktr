import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.DATABASE_URL;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!databaseUrl || !directDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const ids = {
  owner: "94000000-0000-4000-8000-000000000001",
  org: "9a400000-0000-4000-8000-000000000001",
  audit: "94000000-0000-4000-8000-000000000002",
} as const;

const slug = "p4-audit-append-only";

let postgres: pg.Client;

// Runs one statement as tcktr_app with the JWT claims bound inside a
// transaction, the same way the request path does.
async function queryAs(
  userId: string | null,
  text: string,
  values: unknown[] = [],
) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("begin");
    await client.query("set local role tcktr_app");
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [
      userId ?? "",
    ]);
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(userId === null ? {} : { sub: userId }),
    ]);
    const result = await client.query(text, values);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

async function cleanFixtures() {
  await postgres.query(
    "alter table public.audit_events disable trigger audit_events_append_only",
  );
  try {
    await postgres.query("delete from public.audit_events where id = $1", [
      ids.audit,
    ]);
  } finally {
    await postgres.query(
      "alter table public.audit_events enable trigger audit_events_append_only",
    );
  }
  await postgres.query(
    "delete from public.memberships where organization_id = $1 or user_id = $2",
    [ids.org, ids.owner],
  );
  await postgres.query(
    "delete from public.organization_slugs where organization_id = $1",
    [ids.org],
  );
  await postgres.query("delete from public.organizations where id = $1", [
    ids.org,
  ]);
  await postgres.query("delete from public.profiles where id = $1", [
    ids.owner,
  ]);
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  await cleanFixtures();

  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, 'Audit Owner')",
    [ids.owner],
  );
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, 'Audit Org', $2)",
    [ids.org, slug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, ids.org],
  );
  await postgres.query(
    "insert into public.memberships (organization_id, user_id, role, status) values ($1, $2, 'owner', 'active')",
    [ids.org, ids.owner],
  );
  await postgres.query(
    `insert into public.audit_events
       (id, organization_id, actor_user_id, actor_type, entity_type, entity_id, event_type, payload)
     values ($1, $2, $3, 'user', 'organization', $2, 'organization.created', '{}'::jsonb)`,
    [ids.audit, ids.org, ids.owner],
  );
});

afterAll(async () => {
  await cleanFixtures();
  await postgres?.end();
});

describe("audit_events append-only", () => {
  it("does not grant tcktr_app UPDATE or DELETE", async () => {
    const result = await postgres.query<{
      can_update: boolean;
      can_delete: boolean;
    }>(
      `select has_table_privilege('tcktr_app', 'public.audit_events', 'update') as can_update,
              has_table_privilege('tcktr_app', 'public.audit_events', 'delete') as can_delete`,
    );

    // Grants, not the trigger, are the first barrier; 42501 alone cannot tell
    // them apart, so assert the privilege surface directly.
    expect(result.rows[0]).toEqual({ can_update: false, can_delete: false });
  });

  it("denies tcktr_app UPDATE and DELETE at the privilege layer", async () => {
    // tcktr_app holds INSERT and SELECT only, so the statement fails before
    // RLS or the trigger is reached.
    await expect(
      queryAs(
        ids.owner,
        "update public.audit_events set payload = '{}'::jsonb where id = $1",
        [ids.audit],
      ),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      queryAs(ids.owner, "delete from public.audit_events where id = $1", [
        ids.audit,
      ]),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("raises 42501 from the trigger for the migration role and leaves it enabled", async () => {
    await expect(
      postgres.query(
        "update public.audit_events set payload = '{}'::jsonb where id = $1",
        [ids.audit],
      ),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      postgres.query("delete from public.audit_events where id = $1", [
        ids.audit,
      ]),
    ).rejects.toMatchObject({ code: "42501" });

    const trigger = await postgres.query<{ tgenabled: string }>(
      "select tgenabled from pg_trigger where tgname = 'audit_events_append_only'",
    );
    expect(trigger.rows).toEqual([{ tgenabled: "O" }]);

    const surviving = await postgres.query<{ count: number }>(
      "select count(*)::int as count from public.audit_events where id = $1",
      [ids.audit],
    );
    expect(surviving.rows[0]?.count).toBe(1);
  });
});
