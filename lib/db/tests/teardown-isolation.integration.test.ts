import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { teardownRunIds } from "../../../tests/global-teardown";
import {
  createIntegrationRun,
  type IntegrationRun,
} from "../../../tests/support/integration-run";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:env`",
  );
}

let postgres: pg.Client;
const runA = createIntegrationRun("teardown-isolation-a");
const runB = createIntegrationRun("teardown-isolation-b");
const dirA = mkdtempSync(join(tmpdir(), "tcktr-teardown-a-"));
const dirB = mkdtempSync(join(tmpdir(), "tcktr-teardown-b-"));
let userA: string;
let userB: string;

async function count(text: string, values: unknown[]) {
  const result = await postgres.query<{ count: number }>(text, values);
  return result.rows[0]?.count ?? -1;
}

async function createOwnedUser(run: IntegrationRun, key: string) {
  const user = await run.createConfirmedUser(key);
  run.trackProfile(user.id);
  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, $2)",
    [user.id, `Teardown isolation ${key}`],
  );
  return user.id;
}

function writeMarker(dir: string, run: IntegrationRun) {
  writeFileSync(
    join(dir, `${run.id}.json`),
    `${JSON.stringify({ runId: run.id }, null, 2)}\n`,
  );
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  userA = await createOwnedUser(runA, "a");
  userB = await createOwnedUser(runB, "b");
  writeMarker(dirA, runA);
  writeMarker(dirB, runB);
});

afterAll(async () => {
  // Idempotent backstop for whichever run the test did not tear down.
  try {
    await runA.cleanup({ db: postgres });
    await runB.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
    rmSync(dirA, { recursive: true, force: true });
    rmSync(dirB, { recursive: true, force: true });
  }
});

describe("Playwright teardown marker isolation", () => {
  it("tears down only the run whose marker directory it reads", async () => {
    expect(
      await count(
        "select count(*)::int as count from auth.users where id = $1",
        [userA],
      ),
    ).toBe(1);
    expect(
      await count(
        "select count(*)::int as count from auth.users where id = $1",
        [userB],
      ),
    ).toBe(1);

    await teardownRunIds(dirA);

    expect(
      await count(
        "select count(*)::int as count from auth.users where id = $1",
        [userA],
      ),
    ).toBe(0);
    expect(
      await count(
        "select count(*)::int as count from public.profiles where id = $1",
        [userA],
      ),
    ).toBe(0);

    // The overlapping run is untouched: its marker, auth user and profile stay.
    expect(
      await count(
        "select count(*)::int as count from auth.users where id = $1",
        [userB],
      ),
    ).toBe(1);
    expect(
      await count(
        "select count(*)::int as count from public.profiles where id = $1",
        [userB],
      ),
    ).toBe(1);

    await teardownRunIds(dirB);

    expect(
      await count(
        "select count(*)::int as count from auth.users where id = $1",
        [userB],
      ),
    ).toBe(0);
  });
});
