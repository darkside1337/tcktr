import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Run } from "@/tests/support/run";

const ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SECRET_KEY",
  "DIRECT_DATABASE_URL",
  "TCKTR_E2E_RUN_DIR",
] as const;

let savedEnv: Record<string, string | undefined>;
let runDir: string;

beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  runDir = mkdtempSync(join(tmpdir(), "tcktr-run-start-"));
  process.env.TCKTR_E2E_RUN_DIR = runDir;
  process.env.SUPABASE_SECRET_KEY = "test-secret";
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
  rmSync(runDir, { recursive: true, force: true });
});

function useUrls(supabaseUrl: string, directDatabaseUrl: string) {
  process.env.NEXT_PUBLIC_SUPABASE_URL = supabaseUrl;
  process.env.DIRECT_DATABASE_URL = directDatabaseUrl;
}

describe("Run.start local-stack guard", () => {
  it.each([
    "http://localhost:54321",
    "http://127.0.0.1:54321",
    "http://[::1]:54321",
  ])("accepts loopback Supabase URL %s", async (supabaseUrl) => {
    useUrls(supabaseUrl, "postgresql://user:pw@localhost:54322/postgres");

    const run = new Run();
    try {
      await run.start();

      expect(existsSync(join(runDir, `${run.id}.json`))).toBe(true);
    } finally {
      rmSync(join(".test-runs", `${run.id}.json`), { force: true });
      rmSync(join(runDir, `${run.id}.json`), { force: true });
    }
  });

  it.each(["host", "hostaddr"])(
    "rejects a pg ?%s= override that leaves the local stack",
    async (key) => {
      useUrls(
        "http://localhost:54321",
        `postgresql://user:pw@localhost:54322/postgres?${key}=db.example.com`,
      );

      await expect(new Run().start()).rejects.toThrow(/Only the local/);
      expect(readdirSync(runDir)).toEqual([]);
    },
  );
});
