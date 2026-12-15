import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import {
  deleteRunAttachmentObjects,
  deleteRunOwnedRows,
  findRunAttachmentPaths,
  findRunOrganizationIds,
} from "./support/cleanup";

const RUN_IDS_DIR = "test-results/run-ids";
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1"];

export function readRunIds(runIdsDir: string) {
  const files = existsSync(runIdsDir)
    ? readdirSync(runIdsDir).filter((file) => file.endsWith(".json"))
    : [];

  const runIds = new Set<string>();
  for (const file of files) {
    try {
      const parsed = JSON.parse(
        readFileSync(join(runIdsDir, file), "utf8"),
      ) as { runId?: unknown };
      if (typeof parsed.runId === "string") {
        runIds.add(parsed.runId);
      }
    } catch {
      console.warn(`Could not read e2e run id file ${file}`);
    }
  }

  return { runIds, files };
}

// Deletes only the rows and users that carry one of the recorded run ids, and
// does so per run so a crashed worker's memberships can never block the next
// run's profiles from being removed.
export async function teardownRunIds(runIdsDir = RUN_IDS_DIR) {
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

  const { runIds, files } = readRunIds(runIdsDir);
  if (files.length === 0) {
    return;
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Only users whose address carries a run id from this checkout's files are
  // in scope; another run's users are never touched.
  const usersByRun = new Map<string, string[]>();
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error || !data?.users.length) {
      break;
    }
    for (const user of data.users) {
      const email = (user.email ?? "").toLowerCase();
      for (const runId of runIds) {
        const prefix = `e2e+${runId}`.toLowerCase();
        const boundary = email[prefix.length];
        if (
          email.startsWith(prefix) &&
          email.endsWith("@example.test") &&
          (boundary === "@" || boundary === "-")
        ) {
          const ids = usersByRun.get(runId) ?? [];
          ids.push(user.id);
          usersByRun.set(runId, ids);
          break;
        }
      }
    }
    if (data.users.length < 200) {
      break;
    }
  }

  if (runIds.size > 0) {
    const database = new pg.Client({ connectionString: directDatabaseUrl });
    await database.connect();
    try {
      for (const runId of runIds) {
        const userIds = usersByRun.get(runId) ?? [];
        const organizationIds = await findRunOrganizationIds(
          database,
          runId,
          userIds,
        );
        const owned = { organizationIds, userIds };
        try {
          const attachmentPaths = await findRunAttachmentPaths(database, owned);
          await deleteRunAttachmentObjects(admin, attachmentPaths);
        } catch (error) {
          console.warn(
            `Could not delete e2e attachment objects for run ${runId}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
        await deleteRunOwnedRows(database, owned);

        // Profiles have no FK to auth.users and are gone by now, so the auth
        // users can be removed without leaving orphan rows behind.
        for (const id of userIds) {
          const { error } = await admin.auth.admin.deleteUser(id);
          if (error) {
            console.warn(`Could not delete e2e user ${id}: ${error.message}`);
          }
        }
      }
    } finally {
      await database.end();
    }
  }

  for (const file of files) {
    rmSync(join(runIdsDir, file));
  }
}

export default async function globalTeardown() {
  await teardownRunIds();
}
