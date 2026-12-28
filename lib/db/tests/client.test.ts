import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  logError: vi.fn(),
}));

vi.mock("@/lib/observability/logger", () => ({
  logError: mocks.logError,
}));

import { getPool, resetTestPoolConfig } from "@/lib/db/client";

const LOCAL_DATABASE_URL =
  "postgresql://tcktr_login:pw@127.0.0.1:54322/postgres";

describe("getPool", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  let pool: ReturnType<typeof getPool> | undefined;

  beforeEach(() => {
    resetTestPoolConfig();
    process.env.DATABASE_URL = LOCAL_DATABASE_URL;
    mocks.logError.mockReset();
    mocks.logError.mockResolvedValue(undefined);
  });

  afterEach(async () => {
    if (pool) {
      await pool.end();
      pool = undefined;
    }
    resetTestPoolConfig();
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it("logs idle connection errors instead of emitting an unhandled error", async () => {
    pool = getPool();
    expect(pool.listenerCount("error")).toBeGreaterThan(0);

    const error = Object.assign(new Error("terminating connection"), {
      code: "57P01",
    });

    expect(() => pool!.emit("error", error)).not.toThrow();

    await vi.waitFor(() => {
      expect(mocks.logError).toHaveBeenCalledWith("db.pool.idle_error", error);
    });
  });
});
