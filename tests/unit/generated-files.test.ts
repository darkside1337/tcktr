import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { recoverDirtyGeneratedFiles } from "@/tests/support/generated-files";

const roots: string[] = [];
const originalAutoRestore = process.env.TCKTR_E2E_AUTO_RESTORE_GENERATED_FILES;

function tempGitRepo(): string {
  const root = mkdtempSync(join(tmpdir(), "tcktr-generated-files-"));
  roots.push(root);
  execFileSync("git", ["init"], { cwd: root, stdio: "ignore" });
  execFileSync("git", ["config", "user.email", "test@example.test"], {
    cwd: root,
    stdio: "ignore",
  });
  execFileSync("git", ["config", "user.name", "Test"], {
    cwd: root,
    stdio: "ignore",
  });
  return root;
}

function commitFile(root: string, name: string, content: string): void {
  writeFileSync(join(root, name), content);
  execFileSync("git", ["add", name], { cwd: root, stdio: "ignore" });
  execFileSync("git", ["commit", "-m", "init"], {
    cwd: root,
    stdio: "ignore",
  });
}

afterEach(() => {
  if (originalAutoRestore === undefined) {
    delete process.env.TCKTR_E2E_AUTO_RESTORE_GENERATED_FILES;
  } else {
    process.env.TCKTR_E2E_AUTO_RESTORE_GENERATED_FILES = originalAutoRestore;
  }
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("recoverDirtyGeneratedFiles", () => {
  it("reports dirty marker files without mutating them by default", () => {
    const root = tempGitRepo();
    const clean = '/// <reference types="next" />\n';
    commitFile(root, "next-env.d.ts", clean);

    // Simulates a crashed run that left a non-default dist path marker, plus an
    // unrelated uncommitted user edit that must not be discarded.
    const dirty =
      '/// <reference types="next" />\n// unrelated user edit\nimport "./.next-rtl/types/routes.d.ts";\n';
    writeFileSync(join(root, "next-env.d.ts"), dirty);

    expect(() => recoverDirtyGeneratedFiles(root)).toThrow(/next-env\.d\.ts/);
    expect(readFileSync(join(root, "next-env.d.ts"), "utf8")).toBe(dirty);
  });

  it("restores dirty marker files only when destructive auto-recovery is explicitly opted in", () => {
    const root = tempGitRepo();
    const clean = '/// <reference types="next" />\n';
    commitFile(root, "next-env.d.ts", clean);

    const dirty =
      '/// <reference types="next" />\n// unrelated user edit\nimport "./.next-rtl/types/routes.d.ts";\n';
    writeFileSync(join(root, "next-env.d.ts"), dirty);

    process.env.TCKTR_E2E_AUTO_RESTORE_GENERATED_FILES = "1";
    recoverDirtyGeneratedFiles(root);

    expect(readFileSync(join(root, "next-env.d.ts"), "utf8")).toBe(clean);
  });
});
