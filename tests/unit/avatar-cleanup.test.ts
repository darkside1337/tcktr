import { describe, expect, it, vi } from "vitest";
import { Run } from "@/tests/support/run";
import { findRunAvatarPaths } from "@/tests/support/cleanup";

describe("findRunAvatarPaths", () => {
  it("reads avatar_path for the run user ids", async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        { avatar_path: "avatars/u1.png" },
        { avatar_path: null },
        { avatar_path: "" },
      ],
    });
    const db = { query } as never;

    await expect(
      findRunAvatarPaths(db, {
        organizationIds: ["org-1"],
        userIds: ["u1", "u2"],
      }),
    ).resolves.toEqual(["avatars/u1.png"]);

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("from public.profiles");
    expect(sql).toContain("avatar_path");
    expect(values).toEqual([["u1", "u2"]]);
  });

  it("returns no paths when the run owns no users", async () => {
    const query = vi.fn();
    const db = { query } as never;

    await expect(
      findRunAvatarPaths(db, { organizationIds: ["org-1"], userIds: [] }),
    ).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });
});

describe("Run.deleteRows avatar cleanup", () => {
  it("deletes discovered avatar objects before row deletion", async () => {
    const calls: string[] = [];
    const query = vi.fn(async (sql: string) => {
      calls.push(`sql:${sql}`);
      if (sql.includes("from public.organization_slugs")) return { rows: [] };
      if (sql.includes("from public.memberships")) return { rows: [] };
      if (sql.includes("from public.message_attachments")) return { rows: [] };
      if (sql.includes("from public.profiles")) {
        return { rows: [{ avatar_path: "avatars/u1.png" }] };
      }
      return { rows: [] };
    });
    const db = { query } as never;
    const remove = vi.fn(async () => {
      calls.push("storage:avatars.remove");
      return { error: null };
    });
    const storageFrom = vi.fn(() => ({ remove }));
    const admin = {
      storage: { from: storageFrom },
    } as never;

    const run = new Run();
    (run as any).env = {
      supabaseUrl: "http://localhost:54321",
      secretKey: "k",
      directDatabaseUrl: "postgresql://u:p@localhost:54322/postgres",
    };
    (run as any).adminClient = admin;
    (run as any).userIds = ["u1"];
    (run as any).tracked = new Map([["profiles", new Set(["u1"])]]);

    await (run as any).deleteRows(db);

    expect(storageFrom).toHaveBeenCalledWith("avatars");
    expect(remove).toHaveBeenCalledWith(["avatars/u1.png"]);
    const removeIndex = calls.indexOf("storage:avatars.remove");
    const beginIndex = calls.indexOf("sql:begin");
    expect(removeIndex).toBeGreaterThan(-1);
    expect(beginIndex).toBeGreaterThan(-1);
    expect(removeIndex).toBeLessThan(beginIndex);
  });

  it("preserves rows when avatar object deletion fails", async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("from public.organization_slugs")) return { rows: [] };
      if (sql.includes("from public.memberships")) return { rows: [] };
      if (sql.includes("from public.message_attachments")) return { rows: [] };
      if (sql.includes("from public.profiles")) {
        return { rows: [{ avatar_path: "avatars/u1.png" }] };
      }
      return { rows: [] };
    });
    const db = { query } as never;
    const remove = vi.fn().mockResolvedValue({
      error: { message: "storage boom" },
    });
    const storageFrom = vi.fn(() => ({ remove }));
    const admin = {
      storage: { from: storageFrom },
    } as never;

    const run = new Run();
    (run as any).env = {
      supabaseUrl: "http://localhost:54321",
      secretKey: "k",
      directDatabaseUrl: "postgresql://u:p@localhost:54322/postgres",
    };
    (run as any).adminClient = admin;
    (run as any).userIds = ["u1"];
    (run as any).tracked = new Map([["profiles", new Set(["u1"])]]);

    await expect((run as any).deleteRows(db)).rejects.toThrow("storage boom");
    expect(storageFrom).toHaveBeenCalledWith("avatars");
    expect(query.mock.calls.some(([sql]: [string]) => sql === "begin")).toBe(
      false,
    );
  });
});
