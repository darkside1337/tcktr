import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

// Standalone showcase harness facts. Everything lives under `.test-runs/`
// (already gitignored and ESLint-ignored) so this config never collides with
// the main e2e ports, `.next-prod`/`.next-rtl` builds or run directories.
export const SHOWCASE_PORT = "3102";
export const SHOWCASE_BASE_URL = `http://localhost:${SHOWCASE_PORT}`;
export const SHOWCASE_DIST_DIR = ".test-runs/showcase/dist";
export const SHOWCASE_RUN_DIR_ENV = "TCKTR_SHOWCASE_RUN_DIR";
export const SHOWCASE_RUNS_ROOT = join(".test-runs", "showcase", "runs");

const GENERATED_FILES_SNAPSHOT_ENV = "TCKTR_SHOWCASE_ORIGINAL_GENERATED_FILES";
const GENERATED_TRACKED_FILES = ["next-env.d.ts", "tsconfig.json"] as const;

// One marker directory per invocation. Workers inherit the runner's env, so
// only the first process creates the id and global teardown resolves the same
// directory without creating a second one.
export function showcaseRunDir(): string {
  const configured = process.env[SHOWCASE_RUN_DIR_ENV];
  if (configured) return configured;
  const created = join(SHOWCASE_RUNS_ROOT, randomUUID());
  process.env[SHOWCASE_RUN_DIR_ENV] = created;
  return created;
}

export function showcaseInvocationId(): string {
  return basename(showcaseRunDir());
}

export function showcaseOutputDir(): string {
  return join(showcaseRunDir(), "output");
}

export function showcaseHtmlReportDir(): string {
  return join(showcaseRunDir(), "html-report");
}

export function showcaseJunitPath(): string {
  return join(showcaseRunDir(), "junit.xml");
}

type Snapshot = Record<string, string>;

function encodeSnapshot(snapshot: Snapshot): string {
  return Buffer.from(JSON.stringify(snapshot), "utf8").toString("base64");
}

function decodeSnapshot(value: string): Snapshot {
  return JSON.parse(Buffer.from(value, "base64").toString("utf8")) as Snapshot;
}

function dirtyShowcaseGeneratedFiles(root: string): string[] {
  return GENERATED_TRACKED_FILES.filter((file) => {
    const path = join(root, file);
    return (
      existsSync(path) && readFileSync(path, "utf8").includes(SHOWCASE_DIST_DIR)
    );
  });
}

// `next build` rewrites next-env.d.ts and tsconfig.json with the active dist
// dir's type paths. The main harness only knows `.next-prod`/`.next-rtl`, so
// the showcase build snapshots these files before the server starts and its
// global teardown restores them afterwards. A crash leaves our dist path in
// the tracked files; the next runner refuses to snapshot dirty files unless
// explicitly allowed to restore them from git.
export function protectShowcaseGeneratedFiles(root = process.cwd()): void {
  if (process.env[GENERATED_FILES_SNAPSHOT_ENV]) return;

  const dirty = dirtyShowcaseGeneratedFiles(root);
  if (dirty.length > 0) {
    const fix = `git checkout -- ${dirty.join(" ")}`;
    if (process.env.TCKTR_SHOWCASE_AUTO_RESTORE_GENERATED_FILES !== "1") {
      throw new Error(
        `Tracked generated files contain the showcase dist path (${dirty.join(", ")}). ` +
          `Restore them before starting the showcase suite: ${fix}`,
      );
    }
    const result = spawnSync("git", ["checkout", "--", ...dirty], {
      cwd: root,
      encoding: "utf8",
    });
    if (result.status !== 0 || dirtyShowcaseGeneratedFiles(root).length > 0) {
      const detail = result.stderr?.trim() || result.error?.message;
      throw new Error(
        `Tracked generated files contain the showcase dist path (${dirty.join(", ")}). ` +
          `Restore them before starting the showcase suite: ${fix}` +
          (detail ? ` (${detail})` : ""),
      );
    }
  }

  const snapshot: Snapshot = {};
  for (const file of GENERATED_TRACKED_FILES) {
    const path = join(root, file);
    if (existsSync(path)) {
      snapshot[file] = readFileSync(path, "utf8");
    }
  }
  process.env[GENERATED_FILES_SNAPSHOT_ENV] = encodeSnapshot(snapshot);
}

export function restoreShowcaseGeneratedFiles(root = process.cwd()): void {
  const encoded = process.env[GENERATED_FILES_SNAPSHOT_ENV];
  if (!encoded) return;
  const snapshot = decodeSnapshot(encoded);
  for (const [file, content] of Object.entries(snapshot)) {
    const path = join(root, file);
    if (!existsSync(path) || readFileSync(path, "utf8") !== content) {
      writeFileSync(path, content);
    }
  }
  delete process.env[GENERATED_FILES_SNAPSHOT_ENV];
}
