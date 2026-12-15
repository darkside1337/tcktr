import { existsSync } from "node:fs";

import { assertLocalValue } from "../../lib/db/local-url";

// Shared test environment bootstrap. `.env.test` is authoritative but is
// loaded without overriding, so a deliberate shell export still wins; the
// local-only guard below is what stops that override reaching another host.

let loaded = false;

export function loadTestEnv() {
  if (loaded) return;
  loaded = true;

  if (existsSync(".env.test")) {
    process.loadEnvFile(".env.test");
  }

  // Deterministic timestamps in every runner. Node applies TZ changes to
  // subsequent Date construction, and setup files run before test modules.
  process.env.TZ = "UTC";
}

// Presence check shared by integration tests: unset or empty fails closed.
export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set; run \`pnpm db:start && pnpm db:env\``);
  }
  return value;
}

// Called only by the integration project. Tests may never touch a hosted
// project, and the failure must happen before any SQL is issued.
export function assertLocalDatabase() {
  for (const name of ["DATABASE_URL", "DIRECT_DATABASE_URL"]) {
    const value = process.env[name];
    if (!value) {
      throw new Error(
        `${name} is not set; run \`pnpm db:start && pnpm db:env\``,
      );
    }
    assertLocalValue(name, value);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseUrl) {
    assertLocalValue("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);
  }
}
