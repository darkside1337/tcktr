import { existsSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../db/client";
import { ensureProfile, type ProfileUser } from "../ensure-profile";

if (existsSync(".env.test")) {
  process.loadEnvFile(".env.test");
}

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const ids = {
  fullName: "90000000-0000-4000-8000-000000000011",
  emailOnly: "90000000-0000-4000-8000-000000000012",
  noName: "90000000-0000-4000-8000-000000000013",
} as const;

let postgres: pg.Client;

function profileUser(overrides: Partial<ProfileUser>): ProfileUser {
  return {
    id: ids.fullName,
    email: undefined,
    user_metadata: {},
    ...overrides,
  };
}

async function cleanProfiles() {
  await postgres.query(
    `delete from public.profiles where id = any($1::uuid[])`,
    [[ids.fullName, ids.emailOnly, ids.noName]],
  );
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  await cleanProfiles();
});

afterAll(async () => {
  await cleanProfiles();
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
});
