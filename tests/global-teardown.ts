import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";

const RUN_IDS_DIR = "test-results/run-ids";
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1"];

export default async function globalTeardown() {
  if (existsSync(".env.test")) {
    process.loadEnvFile(".env.test");
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;
  if (!supabaseUrl || !secretKey || !directDatabaseUrl) {
    return;
  }

  if (!LOCAL_HOSTS.includes(new URL(supabaseUrl).hostname)) {
    console.warn("Refusing to delete e2e users outside the local stack");
    return;
  }
  if (!LOCAL_HOSTS.includes(new URL(directDatabaseUrl).hostname)) {
    console.warn("Refusing to delete e2e profiles outside the local stack");
    return;
  }

  if (!existsSync(RUN_IDS_DIR)) {
    return;
  }

  const files = readdirSync(RUN_IDS_DIR).filter((file) =>
    file.endsWith(".json"),
  );
  if (files.length === 0) {
    return;
  }

  const runIds = new Set<string>();
  for (const file of files) {
    try {
      const parsed = JSON.parse(
        readFileSync(join(RUN_IDS_DIR, file), "utf8"),
      ) as { runId?: unknown };
      if (typeof parsed.runId === "string") {
        runIds.add(parsed.runId);
      }
    } catch {
      console.warn(`Could not read e2e run id file ${file}`);
    }
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Only users whose address carries a run id from this checkout's files are
  // in scope; another run's users are never touched.
  const ids: string[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error || !data?.users.length) {
      break;
    }
    for (const user of data.users) {
      const email = user.email ?? "";
      for (const runId of runIds) {
        if (email.includes(runId)) {
          ids.push(user.id);
          break;
        }
      }
    }
    if (data.users.length < 200) {
      break;
    }
  }

  if (ids.length > 0) {
    const database = new pg.Client({ connectionString: directDatabaseUrl });
    await database.connect();
    try {
      // Profiles have no FK to auth.users, so remove them before the users
      // that would otherwise leave orphan rows behind.
      await database.query(
        "delete from public.profiles where id = any($1::uuid[])",
        [ids],
      );

      for (const id of ids) {
        const { error } = await admin.auth.admin.deleteUser(id);
        if (error) {
          console.warn(`Could not delete e2e user ${id}: ${error.message}`);
        }
      }
    } finally {
      await database.end();
    }
  }

  for (const file of files) {
    rmSync(join(RUN_IDS_DIR, file));
  }
}
