import { describe, expect, it, vi } from "vitest";
import { deleteRunOwnedRows } from "@/tests/support/cleanup";

type Statement = { sql: string; values?: unknown[] };

function database(options: { failAuditDelete?: boolean } = {}) {
  const statements: Statement[] = [];
  const query = vi.fn(async (sql: string, values?: unknown[]) => {
    statements.push({ sql, values });
    if (
      options.failAuditDelete &&
      sql.startsWith("delete from public.audit_events")
    ) {
      throw new Error("audit delete boom");
    }
    return { rows: [] };
  });
  return { db: { query } as never, statements };
}

const owned = {
  organizationIds: ["org-1"],
  userIds: ["u1"],
  trackedIds: { audit_events: ["audit-1"] },
};

describe("deleteRunOwnedRows replica scope", () => {
  it("bypasses triggers only for the audit_events delete", async () => {
    const { db, statements } = database();

    await deleteRunOwnedRows(db, owned);

    const sql = statements.map((statement) => statement.sql);
    const replica = sql.indexOf("set local session_replication_role = replica");
    const audit = sql.findIndex((value) =>
      value.startsWith("delete from public.audit_events"),
    );
    const origin = sql.indexOf("set local session_replication_role = origin");

    expect(replica).toBeGreaterThan(-1);
    expect(audit).toBe(replica + 1);
    expect(origin).toBe(audit + 1);
    expect(
      sql.filter((value) =>
        value.startsWith("set local session_replication_role"),
      ),
    ).toHaveLength(2);
    expect(sql.at(-1)).toBe("commit");
  });

  it("keeps FK-checked deletes outside replica mode", async () => {
    const { db, statements } = database();

    await deleteRunOwnedRows(db, owned);

    let replica = false;
    for (const { sql } of statements) {
      if (sql === "set local session_replication_role = replica")
        replica = true;
      if (sql === "set local session_replication_role = origin")
        replica = false;
      if (
        sql.startsWith("delete from public.") &&
        !sql.startsWith("delete from public.audit_events")
      ) {
        expect(replica).toBe(false);
      }
    }
  });

  it("rolls back on an audit delete failure and leaves the transaction-local setting to die with it", async () => {
    const { db, statements } = database({ failAuditDelete: true });

    await expect(deleteRunOwnedRows(db, owned)).rejects.toThrow(
      "audit delete boom",
    );

    const sql = statements.map((statement) => statement.sql);
    expect(sql).toContain("rollback");
    expect(sql).not.toContain("commit");
    expect(sql).not.toContain("set local session_replication_role = origin");
  });
});
