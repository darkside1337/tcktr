import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  type Dirent,
} from "node:fs";
import { dirname, join } from "node:path";

/** One marker directory per integration invocation. Gitignored with `.test-runs/`. */
export const INTEGRATION_RUN_DIR_ENV = "TCKTR_INTEGRATION_RUN_DIR";
export const INTEGRATION_RUNS_ROOT = join(".test-runs", "integration");
export const INTEGRATION_OWNER_FILE = "owner.pid";
export const INTEGRATION_RUN_DIR_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type IntegrationRunDirStaleOptions = {
  nowMs?: number;
  maxAgeMs?: number;
};

// Resolve only: config sets the env so workers inherit a stable per-invocation
// path, but it must not create directories (unit-only runs have no integration
// teardown and would leak them).
export function integrationRunDir(): string {
  const configured = process.env[INTEGRATION_RUN_DIR_ENV];
  if (configured) {
    return configured;
  }
  const dir = join(INTEGRATION_RUNS_ROOT, randomUUID());
  process.env[INTEGRATION_RUN_DIR_ENV] = dir;
  return dir;
}

// Publishes the invocation directory atomically (temp dir + owner.pid + rename)
// so a concurrent stale sweep never sees an ownerless final directory mid-create.
// The temp dir name encodes the creating PID so a crash before owner.pid is
// written leaves a staging dir the stale sweep can classify by PID.
export function ensureIntegrationRunDir(
  dir: string = integrationRunDir(),
): string {
  const ownerPath = join(dir, INTEGRATION_OWNER_FILE);
  if (existsSync(ownerPath)) {
    return dir;
  }
  const parent = dirname(dir);
  mkdirSync(parent, { recursive: true });
  const tempDir = join(parent, `.tmp-${process.pid}-${randomUUID()}`);
  mkdirSync(tempDir, { recursive: true });
  writeFileSync(join(tempDir, INTEGRATION_OWNER_FILE), `${process.pid}\n`);
  try {
    renameSync(tempDir, dir);
  } catch (error) {
    rmSync(tempDir, { recursive: true, force: true });
    if (existsSync(ownerPath)) {
      return dir;
    }
    throw error;
  }
  return dir;
}

export function readIntegrationRunOwnerPid(dir: string): number | undefined {
  try {
    const raw = readFileSync(join(dir, INTEGRATION_OWNER_FILE), "utf8").trim();
    const pid = Number(raw);
    return Number.isInteger(pid) && pid > 0 ? pid : undefined;
  } catch {
    return undefined;
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM means the process exists but we lack permission to signal it.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

export function isIntegrationRunDirLive(dir: string): boolean {
  const pid = readIntegrationRunOwnerPid(dir);
  if (pid === undefined) {
    return false;
  }
  return isProcessAlive(pid);
}

function exceedsMaxAge(
  dir: string,
  options: IntegrationRunDirStaleOptions = {},
): boolean {
  const maxAgeMs = options.maxAgeMs ?? INTEGRATION_RUN_DIR_MAX_AGE_MS;
  const nowMs = options.nowMs ?? Date.now();
  try {
    return nowMs - statSync(dir).mtimeMs > maxAgeMs;
  } catch {
    return false;
  }
}

function isIntegrationRunDirStale(
  dir: string,
  options: IntegrationRunDirStaleOptions = {},
): boolean {
  const pid = readIntegrationRunOwnerPid(dir);
  if (pid === undefined) {
    // Owner missing means the directory is mid-creation (or was staged
    // incompletely); never sweep it as a dead run.
    return false;
  }
  if (!isProcessAlive(pid)) {
    return true;
  }
  return exceedsMaxAge(dir, options);
}

function parseStagingDirPid(name: string): number | undefined {
  const match = /^\.tmp-(\d+)-/.exec(name);
  if (!match) {
    return undefined;
  }
  const pid = Number(match[1]);
  return Number.isInteger(pid) && pid > 0 ? pid : undefined;
}

// Only directories count: a stray file (e.g. a legacy flat marker) is not a
// run directory and is handled by the marker sweep separately. Temp staging
// dirs (.tmp-*) are classified separately so live creations are never swept.
export function findStaleIntegrationRunDirs(
  root: string,
  options: IntegrationRunDirStaleOptions = {},
): string[] {
  let entries: Dirent[];
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }

  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith(".tmp-"))
    .map((entry) => join(root, entry.name))
    .filter((dir) => isIntegrationRunDirStale(dir, options));
}

// Stale temp staging dirs left by ensureIntegrationRunDir crashes. New staging
// dirs encode the creating PID in their name; a dead PID means the creator is
// gone. Live-PID dirs are kept unless past max age (PID may have been reused);
// ownerless/legacy-name dirs without proof of death are kept.
export function findStaleIntegrationStagingDirs(
  root: string,
  options: IntegrationRunDirStaleOptions = {},
): string[] {
  let entries: Dirent[];
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }

  return entries
    .filter((entry) => entry.isDirectory() && entry.name.startsWith(".tmp-"))
    .flatMap((entry) => {
      const dir = join(root, entry.name);
      const pid = parseStagingDirPid(entry.name);
      if (pid !== undefined) {
        if (!isProcessAlive(pid)) {
          return [dir];
        }
        return exceedsMaxAge(dir, options) ? [dir] : [];
      }
      // Legacy name with no encoded PID: only sweep when owner.pid proves death.
      return isIntegrationRunDirStale(dir, options) ? [dir] : [];
    });
}
