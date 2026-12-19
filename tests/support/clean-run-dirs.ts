import { readdirSync, statSync, type Dirent } from "node:fs";
import { join } from "node:path";
import { E2E_RUNS_ROOT } from "./run-dir.ts";

// A crashed invocation's directory is never visited by a later invocation's
// teardown, so its fixtures would leak forever. A day is long enough that no
// live run can still be writing markers into its directory.
export const STALE_RUN_DIR_MS = 24 * 60 * 60 * 1000;

type RunDirOptions = {
  root?: string;
  now?: number;
  maxAgeMs?: number;
};

// Only directories count: a stray file next to the run directories is not a
// marker directory and has no fixtures to tear down.
export function findStaleRunDirs({
  root = E2E_RUNS_ROOT,
  now = Date.now(),
  maxAgeMs = STALE_RUN_DIR_MS,
}: RunDirOptions = {}): string[] {
  let entries: Dirent[];
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }

  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(root, entry.name))
    .filter((dir) => {
      try {
        return now - statSync(dir).mtimeMs >= maxAgeMs;
      } catch {
        return false;
      }
    });
}

export type CleanRunDirsResult = {
  cleaned: string[];
  failed: { dir: string; message: string }[];
};

// Tears each stale directory down through the caller's teardown, which owns
// the fixtures and removes the marker directory only after they are gone. One
// failure does not stop the rest; the result reports every outcome.
export async function cleanStaleRunDirs({
  teardown,
  ...options
}: RunDirOptions & {
  teardown: (runIdsDir: string) => Promise<void>;
}): Promise<CleanRunDirsResult> {
  const cleaned: string[] = [];
  const failed: { dir: string; message: string }[] = [];

  for (const dir of findStaleRunDirs(options)) {
    try {
      await teardown(dir);
      cleaned.push(dir);
    } catch (error) {
      failed.push({
        dir,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { cleaned, failed };
}
