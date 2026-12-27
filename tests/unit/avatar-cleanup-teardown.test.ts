import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fsState = vi.hoisted(() => ({
  files: new Set<string>(["/tmp/run/run-1.json"]),
}));

const pgState = vi.hoisted(() => ({
  connect: vi.fn(async () => undefined),
  end: vi.fn(async () => undefined),
  query: vi.fn(async () => ({ rows: [] })),
}));

const adminState = vi.hoisted(() => ({
  deleteUser: vi.fn(async () => ({ error: null })),
  listUsers: vi.fn(async () => ({
    data: { users: [{ id: "u1", email: "e2e+run-1-u1@example.test" }] },
    error: null,
  })),
}));

const cleanupMocks = vi.hoisted(() => ({
  deleteRunAttachmentObjects: vi.fn(async () => undefined),
  deleteRunAvatarObjects: vi.fn(async () => undefined),
  deleteRunOwnedRows: vi.fn(async () => undefined),
  findRunAttachmentPaths: vi.fn(async () => ["att/path"]),
  findRunAvatarPaths: vi.fn(async () => ["avatars/u1.png"]),
  findRunOrganizationIds: vi.fn(async () => ["org-1"]),
}));

vi.mock("node:fs", async () => {
  const actual = await vi.importActual<typeof import("node:fs")>("node:fs");
  return {
    ...actual,
    existsSync: (path: string) => {
      const value = String(path);
      if (value === ".env.test") return false;
      if (value === "/tmp/run") return fsState.files.size > 0;
      if (value.startsWith("/tmp/run/")) return fsState.files.has(value);
      return actual.existsSync(path);
    },
    readdirSync: (path: string) => {
      if (String(path) === "/tmp/run")
        return [...fsState.files].map((f) => f.split("/").pop()!);
      return actual.readdirSync(path);
    },
    readFileSync: (path: string) => {
      if (String(path).endsWith("run-1.json"))
        return JSON.stringify({ runId: "run-1" });
      return actual.readFileSync(path);
    },
    rmSync: (path: string) => {
      fsState.files.delete(String(path));
    },
  };
});

vi.mock("pg", () => ({
  default: {
    Client: function Client() {
      return {
        connect: pgState.connect,
        end: pgState.end,
        query: pgState.query,
      };
    },
  },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      admin: {
        listUsers: adminState.listUsers,
        deleteUser: adminState.deleteUser,
      },
    },
  }),
}));

vi.mock("@/lib/db/local-url.ts", () => ({
  assertLocalValue: vi.fn(),
}));

vi.mock("@/tests/support/run-dir.ts", () => ({
  e2eRunDir: () => "/tmp/run",
}));

vi.mock("@/tests/support/cleanup.ts", () => cleanupMocks);

import { teardownRunIds } from "@/tests/global-teardown";

const originalEnv = {
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  DIRECT_DATABASE_URL: process.env.DIRECT_DATABASE_URL,
};

function restoreEnv(key: keyof typeof originalEnv) {
  const value = originalEnv[key];
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
}

describe("teardownRunIds avatar cleanup", () => {
  afterEach(() => {
    restoreEnv("NEXT_PUBLIC_SUPABASE_URL");
    restoreEnv("SUPABASE_SECRET_KEY");
    restoreEnv("DIRECT_DATABASE_URL");
  });

  beforeEach(() => {
    fsState.files.clear();
    fsState.files.add("/tmp/run/run-1.json");
    vi.clearAllMocks();
    pgState.connect.mockResolvedValue(undefined);
    pgState.end.mockResolvedValue(undefined);
    pgState.query.mockResolvedValue({ rows: [] });
    adminState.deleteUser.mockResolvedValue({ error: null });
    adminState.listUsers.mockResolvedValue({
      data: { users: [{ id: "u1", email: "e2e+run-1-u1@example.test" }] },
      error: null,
    });
    cleanupMocks.findRunAttachmentPaths.mockResolvedValue(["att/path"]);
    cleanupMocks.deleteRunAttachmentObjects.mockResolvedValue(undefined);
    cleanupMocks.findRunAvatarPaths.mockResolvedValue(["avatars/u1.png"]);
    cleanupMocks.deleteRunAvatarObjects.mockResolvedValue(undefined);
    cleanupMocks.deleteRunOwnedRows.mockResolvedValue(undefined);
    cleanupMocks.findRunOrganizationIds.mockResolvedValue(["org-1"]);
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost:54321";
    process.env.SUPABASE_SECRET_KEY = "secret";
    process.env.DIRECT_DATABASE_URL =
      "postgresql://u:p@localhost:54322/postgres";
  });

  it("deletes discovered avatar objects before row deletion", async () => {
    const calls: string[] = [];
    cleanupMocks.findRunAvatarPaths.mockImplementation(async () => {
      calls.push("findAvatarPaths");
      return ["avatars/u1.png"];
    });
    (
      cleanupMocks.deleteRunAvatarObjects as unknown as {
        mockImplementation: (fn: (...args: unknown[]) => Promise<void>) => void;
      }
    ).mockImplementation(async (_admin: unknown, paths: unknown) => {
      calls.push(`deleteAvatarObjects:${(paths as string[]).join(",")}`);
    });
    cleanupMocks.deleteRunOwnedRows.mockImplementation(async () => {
      calls.push("deleteRunOwnedRows");
    });

    await teardownRunIds("/tmp/run");

    expect(cleanupMocks.findRunAvatarPaths).toHaveBeenCalled();
    expect(cleanupMocks.deleteRunAvatarObjects).toHaveBeenCalledWith(
      expect.anything(),
      ["avatars/u1.png"],
    );
    expect(calls.indexOf("deleteAvatarObjects:avatars/u1.png")).toBeGreaterThan(
      -1,
    );
    expect(calls.indexOf("deleteAvatarObjects:avatars/u1.png")).toBeLessThan(
      calls.indexOf("deleteRunOwnedRows"),
    );
  });

  it("keeps rows, users and marker when avatar deletion fails", async () => {
    cleanupMocks.deleteRunAvatarObjects.mockRejectedValue(
      new Error("storage boom"),
    );

    await expect(teardownRunIds("/tmp/run")).rejects.toThrow(/storage boom/);

    expect(cleanupMocks.deleteRunOwnedRows).not.toHaveBeenCalled();
    expect(adminState.deleteUser).not.toHaveBeenCalled();
    expect(fsState.files.has("/tmp/run/run-1.json")).toBe(true);
  });
});
