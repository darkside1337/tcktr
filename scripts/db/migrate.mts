import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

import { assertLocalValue } from "../../lib/db/local-url.ts";

// Apply the reviewed Drizzle migrations. Drizzle owns the schema; this script
// exists only to keep the connection target consistent across environments and
// to load the generated local test env when it is present.
const LOCAL_DIRECT_URL =
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

if (existsSync(".env.test")) {
  process.loadEnvFile(".env.test");
}

const connectionString = process.env.DIRECT_DATABASE_URL ?? LOCAL_DIRECT_URL;
assertLocalValue("DIRECT_DATABASE_URL", connectionString);

const env = {
  ...process.env,
  DIRECT_DATABASE_URL: connectionString,
};

const result = spawnSync("pnpm", ["exec", "drizzle-kit", "migrate"], {
  stdio: "inherit",
  env,
});

process.exit(result.status ?? 1);
