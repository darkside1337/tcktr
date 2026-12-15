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

// Presence check shared by integration tests: unset or empty fails closed.
export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set; run \`pnpm db:start && pnpm db:env\``);
  }
  return value;
}

function assertLocalHost(name: string, host: string) {
  // WHATWG keeps IPv6 brackets in hostname, so "[::1]" must match "::1".
  const normalized = host.replace(/^\[|\]$/g, "");
  if (!LOCAL_HOSTS.has(normalized)) {
    throw new Error(
      `${name} points at ${host}. Integration and e2e tests only run against ` +
        "the local Supabase stack (localhost, 127.0.0.1 or ::1); refusing to " +
        "run so a truncate or fixture delete cannot reach another database.",
    );
  }
}

function assertLocalValue(name: string, value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} is not a valid URL; refusing to run tests`);
  }

  assertLocalHost(name, url.hostname);

  // pg accepts a host override in the query string, which would silently
  // redirect the connection away from the hostname we just checked.
  for (const key of ["host", "hostaddr"]) {
    const override = url.searchParams.get(key);
    if (override) {
      assertLocalHost(`${name} (${key})`, override);
    }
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
