import { beforeEach, describe, expect, it, vi } from "vitest";

import { assertLocalValue } from "@/lib/db/local-url";
import { LOCAL_DIRECT_URL } from "@/scripts/db/local-direct-url.mts";
import {
  parseSupabaseStatus,
  readSupabaseStatus,
} from "@/scripts/db/supabase-status.mts";

const childProcess = vi.hoisted(() => ({ spawnSync: vi.fn() }));
vi.mock("node:child_process", () => childProcess);

const statusLines = [
  'API_URL="http://127.0.0.1:54321"',
  'DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"',
  'PUBLISHABLE_KEY="sb_publishable_test"',
  'SECRET_KEY="sb_secret_test"',
  'MAILPIT_URL="http://127.0.0.1:54324"',
].join("\n");

describe("local direct URL", () => {
  it("keeps the exact local Supabase postgres connection literal", () => {
    expect(LOCAL_DIRECT_URL).toBe(
      "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
    );
    expect(() =>
      assertLocalValue("DIRECT_DATABASE_URL", LOCAL_DIRECT_URL),
    ).not.toThrow();
  });
});

describe("parseSupabaseStatus", () => {
  it("extracts uppercase quoted env keys and values verbatim", () => {
    expect(parseSupabaseStatus(statusLines)).toEqual({
      API_URL: "http://127.0.0.1:54321",
      DB_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
      PUBLISHABLE_KEY: "sb_publishable_test",
      SECRET_KEY: "sb_secret_test",
      MAILPIT_URL: "http://127.0.0.1:54324",
    });
  });

  it("trims lines, preserves spaces and equals signs inside values, and uses greedy quotes", () => {
    expect(
      parseSupabaseStatus(
        [
          '  ANON_KEY="value with spaces=and=equals"  ',
          "SINGLE='not matched'",
          'lowercase="not matched"',
          "UNQUOTED=not-matched",
          'EMPTY=""',
          "",
          'ANON_KEY="last wins"',
        ].join("\n"),
      ),
    ).toEqual({
      ANON_KEY: "last wins",
      EMPTY: "",
    });
  });
});

describe("readSupabaseStatus", () => {
  beforeEach(() => {
    childProcess.spawnSync.mockReset();
  });

  it("spawns `supabase status -o env` and requires the caller's keys", () => {
    childProcess.spawnSync.mockReturnValue({
      status: 0,
      stdout: statusLines,
      stderr: "",
    });

    expect(
      readSupabaseStatus("db:env", [
        "DB_URL",
        "API_URL",
        "PUBLISHABLE_KEY",
        "SECRET_KEY",
      ]),
    ).toMatchObject({
      DB_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
      MAILPIT_URL: "http://127.0.0.1:54324",
    });
    expect(childProcess.spawnSync).toHaveBeenCalledWith(
      "pnpm",
      ["exec", "supabase", "status", "-o", "env"],
      { encoding: "utf8" },
    );
  });

  it("forwards stderr and logs the exact unavailable message before exiting", () => {
    childProcess.spawnSync.mockReturnValue({
      status: 1,
      stdout: "",
      stderr: "stack not running\n",
    });
    const stderrWrite = vi
      .spyOn(process.stderr, "write")
      .mockImplementation(() => true);
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const exit = vi.spyOn(process, "exit").mockImplementation((() => {
      throw new Error("process.exit");
    }) as never);

    expect(() =>
      readSupabaseStatus("db:env", ["DB_URL"], "; is the local stack running?"),
    ).toThrow("process.exit");
    expect(stderrWrite).toHaveBeenCalledWith("stack not running\n");
    expect(errorLog).toHaveBeenCalledWith(
      "db:env: could not read `supabase status -o env`; is the local stack running?",
    );
    expect(exit).toHaveBeenCalledWith(1);
  });

  it("reports missing required keys with the caller's prefix", () => {
    childProcess.spawnSync.mockReturnValue({
      status: 0,
      stdout: 'API_URL="http://127.0.0.1:54321"',
      stderr: "",
    });
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const exit = vi.spyOn(process, "exit").mockImplementation((() => {
      throw new Error("process.exit");
    }) as never);

    expect(() =>
      readSupabaseStatus("db:wait-ready", [
        "API_URL",
        "PUBLISHABLE_KEY",
        "MAILPIT_URL",
      ]),
    ).toThrow("process.exit");
    expect(errorLog).toHaveBeenCalledWith(
      "db:wait-ready: missing PUBLISHABLE_KEY in supabase status output",
    );
    expect(exit).toHaveBeenCalledWith(1);
  });
});
