import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createIntegrationRun } from "@/tests/support/integration-run";
import { INTEGRATION_RUN_DIR_ENV } from "@/tests/support/integration-run-dir";

type Statement = { sql: string; values?: unknown[] };

function fakeDatabase(
  options: {
    respond?: (sql: string) => { rows: unknown[] } | undefined;
    onQuery?: (sql: string) => void;
  } = {},
) {
  const statements: Statement[] = [];
  const query = async (sql: string, values?: unknown[]) => {
    statements.push({ sql, values });
    options.onQuery?.(sql);
    return options.respond?.(sql) ?? { rows: [] };
  };
  return { db: { query } as never, statements };
}

const roots: string[] = [];
let previousRunDir: string | undefined;

beforeEach(() => {
  previousRunDir = process.env[INTEGRATION_RUN_DIR_ENV];
  const root = mkdtempSync(join(tmpdir(), "tcktr-int-run-cleanup-"));
  roots.push(root);
  process.env[INTEGRATION_RUN_DIR_ENV] = root;
});

afterEach(() => {
  if (previousRunDir === undefined) {
    delete process.env[INTEGRATION_RUN_DIR_ENV];
  } else {
    process.env[INTEGRATION_RUN_DIR_ENV] = previousRunDir;
  }
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

function discoverySql(sql: string): boolean {
  return (
    sql.includes("from public.organization_slugs where slug like") ||
    sql.includes("not (user_id")
  );
}

describe("IntegrationRun.cleanup ownership", () => {
  it("deletes only tracked organizations and never runs discovery", async () => {
    const run = createIntegrationRun("ownership");
    run.trackOrganization("org-tracked");

    const { db, statements } = fakeDatabase({
      respond: (sql) => {
        // If discovery ran, it would claim these and widen the delete.
        if (sql.includes("from public.organization_slugs where slug like")) {
          return { rows: [{ organization_id: "org-discovered" }] };
        }
        if (sql.includes("not (user_id")) {
          return { rows: [] };
        }
        if (sql.includes("from public.memberships")) {
          return { rows: [{ organization_id: "org-member" }] };
        }
        return undefined;
      },
    });

    await run.cleanup({ db });

    expect(statements.some((statement) => discoverySql(statement.sql))).toBe(
      false,
    );
    const organizationDelete = statements.find((statement) =>
      statement.sql.startsWith("delete from public.organizations"),
    );
    expect(organizationDelete?.values).toEqual([["org-tracked"]]);
  });

  it("removes the marker and journal after a successful cleanup", async () => {
    const run = createIntegrationRun("success");
    run.trackOrganization("org-tracked");
    const { db } = fakeDatabase();

    await run.cleanup({ db });

    expect(existsSync(run.markerPath)).toBe(false);
    expect(existsSync(run.journalPath)).toBe(false);
  });

  it("is fatal and keeps the marker and journal when a delete fails", async () => {
    const run = createIntegrationRun("failure");
    run.trackOrganization("org-tracked");
    const { db } = fakeDatabase({
      onQuery: (sql) => {
        if (sql.startsWith("delete from public.organizations")) {
          throw new Error("delete boom");
        }
      },
    });

    await expect(run.cleanup({ db })).rejects.toThrow("delete boom");

    expect(existsSync(run.markerPath)).toBe(true);
    expect(existsSync(run.journalPath)).toBe(true);
  });
});
