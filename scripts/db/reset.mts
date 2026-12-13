import { spawnSync } from "node:child_process";

// Local reset is deliberately two runners with one source of truth:
//   1. the Supabase CLI recreates the local stack (auth/storage schemas, no app schema),
//   2. Drizzle Kit applies `drizzle/migrations` (the only schema source),
//   3. the seed file is applied after migrations.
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

run("pnpm", ["exec", "drizzle-kit", "migrate"], {
  ...baseEnv,
  DIRECT_DATABASE_URL: LOCAL_DIRECT_URL,
});

run(process.execPath, ["scripts/db/seed.mts"], {
  ...baseEnv,
  DIRECT_DATABASE_URL: LOCAL_DIRECT_URL,
});
