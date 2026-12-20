import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// `next dev` and `next build` rewrite these tracked files with the active
// distDir's type paths. Playwright snapshots them in the runner before the
// web servers start and global teardown restores them after the run.
export const GENERATED_TRACKED_FILES = [
  "next-env.d.ts",
  "tsconfig.json",
] as const;

const SNAPSHOT_ENV = "TCKTR_E2E_ORIGINAL_GENERATED_FILES";

type Snapshot = Record<string, string>;

function encode(snapshot: Snapshot): string {
  return Buffer.from(JSON.stringify(snapshot), "utf8").toString("base64");
}

function decode(value: string): Snapshot {
  return JSON.parse(Buffer.from(value, "base64").toString("utf8")) as Snapshot;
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
