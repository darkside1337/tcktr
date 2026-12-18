import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  generateDrizzleJson,
  generateMigration,
  reconstruct,
} from "drizzle-kit/api-postgres";

// Uses drizzle-kit's RC API subpath; keep drizzle-kit exact-pinned in package.json.

// The Drizzle snapshot chain is the only record of applied declarative state.
// A stale or broken leaf makes `db:generate` re-emit DDL that already ran, so
// the gate checks the chain itself, not just the database catalog.
const ORIGIN_ID = "00000000-0000-0000-0000-000000000000";

type Snapshot = {
  id?: unknown;
  prevIds?: unknown;
};

export type SnapshotChainOptions = {
  migrationsDir?: string;
  schemaPath?: string;
};

const defaultMigrationsDir = fileURLToPath(
  new URL("../../drizzle/migrations", import.meta.url),
);
const defaultSchemaPath = fileURLToPath(
  new URL("../../drizzle/schema.ts", import.meta.url),
);

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

/**
 * Validate the migration snapshot chain and return human-readable failures.
 * An empty array means every migration folder has both files, the snapshots
 * form one linear chain with a single leaf at the last folder, and the leaf
 * reconstructs to the declarative state in drizzle/schema.ts.
 */
export async function checkSnapshotChain(
  options: SnapshotChainOptions = {},
): Promise<string[]> {
  const migrationsDir = options.migrationsDir ?? defaultMigrationsDir;
  const schemaPath = options.schemaPath ?? defaultSchemaPath;
  const failures: string[] = [];

  if (!existsSync(migrationsDir)) {
    return [`snapshot chain: migrations directory ${migrationsDir} is missing`];
  }

  const folders = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  if (folders.length === 0) {
    return ["snapshot chain: no migration folders found"];
  }

  const snapshots: { folder: string; snapshot: Snapshot }[] = [];
  for (const folder of folders) {
    const hasSql = existsSync(join(migrationsDir, folder, "migration.sql"));
    const hasSnapshot = existsSync(
      join(migrationsDir, folder, "snapshot.json"),
    );
    if (!hasSql) {
      failures.push(`snapshot chain: ${folder} is missing migration.sql`);
    }
    if (!hasSnapshot) {
      failures.push(`snapshot chain: ${folder} is missing snapshot.json`);
      continue;
    }
    try {
      snapshots.push({
        folder,
        snapshot: JSON.parse(
          readFileSync(join(migrationsDir, folder, "snapshot.json"), "utf8"),
        ) as Snapshot,
      });
    } catch (error) {
      failures.push(
        `snapshot chain: ${folder}/snapshot.json is not valid JSON (${String(error)})`,
      );
    }
  }

  const ids = new Map<string, string>();
  for (const { folder, snapshot } of snapshots) {
    if (typeof snapshot.id !== "string" || snapshot.id.length === 0) {
      failures.push(`snapshot chain: ${folder}/snapshot.json has no id`);
      continue;
    }
    const previous = ids.get(snapshot.id);
    if (previous !== undefined) {
      failures.push(
        `snapshot chain: duplicate snapshot id ${snapshot.id} in ${previous} and ${folder}`,
      );
    } else {
      ids.set(snapshot.id, folder);
    }
    if (!isStringArray(snapshot.prevIds)) {
      failures.push(`snapshot chain: ${folder}/snapshot.json has no prevIds`);
    }
  }

  for (let index = 0; index < snapshots.length; index++) {
    const { folder, snapshot } = snapshots[index];
    if (!isStringArray(snapshot.prevIds)) continue;
    if (index === 0) {
      if (snapshot.prevIds.length !== 1 || snapshot.prevIds[0] !== ORIGIN_ID) {
        failures.push(
          `snapshot chain: ${folder} must start from ${ORIGIN_ID}, got [${snapshot.prevIds.join(", ")}]`,
        );
      }
      continue;
    }
    const previousId = snapshots[index - 1].snapshot.id;
    if (snapshot.prevIds.length !== 1 || snapshot.prevIds[0] !== previousId) {
      failures.push(
        `snapshot chain: ${folder} must follow ${snapshots[index - 1].folder} (${previousId}), got [${snapshot.prevIds.join(", ")}]`,
      );
    }
  }

  const referenced = new Set(
    snapshots.flatMap(({ snapshot }) =>
      isStringArray(snapshot.prevIds) ? snapshot.prevIds : [],
    ),
  );
  const leaves = snapshots.filter(
    ({ snapshot }) =>
      typeof snapshot.id === "string" && !referenced.has(snapshot.id),
  );
  const lastFolder = folders.at(-1);
  if (leaves.length !== 1) {
    failures.push(
      `snapshot chain: expected exactly one leaf snapshot, found ${leaves.length}${leaves.length > 0 ? ` (${leaves.map((leaf) => leaf.folder).join(", ")})` : ""}`,
    );
  } else if (leaves[0].folder !== lastFolder) {
    failures.push(
      `snapshot chain: leaf is ${leaves[0].folder}, but the last migration folder is ${lastFolder}`,
    );
  }

  if (snapshots.length === 0) {
    return failures;
  }

  try {
    const files = Object.fromEntries(
      snapshots.map(({ folder, snapshot }) => [folder, snapshot]),
    );
    const leaf = await reconstruct(files);
    const schema = (await import(schemaPath)) as Record<string, unknown>;
    const current = await generateDrizzleJson(schema, leaf.id);
    const statements = await generateMigration(leaf, current);
    if (statements.length > 0) {
      failures.push(
        `snapshot chain: leaf ${leaf.id} does not match drizzle/schema.ts (${statements.length} statement(s)): ${statements.join(" ")}`,
      );
    }
  } catch (error) {
    failures.push(
      `snapshot chain: could not reconstruct the leaf (${String(error)})`,
    );
  }

  return failures;
}
