import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { teardownRunIds } from "../../../tests/global-teardown";
import { deleteRunOwnedRows } from "../../../tests/support/cleanup";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!supabaseUrl || !secretKey || !directDatabaseUrl) {
  throw new Error(
    "teardown integration tests need NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:env`",
  );
}

// A run id and address shaped exactly like the e2e fixture's, so the real
// teardown finds this simulated crashed worker and nothing else.
const runId = randomUUID().replace(/-/g, "").slice(0, 12);
const email = `e2e+${runId}-teardown@example.test`;
const slug = `e2e-${runId}-teardown`;
const runIdsDir = mkdtempSync(join(tmpdir(), "tcktr-teardown-"));

let postgres: pg.Client;
let admin: SupabaseClient;
let userId: string | undefined;
let organizationId: string | undefined;

async function count(text: string, values: unknown[]) {
  const result = await postgres.query<{ count: number }>(text, values);
  return result.rows[0]?.count ?? -1;
}

async function usersForRun() {
  const found: string[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    expect(error).toBeNull();
    const users = data?.users ?? [];
    for (const user of users) {
      if (user.email?.includes(runId)) {
        found.push(user.id);
      }
    }
    if (users.length < 200) {
      break;
    }
  }
  return found;
}

beforeAll(async () => {
  admin = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  const password = `E2e-${randomUUID()}-aA1!`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Crashed Worker Owner" },
  });
  if (error || !data.user) {
    throw new Error(`Could not create the teardown user: ${error?.message}`);
  }
  userId = data.user.id;

  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, $2)",
    [userId, "Crashed Worker Owner"],
  );

  const inserted = await postgres.query<{ id: string }>(
    "insert into public.organizations (name, slug) values ($1, $2) returning id",
    [`E2E ${runId} Teardown`, slug],
  );
  organizationId = inserted.rows[0]?.id;
  if (!organizationId) {
    throw new Error("Could not create the teardown organisation");
  }

  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, organizationId],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [organizationId, userId],
  );

  // The crashed worker's last act: its run-id file, which is what the global
  // teardown reads.
  writeFileSync(
    join(runIdsDir, `${runId}.json`),
    `${JSON.stringify({ runId }, null, 2)}\n`,
  );
});

afterAll(async () => {
  // Backstop: if an assertion failed before teardown ran, leave no fixtures.
  if (postgres && userId) {
    try {
      await deleteRunOwnedRows(postgres, {
        organizationIds: organizationId ? [organizationId] : [],
        userIds: [userId],
      });
    } catch (error) {
      console.warn(`Could not remove teardown fixtures: ${String(error)}`);
    }
  }

  if (admin && userId) {
    const { data } = await admin.auth.admin.getUserById(userId);
    if (data?.user) {
      await admin.auth.admin.deleteUser(userId);
    }
  }

  await postgres?.end();
  rmSync(runIdsDir, { recursive: true, force: true });
});

describe("global teardown backstop", () => {
  it("removes a crashed worker's memberships, profiles, organisation and auth user", async () => {
    expect(userId).toBeTruthy();
    expect(organizationId).toBeTruthy();

    // The state a crashed worker leaves behind: the membership is the FK that
    // used to make the profile delete fail.
    expect(
      await count(
        "select count(*)::int as count from public.profiles where id = $1",
        [userId],
      ),
    ).toBe(1);
    expect(
      await count(
        "select count(*)::int as count from public.memberships where user_id = $1",
        [userId],
      ),
    ).toBe(1);
    expect(
      await count(
        "select count(*)::int as count from public.organizations where id = $1",
        [organizationId],
      ),
    ).toBe(1);
    expect(await usersForRun()).toEqual([userId]);

    await teardownRunIds(runIdsDir);

    expect(await usersForRun()).toEqual([]);
    expect(
      await count(
        "select count(*)::int as count from public.profiles where id = $1",
        [userId],
      ),
    ).toBe(0);
    expect(
      await count(
        "select count(*)::int as count from public.memberships where user_id = $1",
        [userId],
      ),
    ).toBe(0);
    expect(
      await count(
        "select count(*)::int as count from public.organizations where id = $1",
        [organizationId],
      ),
    ).toBe(0);
    expect(
      await count(
        "select count(*)::int as count from public.organizations where slug like $1",
        [`e2e-${runId}-%`],
      ),
    ).toBe(0);
    expect(
      await count(
        "select count(*)::int as count from public.organization_slugs where slug = $1",
        [slug],
      ),
    ).toBe(0);
    expect(existsSync(join(runIdsDir, `${runId}.json`))).toBe(false);
  });
});
