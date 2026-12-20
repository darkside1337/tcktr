import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { assertLocalValue } from "../lib/db/local-url.ts";
import {
  deleteRunAttachmentObjects,
  deleteRunAvatarObjects,
  deleteRunOwnedRows,
  findRunAttachmentPaths,
  findRunAvatarPaths,
  findRunOrganizationIds,
} from "./support/cleanup.ts";
import { restoreGeneratedFiles } from "./support/generated-files.ts";
import { e2eRunDir } from "./support/run-dir.ts";

export function readRunIds(runIdsDir: string) {
  const files = existsSync(runIdsDir)
    ? readdirSync(runIdsDir).filter((file) => file.endsWith(".json"))
    : [];

  const runIds = new Set<string>();
  const filesByRunId = new Map<string, string[]>();
  const unparseableFiles: string[] = [];
  for (const file of files) {
    try {
      const parsed = JSON.parse(
        readFileSync(join(runIdsDir, file), "utf8"),
      ) as { runId?: unknown };
      if (typeof parsed.runId !== "string" || parsed.runId.length === 0) {
        throw new Error("run id file has no runId");
      }
      runIds.add(parsed.runId);
      const runFiles = filesByRunId.get(parsed.runId) ?? [];
      runFiles.push(file);
      filesByRunId.set(parsed.runId, runFiles);
    } catch {
      console.warn(`Could not read e2e run id file ${file}`);
      unparseableFiles.push(file);
    }
  }

  return { runIds, files, filesByRunId, unparseableFiles };
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

// Each invocation owns its directory, so an empty one can go. Anything left
// inside (a failed or unparseable marker) stays for the next teardown attempt.
function removeRunDirIfEmpty(runIdsDir: string) {
  if (existsSync(runIdsDir) && readdirSync(runIdsDir).length === 0) {
    rmSync(runIdsDir, { recursive: true, force: true });
  }
}

// Deletes only the rows and users that carry one of the recorded run ids, and
// does so per run so a crashed worker's memberships can never block the next
// run's profiles from being removed. A run's marker is removed only after
// that run cleans up completely; any failure is collected, every remaining
// run is still attempted, and the failures are thrown together at the end.
export async function teardownRunIds(runIdsDir = e2eRunDir()) {
  if (existsSync(".env.test")) {
    process.loadEnvFile(".env.test");
  }

  const { runIds, files, filesByRunId, unparseableFiles } =
    readRunIds(runIdsDir);
  if (files.length === 0) {
    removeRunDirIfEmpty(runIdsDir);
    return;
  }

  const failures: string[] = unparseableFiles.map(
    (file) => `Could not read e2e run id file ${file}`,
  );

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;
  if (!supabaseUrl || !secretKey || !directDatabaseUrl) {
    failures.push(
      "E2E teardown needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and DIRECT_DATABASE_URL",
    );
    throw new Error(`Global teardown failed:\n${failures.join("\n")}`);
  }

  try {
    assertLocalValue("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);
    assertLocalValue("DIRECT_DATABASE_URL", directDatabaseUrl);
  } catch (error) {
    failures.push(errorMessage(error));
    throw new Error(`Global teardown failed:\n${failures.join("\n")}`);
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Only users whose address carries a run id from this checkout's files are
  // in scope; another run's users are never touched.
  const usersByRun = new Map<string, string[]>();
  let listFailed = false;
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) {
      failures.push(`Could not list e2e users: ${error.message}`);
      listFailed = true;
      break;
    }
    if (!data?.users.length) {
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

  if (!listFailed && runIds.size > 0) {
    const database = new pg.Client({ connectionString: directDatabaseUrl });
    let connected = false;
    try {
      await database.connect();
      connected = true;
      for (const runId of runIds) {
        const userIds = usersByRun.get(runId) ?? [];
        let organizationIds: string[];
        try {
          organizationIds = await findRunOrganizationIds(
            database,
            runId,
            userIds,
          );
        } catch (error) {
          failures.push(
            `Could not find e2e organizations for run ${runId}: ${errorMessage(error)}`,
          );
          continue;
        }
        const owned = { organizationIds, userIds };

        let runFailed = false;
        try {
          const attachmentPaths = await findRunAttachmentPaths(database, owned);
          await deleteRunAttachmentObjects(admin, attachmentPaths);
        } catch (error) {
          runFailed = true;
          failures.push(
            `Could not delete e2e attachment objects for run ${runId}: ${errorMessage(error)}`,
          );
        }

        if (!runFailed) {
          try {
            const avatarPaths = await findRunAvatarPaths(database, owned);
            await deleteRunAvatarObjects(admin, avatarPaths);
          } catch (error) {
            runFailed = true;
            failures.push(
              `Could not delete e2e avatar objects for run ${runId}: ${errorMessage(error)}`,
            );
          }
        }

        // Rows and users stay in place after a storage failure so the next
        // teardown can still find the attachment/avatar paths through them.
        if (!runFailed) {
          try {
            await deleteRunOwnedRows(database, owned);
          } catch (error) {
            runFailed = true;
            failures.push(
              `Could not delete e2e rows for run ${runId}: ${errorMessage(error)}`,
            );
          }
        }

        // Profiles have no FK to auth.users and are gone by now, so the auth
        // users can be removed without leaving orphan rows behind. Keeping
        // them after a row failure preserves the email handle a retry needs.
        if (!runFailed) {
          for (const id of userIds) {
            const { error } = await admin.auth.admin.deleteUser(id);
            if (error) {
              runFailed = true;
              failures.push(
                `Could not delete e2e user ${id}: ${error.message}`,
              );
            }
          }
        }

        if (!runFailed) {
          try {
            for (const file of filesByRunId.get(runId) ?? []) {
              rmSync(join(runIdsDir, file));
            }
          } catch (error) {
            failures.push(
              `Could not delete e2e run id file for run ${runId}: ${errorMessage(error)}`,
            );
          }
        }
      }
    } catch (error) {
      failures.push(`Could not clean up e2e runs: ${errorMessage(error)}`);
    } finally {
      if (connected) {
        try {
          await database.end();
        } catch (error) {
          failures.push(
            `Could not close e2e teardown database: ${errorMessage(error)}`,
          );
        }
      }
    }
  }

  if (failures.length > 0) {
    throw new Error(`Global teardown failed:\n${failures.join("\n")}`);
  }
  removeRunDirIfEmpty(runIdsDir);
}

export default async function globalTeardown() {
  try {
    await teardownRunIds();
  } finally {
    restoreGeneratedFiles();
  }
}
