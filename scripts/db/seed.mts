import { readFileSync } from "node:fs";
import pg from "pg";

import { assertLocalValue } from "../../lib/db/local-url.ts";
import { LOCAL_DIRECT_URL } from "./local-direct-url.mts";

// Applies supabase/seed.sql after Drizzle migrations. The file is comment-only
// until a slice needs fixtures; it is never schema and never a rival runner.
const seedPath = "supabase/seed.sql";
const sql = readFileSync(seedPath, "utf8");
const executable = sql
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line.length > 0 && !line.startsWith("--"))
  .join("\n");

const connectionString = process.env.DIRECT_DATABASE_URL ?? LOCAL_DIRECT_URL;
assertLocalValue("DIRECT_DATABASE_URL", connectionString);

if (executable.length === 0) {
  console.log("seed: no executable statements, skipping");
  process.exit(0);
}

const client = new pg.Client({ connectionString });

try {
  await client.connect();
  await client.query(sql);
  console.log(`seed: applied ${seedPath}`);
} finally {
  await client.end();
}
