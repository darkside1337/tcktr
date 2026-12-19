import { spawnSync } from "node:child_process";
import pg from "pg";

import { ensureLoginRole } from "./login-role.mts";

// Local reset is deliberately two runners with one source of truth:
//   1. the Supabase CLI recreates the local stack (auth/storage schemas, no app schema),
//   2. the login role exists before reviewed migrations touch it,
//   3. Drizzle Kit applies `drizzle/migrations` (the only schema source),
//   4. the seed file is applied after migrations.
// `supabase/migrations` stays empty; the CLI must never apply schema.
const LOCAL_DIRECT_URL =
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

function run(command: string, args: string[], env: NodeJS.ProcessEnv) {
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const baseEnv = { ...process.env };

run("pnpm", ["exec", "supabase", "db", "reset", "--yes", "--no-seed"], baseEnv);

// A fresh CI cluster has no tcktr_login when migrations run, and a reviewed
// migration that grants or revokes on it would fail. Roles are cluster-wide,
// so an already bootstrapped role is left untouched (db:env owns its attributes).
const client = new pg.Client({ connectionString: LOCAL_DIRECT_URL });
try {
  await client.connect();
  const role = await ensureLoginRole(client);
  console.log(
    `db:reset: tcktr_login ${role === "created" ? "created" : "already present"}`,
  );
} finally {
  await client.end();
}

run("pnpm", ["exec", "drizzle-kit", "migrate"], {
  ...baseEnv,
  DIRECT_DATABASE_URL: LOCAL_DIRECT_URL,
});

run(process.execPath, ["scripts/db/seed.mts"], {
  ...baseEnv,
  DIRECT_DATABASE_URL: LOCAL_DIRECT_URL,
});
