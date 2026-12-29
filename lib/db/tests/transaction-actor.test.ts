import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/observability/errors";
import { currentUserId, lockActorProfile } from "@/lib/db/transaction-actor";
import type { DbTransaction } from "@/lib/db/with-user-transaction";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const dialect = new PgDialect();

function fakeTransaction(result: unknown[]) {
  const execute = vi.fn().mockResolvedValue(result);
  return {
    tx: { execute } as unknown as DbTransaction,
    execute,
  };
}

function render(query: unknown) {
  const rendered = dialect.sqlToQuery(query as SQL);
  return {
    sql: rendered.sql.replace(/\s+/g, " ").trim(),
    params: rendered.params,
  };
}

describe("currentUserId", () => {
  it("resolves the caller with private.current_user_id()", async () => {
    const { tx, execute } = fakeTransaction([{ id: USER_ID }]);

    await expect(currentUserId(tx)).resolves.toBe(USER_ID);
    expect(execute).toHaveBeenCalledTimes(1);
    const [query, mode] = execute.mock.calls[0];
    expect(mode).toBe("objects");
    expect(render(query)).toEqual({
      sql: "select private.current_user_id()::text as id",
      params: [],
    });
  });

  it.each([{ rows: [] }, { rows: [{ id: null }] }])(
    "throws UnauthenticatedError when the caller has no id",
    async ({ rows }) => {
      const { tx } = fakeTransaction(rows);

      await expect(currentUserId(tx)).rejects.toBeInstanceOf(
        UnauthenticatedError,
      );
    },
  );
});

describe("lockActorProfile", () => {
  it("locks the actor profile row for update", async () => {
    const { tx, execute } = fakeTransaction([]);

    await lockActorProfile(tx, USER_ID);
    expect(execute).toHaveBeenCalledTimes(1);
    const [query] = execute.mock.calls[0];
    expect(execute.mock.calls[0]).toHaveLength(1);
    expect(render(query)).toEqual({
      sql: "select 1 from public.profiles p where p.id = $1::uuid for update",
      params: [USER_ID],
    });
  });
});
