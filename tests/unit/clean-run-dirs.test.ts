import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanStaleRunDirs,
  findStaleRunDirs,
  STALE_RUN_DIR_MS,
} from "@/tests/support/clean-run-dirs";

const NOW = 1_800_000_000_000;
const roots: string[] = [];

function runsRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "tcktr-clean-run-dirs-"));
  roots.push(root);
  return root;
}

function runDir(root: string, name: string, ageMs: number): string {
  const dir = join(root, name);
  mkdirSync(dir);
  writeFileSync(join(dir, "run.json"), "{}");
  const mtime = new Date(NOW - ageMs);
  utimesSync(dir, mtime, mtime);
  return dir;
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("findStaleRunDirs", () => {
  it("selects only directories at least as old as the threshold", () => {
    const root = runsRoot();
    const old = runDir(root, "old", STALE_RUN_DIR_MS + 1);
    runDir(root, "fresh", STALE_RUN_DIR_MS - 1);
    writeFileSync(join(root, "stray.json"), "{}");

    expect(findStaleRunDirs({ root, now: NOW })).toEqual([old]);
  });

  it("honours an injected threshold", () => {
    const root = runsRoot();
    const dir = runDir(root, "run", 5_000);

    expect(findStaleRunDirs({ root, now: NOW, maxAgeMs: 10_000 })).toEqual([]);
    expect(findStaleRunDirs({ root, now: NOW, maxAgeMs: 1_000 })).toEqual([
      dir,
    ]);
  });

  it("treats a missing root as nothing to clean", () => {
    expect(
      findStaleRunDirs({
        root: join(tmpdir(), "tcktr-missing-root"),
        now: NOW,
      }),
    ).toEqual([]);
  });
});

describe("cleanStaleRunDirs", () => {
  it("tears down stale directories only and reports every outcome", async () => {
    const root = runsRoot();
    const cleanedDir = runDir(root, "cleaned", STALE_RUN_DIR_MS + 1);
    const failedDir = runDir(root, "failed", STALE_RUN_DIR_MS + 1);
    const freshDir = runDir(root, "fresh", 1);

    const visited: string[] = [];
    const result = await cleanStaleRunDirs({
      root,
      now: NOW,
      teardown: async (dir) => {
        visited.push(dir);
        if (dir === failedDir) {
          throw new Error("fixtures still dirty");
        }
      },
    });

    expect(visited.sort()).toEqual([failedDir, cleanedDir].sort());
    expect(visited).not.toContain(freshDir);
    expect(result.cleaned).toEqual([cleanedDir]);
    expect(result.failed).toEqual([
      { dir: failedDir, message: "fixtures still dirty" },
    ]);
  });
});
