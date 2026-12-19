import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import {
  INTEGRATION_TEST_INCLUDE,
  UNIT_TEST_EXCLUDE,
  UNIT_TEST_INCLUDE,
} from "../../vitest.projects.mts";

const ROOT = process.cwd();
const TEST_ROOTS = ["app", "features", "lib"] as const;
const WALK_ROOTS = [...TEST_ROOTS, "tests/unit"] as const;
const TEST_FILE = /\.test\.tsx?$/;

// The patterns only use `**`, `*` and literal text; a small matcher keeps the
// guard dependency-free while applying the same semantics Vitest does.
function globToRegExp(glob: string): RegExp {
  let source = "";
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob[index]!;
    if (char !== "*") {
      source += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
      continue;
    }
    if (glob[index + 1] === "*") {
      index += 1;
      if (glob[index + 1] === "/") {
        index += 1;
        source += "(?:.*/)?";
      } else {
        source += ".*";
      }
    } else {
      source += "[^/]*";
    }
  }
  return new RegExp(`^${source}$`);
}

const regexCache = new Map<string, RegExp>();

function matchesAny(file: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => {
    let regex = regexCache.get(pattern);
    if (!regex) {
      regex = globToRegExp(pattern);
      regexCache.set(pattern, regex);
    }
    return regex.test(file);
  });
}

function inProject(
  file: string,
  include: readonly string[],
  exclude: readonly string[] = [],
): boolean {
  return matchesAny(file, include) && !matchesAny(file, exclude);
}

function walk(directory: string, files: string[] = []): string[] {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(path, files);
    } else if (TEST_FILE.test(entry.name)) {
      files.push(relative(ROOT, path).split(sep).join("/"));
    }
  }
  return files;
}

const testFiles = WALK_ROOTS.flatMap((root) => walk(join(ROOT, root)));

function projectCount(file: string): number {
  return [
    inProject(file, UNIT_TEST_INCLUDE, UNIT_TEST_EXCLUDE),
    inProject(file, INTEGRATION_TEST_INCLUDE),
  ].filter(Boolean).length;
}

describe("Vitest project patterns", () => {
  it("finds test files to check", () => {
    expect(testFiles.length).toBeGreaterThan(0);
    expect(
      testFiles.filter((file) => file.includes(".integration.test.")).length,
    ).toBeGreaterThan(0);
  });

  it("matches every app/, features/, lib/ and tests/unit/ test file in exactly one project", () => {
    const unmatched = testFiles.filter((file) => projectCount(file) !== 1);
    expect(unmatched).toEqual([]);
  });

  it.each(
    TEST_ROOTS.flatMap((root) =>
      ["ts", "tsx"].map(
        (extension) => `${root}/nested/example.integration.test.${extension}`,
      ),
    ),
  )("routes %s to integration only", (file) => {
    expect(inProject(file, INTEGRATION_TEST_INCLUDE)).toBe(true);
    expect(inProject(file, UNIT_TEST_INCLUDE, UNIT_TEST_EXCLUDE)).toBe(false);
  });

  it("routes a hypothetical tests/unit integration test to zero projects", () => {
    const file = "tests/unit/foo.integration.test.ts";
    expect(inProject(file, INTEGRATION_TEST_INCLUDE)).toBe(false);
    expect(inProject(file, UNIT_TEST_INCLUDE, UNIT_TEST_EXCLUDE)).toBe(false);
  });

  it("takes the project patterns from the shared module", () => {
    const config = readFileSync(join(ROOT, "vitest.config.mts"), "utf8");
    for (const name of [
      "UNIT_TEST_INCLUDE",
      "UNIT_TEST_EXCLUDE",
      "INTEGRATION_TEST_INCLUDE",
    ]) {
      expect(config).toContain(name);
    }
  });
});
