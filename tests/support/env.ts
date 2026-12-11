import { existsSync } from "node:fs";

// Shared test environment bootstrap. `.env.test` is authoritative but is
// loaded without overriding, so a deliberate shell export still wins; the
// local-only guard below is what stops that override reaching another host.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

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

function assertLocalValue(name: string, value: string) {
  let host: string;
  try {
    host = new URL(value).hostname;
  } catch {
    throw new Error(`${name} is not a valid URL; refusing to run tests`);
  }

  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `${name} points at ${host}. Integration and e2e tests only run against ` +
        "the local Supabase stack (localhost, 127.0.0.1 or ::1); refusing to " +
        "run so a truncate or fixture delete cannot reach another database.",
    );
  }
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
