import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// `next dev` and `next build` rewrite these tracked files with the active
// distDir's type paths. Playwright snapshots them in the runner before the
// web servers start and global teardown restores them after the run. A crash
// or hard kill skips teardown, so the next Playwright start detects the
// non-default paths and restores the files from git before starting servers.
export const GENERATED_TRACKED_FILES = [
  "next-env.d.ts",
  "tsconfig.json",
] as const;

export const GENERATED_DIRTY_MARKERS = [".next-rtl", ".next-prod"] as const;

const SNAPSHOT_ENV = "TCKTR_E2E_ORIGINAL_GENERATED_FILES";

type Snapshot = Record<string, string>;

function encode(snapshot: Snapshot): string {
  return Buffer.from(JSON.stringify(snapshot), "utf8").toString("base64");
}

function decode(value: string): Snapshot {
  return JSON.parse(Buffer.from(value, "base64").toString("utf8")) as Snapshot;
}

function hasDirtyMarker(content: string): boolean {
  return GENERATED_DIRTY_MARKERS.some((marker) => content.includes(marker));
}

export function dirtyGeneratedFiles(root = process.cwd()): string[] {
  return GENERATED_TRACKED_FILES.filter((file) => {
    const path = join(root, file);
    return existsSync(path) && hasDirtyMarker(readFileSync(path, "utf8"));
  });
}

export function snapshotGeneratedFiles(root = process.cwd()): void {
  if (process.env[SNAPSHOT_ENV]) return;
  const snapshot: Snapshot = {};
  for (const file of GENERATED_TRACKED_FILES) {
    const path = join(root, file);
    if (existsSync(path)) {
      snapshot[file] = readFileSync(path, "utf8");
    }
  }
  process.env[SNAPSHOT_ENV] = encode(snapshot);
}

export function restoreGeneratedFiles(root = process.cwd()): void {
  const encoded = process.env[SNAPSHOT_ENV];
  if (!encoded) return;
  const snapshot = decode(encoded);
  for (const [file, content] of Object.entries(snapshot)) {
    const path = join(root, file);
    if (!existsSync(path) || readFileSync(path, "utf8") !== content) {
      writeFileSync(path, content);
    }
  }
  delete process.env[SNAPSHOT_ENV];
}

export function recoverDirtyGeneratedFiles(root = process.cwd()): void {
  const dirty = dirtyGeneratedFiles(root);
  if (dirty.length === 0) return;
  const fix = `git checkout -- ${dirty.join(" ")}`;
  const autoRestore =
    process.env.TCKTR_E2E_AUTO_RESTORE_GENERATED_FILES === "1";
  if (!autoRestore) {
    throw new Error(
      `Tracked generated files contain non-default Next dist paths (${dirty.join(", ")}). ` +
        `Restore them manually before starting Playwright: ${fix}`,
    );
  }
  const result = spawnSync("git", ["checkout", "--", ...dirty], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status !== 0 || dirtyGeneratedFiles(root).length > 0) {
    const detail = result.stderr?.trim() || result.error?.message;
    throw new Error(
      `Tracked generated files contain non-default Next dist paths (${dirty.join(", ")}). ` +
        `Restore them before starting Playwright: ${fix}` +
        (detail ? ` (${detail})` : ""),
    );
  }
}

export function protectGeneratedFiles(root = process.cwd()): void {
  // Workers inherit SNAPSHOT_ENV from the runner after servers start; only the
  // first process (the runner, before servers start) recovers and snapshots.
  if (process.env[SNAPSHOT_ENV]) return;
  recoverDirtyGeneratedFiles(root);
  snapshotGeneratedFiles(root);
}
