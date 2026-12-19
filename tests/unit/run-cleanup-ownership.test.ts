import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Run } from "@/tests/support/run";

type Statement = { sql: string; values?: unknown[] };

function runWithDatabase(query: (sql: string) => Promise<{ rows: unknown[] }>) {
  const statements: Statement[] = [];
  const db = {
    query: vi.fn(async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      return query(sql);
    }),
  };
  const run = new Run();
  (run as any).env = {
    supabaseUrl: "http://localhost:54321",
    secretKey: "k",
    directDatabaseUrl: "postgresql://u:p@localhost:54322/postgres",
  };
  (run as any).adminClient = {
    storage: { from: () => ({ remove: async () => ({ error: null }) }) },
  };
  (run as any).userIds = ["u1"];
  (run as any).tracked = new Map([["organizations", new Set(["org-tracked"])]]);
  return { run, db: db as never, statements };
}

describe("Run.deleteRows ownership", () => {
  it("deletes only tracked organizations and never runs discovery", async () => {
    const { run, db, statements } = runWithDatabase(async () => ({ rows: [] }));

    await (run as any).deleteRows(db);

    const sql = statements.map((statement) => statement.sql);
    expect(
      sql.some(
        (value) =>
          value.includes("from public.organization_slugs where slug like") ||
          value.includes("not (user_id"),
      ),
    ).toBe(false);

    const organizationDelete = statements.find((statement) =>
      statement.sql.startsWith("delete from public.organizations"),
    );
    expect(organizationDelete?.values).toEqual([["org-tracked"]]);
  });
});

describe("Run.cleanup marker retention", () => {
  let markerDir: string;
  let savedRunDir: string | undefined;

  beforeEach(() => {
    savedRunDir = process.env.TCKTR_E2E_RUN_DIR;
    markerDir = mkdtempSync(join(tmpdir(), "tcktr-run-marker-"));
    process.env.TCKTR_E2E_RUN_DIR = markerDir;
  });

  afterEach(() => {
    if (savedRunDir === undefined) {
      delete process.env.TCKTR_E2E_RUN_DIR;
    } else {
      process.env.TCKTR_E2E_RUN_DIR = savedRunDir;
    }
    rmSync(markerDir, { recursive: true, force: true });
  });

  function startRun() {
    const run = new Run();
    const marker = join(markerDir, `${run.id}.json`);
    writeFileSync(marker, `${JSON.stringify({ runId: run.id })}\n`);
    const deleteUser = vi.fn(async () => ({ error: null }));
    (run as any).env = {
      supabaseUrl: "http://localhost:54321",
      secretKey: "k",
      directDatabaseUrl: "postgresql://u:p@localhost:54322/postgres",
    };
    (run as any).adminClient = {
      storage: { from: () => ({ remove: async () => ({ error: null }) }) },
      auth: { admin: { deleteUser } },
    };
    return { run, marker, deleteUser };
  }

  it("removes the marker after a successful cleanup", async () => {
    const { run, marker, deleteUser } = startRun();
    (run as any).userIds = ["u1"];

    await run.cleanup();

    expect(deleteUser).toHaveBeenCalledWith("u1");
    expect(existsSync(marker)).toBe(false);
  });

  it("keeps the marker for teardown recovery when the test failed", async () => {
    const { run, marker, deleteUser } = startRun();
    (run as any).userIds = ["u1"];

    await run.cleanup({ keepMarker: true });

    // Users are still deleted; only the marker survives to carry the run id.
    expect(deleteUser).toHaveBeenCalledWith("u1");
    expect(existsSync(marker)).toBe(true);
  });

  it("stays fatal and keeps the marker when row deletion fails", async () => {
    const { run, marker } = startRun();
    (run as any).pgUsed = true;
    (run as any).userIds = ["u1"];
    (run as any).pgFacade = {
      query: vi.fn(async () => {
        throw new Error("delete boom");
      }),
    };

    await expect(run.cleanup({ keepMarker: true })).rejects.toThrow(
      "delete boom",
    );
    expect(existsSync(marker)).toBe(true);
  });
});

describe("Run.trackOrganizationBySlug", () => {
  it("tracks the organization the UI created", async () => {
    const run = new Run();
    const query = vi.fn(async () => ({ rows: [{ id: "org-ui" }] }));
    Object.defineProperty(run, "pg", { value: { query } });

    await expect(run.trackOrganizationBySlug("e2e-run-ui")).resolves.toBe(
      "org-ui",
    );
    expect(query).toHaveBeenCalledWith(
      "select id from public.organizations where slug = $1",
      ["e2e-run-ui"],
    );
    expect((run as any).tracked.get("organizations")).toContain("org-ui");
  });

  it("fails loudly when the slug has no organization", async () => {
    const run = new Run();
    Object.defineProperty(run, "pg", {
      value: { query: vi.fn(async () => ({ rows: [] })) },
    });

    await expect(
      run.trackOrganizationBySlug("e2e-run-missing"),
    ).rejects.toThrow("e2e-run-missing");
  });
});
