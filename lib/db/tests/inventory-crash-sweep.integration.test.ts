import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DELETE_SPEC_TABLES,
  TRACKED_TABLES,
} from "../../../tests/support/cleanup";
import { sweepIntegrationMarkers } from "../../../tests/support/integration-global-setup";
import {
  createIntegrationAdminClient,
  createIntegrationRun,
} from "../../../tests/support/integration-run";
import { INTEGRATION_OWNER_FILE } from "../../../tests/support/integration-run-dir";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:env`",
  );
}

let postgres: pg.Client;

function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

function expectParity(label: string, actual: readonly string[]) {
  expect(new Set(actual).size, `${label} has duplicate tables`).toBe(
    actual.length,
  );
  expect(sorted(actual)).toEqual(sorted(TRACKED_TABLES));
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterAll(async () => {
  await postgres?.end();
});

describe("table inventory parity", () => {
  it("live public tables, cleanup inventories and the db gate agree", async () => {
    // Live schema: public tables only (drizzle lives in its own schema);
    // drop any system tables if the local stack ever adds some.
    const live = await postgres.query<{ name: string }>(
      `select c.relname as name
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p')
        order by 1`,
    );
    const liveTables = live.rows
      .map((row) => row.name)
      .filter(
        (name) =>
          !name.startsWith("pg_") && !name.toLowerCase().includes("drizzle"),
      );

    // Gate expectations are parsed from its source, never executed.
    const gateSource = readFileSync(
      fileURLToPath(new URL("../../../scripts/db/gate.mts", import.meta.url)),
      "utf8",
    );
    const block = /const expectedTables = \[([\s\S]*?)\];/.exec(
      gateSource,
    )?.[1];
    if (!block) {
      throw new Error("could not find expectedTables in scripts/db/gate.mts");
    }
    const gateTables = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);

    expectParity("TRACKED_TABLES", TRACKED_TABLES);
    expectParity("DELETE_SPEC_TABLES", DELETE_SPEC_TABLES);
    expectParity("gate expectedTables", gateTables);
    expectParity("live public tables", liveTables);

    // FK deletion order is part of the contract too.
    expect(DELETE_SPEC_TABLES).toEqual(TRACKED_TABLES);
  });
});

describe("integration marker crash sweep", () => {
  const run = createIntegrationRun("phase4-sweep");
  const slug = run.slug("sweep");
  const markersDir = mkdtempSync(join(tmpdir(), "tcktr-sweep-"));

  let userId: string | undefined;
  let organizationId: string | undefined;

  async function count(text: string, values: unknown[]) {
    const result = await postgres.query<{ count: number }>(text, values);
    return result.rows[0]?.count ?? -1;
  }

  beforeAll(async () => {
    const user = await run.createConfirmedUser("sweep");
    userId = user.id;
    run.trackProfile(userId);

    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, $2)",
      [userId, "Crashed Sweep Owner"],
    );

    const inserted = await postgres.query<{ id: string }>(
      "insert into public.organizations (name, slug) values ($1, $2) returning id",
      [`E2E ${run.id} Sweep`, slug],
    );
    organizationId = inserted.rows[0]?.id;
    if (!organizationId) {
      throw new Error("Could not create the sweep organisation");
    }
    run.trackOrganization(organizationId);
    run.track("organization_slugs", slug);

    await postgres.query(
      "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
      [slug, organizationId],
    );
    const membership = await postgres.query<{ id: string }>(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, 'owner', 'active') returning id`,
      [organizationId, userId],
    );
    if (membership.rows[0]) {
      run.track("memberships", membership.rows[0].id);
    }

    // Simulate the crashed run: its marker snapshot and journal now sit in a
    // stray directory, away from the run's own cleanup path.
    copyFileSync(run.markerPath, join(markersDir, `${run.id}.json`));
    copyFileSync(run.journalPath, join(markersDir, `${run.id}.journal`));
    rmSync(run.markerPath, { force: true });
    rmSync(run.journalPath, { force: true });
  });

  afterAll(async () => {
    // Idempotent backstop: if the sweep already cleaned up, this is a no-op.
    try {
      await run.cleanup({ db: postgres });
    } finally {
      rmSync(markersDir, { recursive: true, force: true });
      rmSync(run.markerPath, { force: true });
      rmSync(run.journalPath, { force: true });
    }
  });

  it("removes the crashed marker and every row and auth user it owned", async () => {
    expect(userId).toBeTruthy();
    expect(organizationId).toBeTruthy();
    expect(existsSync(join(markersDir, `${run.id}.json`))).toBe(true);
    expect(
      await count(
        "select count(*)::int as count from public.profiles where id = $1",
        [userId],
      ),
    ).toBe(1);

    await sweepIntegrationMarkers(markersDir);

    expect(existsSync(join(markersDir, `${run.id}.json`))).toBe(false);
    expect(existsSync(join(markersDir, `${run.id}.journal`))).toBe(false);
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
        "select count(*)::int as count from public.organization_slugs where slug = $1",
        [slug],
      ),
    ).toBe(0);

    const admin = createIntegrationAdminClient();
    const surviving: string[] = [];
    for (let page = 1; ; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({
        page,
        perPage: 200,
      });
      expect(error).toBeNull();
      const users = data?.users ?? [];
      for (const user of users) {
        if (user.id === userId) {
          surviving.push(user.id);
        }
      }
      if (users.length < 200) {
        break;
      }
    }
    expect(surviving).toEqual([]);
  });

  it("recovers a run from its journal alone", async () => {
    const journalOnly = createIntegrationRun("journal-only");
    const user = await journalOnly.createConfirmedUser("journal-only");
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, $2)",
      [user.id, "Journal Only Owner"],
    );
    journalOnly.trackProfile(user.id);

    // Crash after the marker is gone but before the journal is: the journal
    // alone must still recover every id.
    copyFileSync(
      journalOnly.journalPath,
      join(markersDir, `${journalOnly.id}.journal`),
    );
    rmSync(journalOnly.markerPath, { force: true });
    rmSync(journalOnly.journalPath, { force: true });

    await sweepIntegrationMarkers(markersDir);

    expect(existsSync(join(markersDir, `${journalOnly.id}.journal`))).toBe(
      false,
    );
    expect(
      await count(
        "select count(*)::int as count from public.profiles where id = $1",
        [user.id],
      ),
    ).toBe(0);
  });

  it("sweeps a dead-run directory and leaves a live-owner directory untouched", async () => {
    const deadRun = createIntegrationRun("dead-run-sweep");
    const deadUser = await deadRun.createConfirmedUser("dead-run-sweep");
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, $2)",
      [deadUser.id, "Dead Run Owner"],
    );
    deadRun.trackProfile(deadUser.id);

    const deadDir = join(markersDir, "dead-invocation");
    mkdirSync(deadDir, { recursive: true });
    copyFileSync(deadRun.markerPath, join(deadDir, `${deadRun.id}.json`));
    copyFileSync(deadRun.journalPath, join(deadDir, `${deadRun.id}.journal`));
    writeFileSync(join(deadDir, INTEGRATION_OWNER_FILE), "999999999\n");
    rmSync(deadRun.markerPath, { force: true });
    rmSync(deadRun.journalPath, { force: true });

    const liveRun = createIntegrationRun("live-run-sweep");
    const liveUser = await liveRun.createConfirmedUser("live-run-sweep");
    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, $2)",
      [liveUser.id, "Live Run Owner"],
    );
    liveRun.trackProfile(liveUser.id);

    const liveDir = join(markersDir, "live-invocation");
    mkdirSync(liveDir, { recursive: true });
    copyFileSync(liveRun.markerPath, join(liveDir, `${liveRun.id}.json`));
    copyFileSync(liveRun.journalPath, join(liveDir, `${liveRun.id}.journal`));
    writeFileSync(join(liveDir, INTEGRATION_OWNER_FILE), `${process.pid}\n`);
    rmSync(liveRun.markerPath, { force: true });
    rmSync(liveRun.journalPath, { force: true });

    try {
      await sweepIntegrationMarkers(markersDir);

      expect(existsSync(join(deadDir, `${deadRun.id}.json`))).toBe(false);
      expect(existsSync(join(deadDir, `${deadRun.id}.journal`))).toBe(false);
      expect(
        await count(
          "select count(*)::int as count from public.profiles where id = $1",
          [deadUser.id],
        ),
      ).toBe(0);

      expect(existsSync(join(liveDir, `${liveRun.id}.json`))).toBe(true);
      expect(existsSync(join(liveDir, `${liveRun.id}.journal`))).toBe(true);
      expect(
        await count(
          "select count(*)::int as count from public.profiles where id = $1",
          [liveUser.id],
        ),
      ).toBe(1);
    } finally {
      // The live-owned marker must remain untouched by the sweep; clean it up
      // explicitly so this test does not leak rows/markers.
      await liveRun.cleanup({ db: postgres });
      rmSync(liveDir, { recursive: true, force: true });
      rmSync(deadDir, { recursive: true, force: true });
    }
  });

  it("rejects on an unparseable marker and leaves the file in place", async () => {
    const badPath = join(markersDir, "unparseable.json");
    writeFileSync(badPath, "{not json\n");

    await expect(sweepIntegrationMarkers(markersDir)).rejects.toThrow(
      /unparseable\.json/,
    );
    expect(existsSync(badPath)).toBe(true);
  });
});
