import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "@/lib/db/client";
import { createIntegrationRun } from "@/tests/support/integration-run";
import { ForbiddenError } from "@/lib/observability/errors";
import { ensureProfile, type ProfileUser } from "@/lib/auth/ensure-profile";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("ensure-profile");

const ids = {
  fullName: run.uuid(),
  emailOnly: run.uuid(),
  noName: run.uuid(),
} as const;

for (const id of Object.values(ids)) {
  run.trackProfile(id);
}

let postgres: pg.Client;

function profileUser(overrides: Partial<ProfileUser>): ProfileUser {
  return {
    id: ids.fullName,
    email: undefined,
    user_metadata: {},
    ...overrides,
  };
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
  await getPool().end();
});

describe("ensureProfile", () => {
  it("is idempotent and applies the display-name fallback order", async () => {
    const fullName = profileUser({
      id: ids.fullName,
      email: "ada@example.test",
      user_metadata: { full_name: "Ada Lovelace" },
    });
    const emailOnly = profileUser({
      id: ids.emailOnly,
      email: "grace.hopper@example.test",
    });
    const noName = profileUser({ id: ids.noName });

    await ensureProfile(fullName);
    await ensureProfile(fullName);
    await ensureProfile(emailOnly);
    await ensureProfile(noName);

    const rows = await postgres.query<{ id: string; display_name: string }>(
      `select id, display_name from public.profiles where id = any($1::uuid[])`,
      [[ids.fullName, ids.emailOnly, ids.noName]],
    );

    expect(rows.rows).toHaveLength(3);
    expect(
      Object.fromEntries(rows.rows.map((row) => [row.id, row.display_name])),
    ).toEqual({
      [ids.fullName]: "Ada Lovelace",
      [ids.emailOnly]: "grace.hopper",
      [ids.noName]: "User",
    });
  });

  it("provisions exactly one profile when two calls race for the same new user", async () => {
    const raceId = run.uuid();
    run.trackProfile(raceId);
    const user = profileUser({ id: raceId });

    await Promise.all([ensureProfile(user), ensureProfile(user)]);

    const rows = await postgres.query<{ display_name: string }>(
      "select display_name from public.profiles where id = $1",
      [raceId],
    );
    expect(rows.rows).toEqual([{ display_name: "User" }]);
  });

  it("rejects a deleted profile with ForbiddenError and leaves it unchanged", async () => {
    const deletedId = run.uuid();
    run.trackProfile(deletedId);
    await postgres.query(
      "insert into public.profiles (id, display_name, is_deleted) values ($1, 'Deleted User', true)",
      [deletedId],
    );

    await expect(
      ensureProfile(profileUser({ id: deletedId, email: "gone@example.test" })),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const row = await postgres.query<{
      display_name: string;
      is_deleted: boolean;
    }>("select display_name, is_deleted from public.profiles where id = $1", [
      deletedId,
    ]);
    expect(row.rows[0]).toEqual({
      display_name: "Deleted User",
      is_deleted: true,
    });
  });
});
