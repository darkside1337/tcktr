import { describe, expect, it, vi } from "vitest";
import { findRunOrganizationIds } from "@/tests/support/cleanup";

type QueryCall = { sql: string; values: unknown[] | undefined };

function database(handler: (call: QueryCall) => { rows: unknown[] }) {
  const calls: QueryCall[] = [];
  const query = vi.fn(async (sql: string, values?: unknown[]) => {
    const call = { sql, values };
    calls.push(call);
    return handler(call);
  });
  return { db: { query } as never, calls, query };
}

describe("findRunOrganizationIds", () => {
  it("drops a discovered organization that has a non-run member", async () => {
    const { db, calls } = database(({ sql }) => {
      if (sql.includes("from public.organization_slugs")) {
        return {
          rows: [{ organization_id: "org-a" }, { organization_id: "org-b" }],
        };
      }
      if (sql.includes("not (user_id")) {
        return { rows: [{ organization_id: "org-b" }] };
      }
      if (sql.includes("from public.memberships")) {
        return { rows: [{ organization_id: "org-c" }] };
      }
      throw new Error(`unexpected query: ${sql}`);
    });

    await expect(
      findRunOrganizationIds(db, "run-1", ["u1", "u2"]),
    ).resolves.toEqual(["org-a", "org-c"]);

    const guard = calls.find((call) => call.sql.includes("not (user_id"));
    expect(guard?.values).toEqual([
      ["org-a", "org-b", "org-c"],
      ["u1", "u2"],
    ]);
  });

  it("keeps an organization whose members are all run users", async () => {
    const { db } = database(({ sql }) => {
      if (sql.includes("from public.organization_slugs")) {
        return { rows: [{ organization_id: "org-a" }] };
      }
      if (sql.includes("not (user_id")) {
        return { rows: [] };
      }
      if (sql.includes("from public.memberships")) {
        return { rows: [] };
      }
      throw new Error(`unexpected query: ${sql}`);
    });

    await expect(findRunOrganizationIds(db, "run-1", ["u1"])).resolves.toEqual([
      "org-a",
    ]);
  });

  it("claims nothing with a run prefix when no run users are known and members remain", async () => {
    const { db } = database(({ sql }) => {
      if (sql.includes("from public.organization_slugs")) {
        return { rows: [{ organization_id: "org-a" }] };
      }
      if (sql.includes("not (user_id")) {
        return { rows: [{ organization_id: "org-a" }] };
      }
      throw new Error(`unexpected query: ${sql}`);
    });

    await expect(findRunOrganizationIds(db, "run-1", [])).resolves.toEqual([]);
  });

  it("does not query the guard when nothing was discovered", async () => {
    const { db, query } = database(({ sql }) => {
      if (sql.includes("from public.organization_slugs")) return { rows: [] };
      throw new Error(`unexpected query: ${sql}`);
    });

    await expect(findRunOrganizationIds(db, "run-1", [])).resolves.toEqual([]);
    expect(query).toHaveBeenCalledTimes(1);
  });
});
