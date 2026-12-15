import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { assertLocalValue } from "../../lib/db/local-url";
import {
  deleteRunAttachmentObjects,
  deleteRunOwnedRows,
  findRunAttachmentPaths,
  findRunOrganizationIds,
  TRACKED_TABLES,
  type TrackedIds,
  type TrackedTable,
} from "./cleanup";
import { loadTestEnv, requiredEnv } from "./env";
import {
  createIntegrationAdminClient,
  deleteAuthUserIdempotent,
  INTEGRATION_MARKERS_DIR,
  type IntegrationRunMarker,
} from "./integration-run";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function stringArray(value: unknown, field: string): string[] {
  if (value === undefined) {
    return [];
  }
  if (
    !Array.isArray(value) ||
    value.some((entry) => typeof entry !== "string")
  ) {
    throw new Error(`marker field ${field} must be a string array`);
  }
  return [...value];
}

function parseMarker(raw: unknown): IntegrationRunMarker {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("marker is not an object");
  }
  const record = raw as Record<string, unknown>;
  if (typeof record.runId !== "string" || record.runId.length === 0) {
    throw new Error("marker has no runId");
  }

  const trackedIds: TrackedIds = {};
  if (record.trackedIds !== undefined) {
    if (
      typeof record.trackedIds !== "object" ||
      record.trackedIds === null ||
      Array.isArray(record.trackedIds)
    ) {
      throw new Error("marker field trackedIds must be an object");
    }
    const tracked = record.trackedIds as Record<string, unknown>;
    for (const table of TRACKED_TABLES) {
      const ids = stringArray(tracked[table], `trackedIds.${table}`);
      if (ids.length > 0) {
        (trackedIds as Partial<Record<TrackedTable, string[]>>)[table] = ids;
      }
    }
  }

  const userIds = [
    ...new Set([
      ...stringArray(record.userIds, "userIds"),
      ...stringArray(record.profileIds, "profileIds"),
    ]),
  ];

  return {
    runId: record.runId,
    ...(typeof record.prefix === "string" && record.prefix
      ? { prefix: record.prefix }
      : {}),
    organizationIds: stringArray(record.organizationIds, "organizationIds"),
    userIds,
    profileIds: [...userIds],
    trackedIds,
    authUserIds: stringArray(record.authUserIds, "authUserIds"),
    attachmentPaths: stringArray(record.attachmentPaths, "attachmentPaths"),
  };
}

/**
 * Sweeps crash-recovery markers in `.test-runs/integration/` left by crashed
 * or failed integration runs. Each marker's attachment objects, owned rows and
 * auth users are deleted (local stack only); the marker file is removed only
 * when that run cleans up completely. Every marker is attempted, failures and
 * unparseable markers are kept and reported together as one thrown error.
 *
 * A missing/empty marker directory is a no-op and needs no env or database.
 */
export async function sweepIntegrationMarkers(
  markersDir: string = INTEGRATION_MARKERS_DIR,
): Promise<void> {
  const files = existsSync(markersDir)
    ? readdirSync(markersDir)
        .filter((file) => file.endsWith(".json"))
        .sort()
    : [];
  if (files.length === 0) {
    return;
  }

  const failures: string[] = [];
  const markers: { file: string; marker: IntegrationRunMarker }[] = [];
  for (const file of files) {
    try {
      markers.push({
        file,
        marker: parseMarker(
          JSON.parse(readFileSync(join(markersDir, file), "utf8")) as unknown,
        ),
      });
    } catch (error) {
      failures.push(
        `Could not read integration marker ${file}: ${errorMessage(error)}`,
      );
    }
  }
  function fail(): never {
    throw new Error(
      `Integration global teardown failed:\n${failures.join("\n")}`,
    );
  }
  if (markers.length === 0) {
    fail();
  }

  loadTestEnv();
  let database: pg.Client | undefined;
  let admin: ReturnType<typeof createIntegrationAdminClient> | undefined;
  try {
    const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
    assertLocalValue("DIRECT_DATABASE_URL", directDatabaseUrl);
    admin = createIntegrationAdminClient();
    database = new pg.Client({ connectionString: directDatabaseUrl });
    await database.connect();
  } catch (error) {
    failures.push(
      `Could not connect for integration marker sweep: ${errorMessage(error)}`,
    );
  }
  if (!database || !admin) {
    fail();
  }

  try {
    for (const { file, marker } of markers) {
      try {
        const userIds = [...new Set([...marker.userIds, ...marker.profileIds])];
        const organizationIds = new Set(marker.organizationIds);
        for (const id of await findRunOrganizationIds(
          database,
          marker.runId,
          userIds,
        )) {
          organizationIds.add(id);
        }
        const owned = {
          organizationIds: [...organizationIds],
          userIds,
          trackedIds: marker.trackedIds,
        };

        const paths = [
          ...new Set([
            ...marker.attachmentPaths,
            ...(await findRunAttachmentPaths(database, owned)),
          ]),
        ];
        if (paths.length > 0) {
          await deleteRunAttachmentObjects(admin, paths);
        }
        await deleteRunOwnedRows(database, owned);

        const authFailures: string[] = [];
        for (const id of new Set([...marker.authUserIds, ...userIds])) {
          try {
            await deleteAuthUserIdempotent(id);
          } catch (error) {
            authFailures.push(errorMessage(error));
          }
        }
        if (authFailures.length > 0) {
          throw new Error(authFailures.join("\n"));
        }

        rmSync(join(markersDir, file));
      } catch (error) {
        failures.push(
          `Could not clean integration run ${marker.runId} (${file}): ${errorMessage(error)}`,
        );
      }
    }
  } finally {
    try {
      await database.end();
    } catch (error) {
      failures.push(
        `Could not close integration sweep database: ${errorMessage(error)}`,
      );
    }
  }

  if (failures.length > 0) {
    fail();
  }
}

/**
 * Vitest `globalSetup` entry (named `setup`/`teardown` exports): sweeps
 * markers left by a previously crashed process before tests run, and sweeps
 * again at teardown for runs whose own cleanup failed.
 */
export async function setup(): Promise<void> {
  await sweepIntegrationMarkers();
}

export async function teardown(): Promise<void> {
  await sweepIntegrationMarkers();
}
