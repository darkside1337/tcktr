import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../..");
const CANONICAL = "tests/support/attachments.ts";
const TEST_FILE_RE = /\.(test|spec)\.[cm]?[tj]sx?$/;

function walk(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      files.push(...walk(full));
    } else {
      files.push(full);
    }
  }
  return files;
}

function isTestFile(repoRelative: string): boolean {
  return TEST_FILE_RE.test(repoRelative);
}

describe("claimsFor test helper dedupe (MI2)", () => {
  it("keeps claimsFor declared only in tests/support/attachments.ts", () => {
    const roots = ["tests", "features", "lib"];
    const offenders: string[] = [];

    for (const root of roots) {
      for (const full of walk(path.join(REPO_ROOT, root))) {
        const rel = path.relative(REPO_ROOT, full).replaceAll(path.sep, "/");
        if (rel === CANONICAL) continue;
        if (!isTestFile(rel)) continue;
        const source = readFileSync(full, "utf8");
        if (/\bfunction\s+claimsFor\s*\(/.test(source)) {
          offenders.push(rel);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
