import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { assertLocalValue } from "@/lib/db/local-url";
import {
  deleteRunAttachmentObjects,
  deleteRunAvatarObjects,
  deleteRunOwnedRows,
  findRunAttachmentPaths,
  findRunAvatarPaths,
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
  type IntegrationRunDelta,
  type IntegrationRunMarker,
} from "./integration-run";
import {
  ensureIntegrationRunDir,
  findStaleIntegrationRunDirs,
  findStaleIntegrationStagingDirs,
  integrationRunDir,
} from "./integration-run-dir";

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
    avatarPaths: stringArray(record.avatarPaths, "avatarPaths"),
  };
}

function emptyMarker(runId: string): IntegrationRunMarker {
  return {
    runId,
    organizationIds: [],
    userIds: [],
    profileIds: [],
    trackedIds: {},
    authUserIds: [],
    attachmentPaths: [],
    avatarPaths: [],
  };
}

function union(current: string[], added: readonly string[] | undefined) {
  return [...new Set([...current, ...(added ?? [])])];
}

function mergeJournal(
  base: IntegrationRunMarker,
  deltas: readonly IntegrationRunDelta[],
): IntegrationRunMarker {
  const merged: IntegrationRunMarker = {
    ...base,
    organizationIds: [...base.organizationIds],
    userIds: [...base.userIds],
    profileIds: [...base.profileIds],
    authUserIds: [...base.authUserIds],
    attachmentPaths: [...base.attachmentPaths],
    avatarPaths: [...base.avatarPaths],
    trackedIds: Object.fromEntries(
      Object.entries(base.trackedIds).map(([table, ids]) => [
        table,
        [...(ids ?? [])],
      ]),
    ),
  };
  for (const delta of deltas) {
    merged.organizationIds = union(
      merged.organizationIds,
      delta.organizationIds,
    );
    merged.userIds = union(merged.userIds, delta.userIds);
    merged.profileIds = union(merged.profileIds, delta.profileIds);
    merged.authUserIds = union(merged.authUserIds, delta.authUserIds);
    merged.attachmentPaths = union(
      merged.attachmentPaths,
      delta.attachmentPaths,
    );
    merged.avatarPaths = union(merged.avatarPaths, delta.avatarPaths);
    for (const [table, ids] of Object.entries(delta.trackedIds ?? {})) {
      const key = table as TrackedTable;
      merged.trackedIds[key] = union([...(merged.trackedIds[key] ?? [])], ids);
    }
  }
  return merged;
}

function readJournal(path: string): IntegrationRunDelta[] {
  if (!existsSync(path)) {
    return [];
  }
  const lines = readFileSync(path, "utf8").split("\n");
  const deltas: IntegrationRunDelta[] = [];
  for (const [index, line] of lines.entries()) {
    if (line.trim() === "") {
      continue;
    }
    try {
      deltas.push(JSON.parse(line) as IntegrationRunDelta);
    } catch (error) {
      // A crash can tear the final append; a torn earlier line is corruption.
      const tail = lines.slice(index + 1);
      if (tail.every((rest) => rest.trim() === "")) {
        continue;
      }
      throw new Error(
        `journal line ${index + 1} is not valid JSON: ${errorMessage(error)}`,
      );
    }
  }
  return deltas;
}

/**
 * Sweeps crash-recovery markers in a single directory. A run is the union of
 * its marker snapshot and its append-only journal (either file can survive
 * alone). Each run's attachment and avatar objects, owned rows and auth users
 * are deleted (local stack only); its files are removed only when it cleans up
 * completely.
 * Every run is attempted, failures and unparseable markers are kept and
 * reported together as one thrown error.
 *
 * A missing/empty directory is a no-op and needs no env or database.
 */
async function sweepMarkerFilesInDir(markersDir: string): Promise<void> {
  const entries = existsSync(markersDir) ? readdirSync(markersDir) : [];
  const bases = new Set<string>();
  for (const file of entries) {
    if (file.startsWith(".")) {
      continue;
    }
    if (file.endsWith(".json")) {
      bases.add(file.slice(0, -".json".length));
    } else if (file.endsWith(".journal")) {
      bases.add(file.slice(0, -".journal".length));
    }
  }
  if (bases.size === 0) {
    return;
  }

  const failures: string[] = [];
  const markers: {
    file: string;
    journalFile: string;
    marker: IntegrationRunMarker;
  }[] = [];
  for (const base of [...bases].sort()) {
    const file = `${base}.json`;
    const journalFile = `${base}.journal`;
    try {
      const markerPath = join(markersDir, file);
      const snapshot = existsSync(markerPath)
        ? parseMarker(JSON.parse(readFileSync(markerPath, "utf8")) as unknown)
        : emptyMarker(base);
      markers.push({
        file,
        journalFile,
        marker: mergeJournal(
          snapshot,
          readJournal(join(markersDir, journalFile)),
        ),
      });
    } catch (error) {
      failures.push(
        `Could not read integration run ${base} (marker ${file}): ${errorMessage(error)}`,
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
    for (const { file, journalFile, marker } of markers) {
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
        const avatarPaths = [
          ...new Set([
            ...marker.avatarPaths,
            ...(await findRunAvatarPaths(database, owned)),
          ]),
        ];
        if (avatarPaths.length > 0) {
          await deleteRunAvatarObjects(admin, avatarPaths);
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

        rmSync(join(markersDir, file), { force: true });
        rmSync(join(markersDir, journalFile), { force: true });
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
 * Sweeps crash-recovery markers in `.test-runs/integration/` left by crashed
 * or failed integration runs: legacy flat root markers plus stale/dead-run
 * directories (owner PID not alive). Live-owner directories are skipped so
 * concurrent invocations are not disturbed. Each swept run's files are removed
 * only when it cleans up completely.
 *
 * A missing/empty marker directory is a no-op and needs no env or database.
 */
export async function sweepIntegrationMarkers(
  markersDir: string = INTEGRATION_MARKERS_DIR,
): Promise<void> {
  const failures: string[] = [];

  try {
    await sweepMarkerFilesInDir(markersDir);
  } catch (error) {
    failures.push(errorMessage(error));
  }

  for (const dir of findStaleIntegrationRunDirs(markersDir)) {
    try {
      await sweepMarkerFilesInDir(dir);
      // Whole-dir removal is safe after a successful sweep of an exclusively-
      // owned stale run dir and also clears leftover torn marker dotfiles.
      rmSync(dir, { recursive: true, force: true });
    } catch (error) {
      failures.push(errorMessage(error));
    }
  }

  for (const dir of findStaleIntegrationStagingDirs(markersDir)) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch (error) {
      failures.push(
        `Could not remove stale integration staging dir ${dir}: ${errorMessage(error)}`,
      );
    }
  }

  if (failures.length > 0) {
    throw new Error(
      `Integration global teardown failed:\n${failures.join("\n")}`,
    );
  }
}

/**
 * Sweeps only this invocation's marker directory and removes it when empty.
 * Used by global teardown so one invocation never touches another's markers.
 */
export async function sweepIntegrationInvocationDir(
  dir: string = integrationRunDir(),
): Promise<void> {
  await sweepMarkerFilesInDir(dir);
  // Whole-dir removal is safe after a successful sweep of an exclusively-owned
  // invocation dir and also clears leftover torn marker dotfiles.
  rmSync(dir, { recursive: true, force: true });
}

/**
 * Vitest `globalSetup` entry (named `setup`/`teardown` exports): sweeps
 * stale/crashed markers left by dead processes before tests run, and sweeps
 * only this invocation's directory at teardown.
 */
export async function setup(): Promise<void> {
  ensureIntegrationRunDir();
  await sweepIntegrationMarkers();
}

export async function teardown(): Promise<void> {
  await sweepIntegrationInvocationDir();
}
