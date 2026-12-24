import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  INTEGRATION_OWNER_FILE,
  INTEGRATION_RUN_DIR_ENV,
  INTEGRATION_RUNS_ROOT,
  ensureIntegrationRunDir,
  findStaleIntegrationRunDirs,
  findStaleIntegrationStagingDirs,
  integrationRunDir,
  isIntegrationRunDirLive,
} from "@/tests/support/integration-run-dir";

let saved: string | undefined;
const roots: string[] = [];

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "tcktr-int-run-dir-"));
  roots.push(root);
  return root;
}

beforeEach(() => {
  saved = process.env[INTEGRATION_RUN_DIR_ENV];
  delete process.env[INTEGRATION_RUN_DIR_ENV];
});

afterEach(() => {
  if (saved === undefined) {
    delete process.env[INTEGRATION_RUN_DIR_ENV];
  } else {
    process.env[INTEGRATION_RUN_DIR_ENV] = saved;
  }
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("integrationRunDir", () => {
  it("reuses the directory already configured for this invocation", () => {
    process.env[INTEGRATION_RUN_DIR_ENV] = "/tmp/configured-integration-run";
    expect(integrationRunDir()).toBe("/tmp/configured-integration-run");
  });

  it("keeps one stable directory under .test-runs/integration per invocation", () => {
    const first = integrationRunDir();

    expect(first.startsWith(`${INTEGRATION_RUNS_ROOT}${sep}`)).toBe(true);
    expect(integrationRunDir()).toBe(first);
  });

  it("gives overlapping invocations different directories", () => {
    const first = integrationRunDir();
    delete process.env[INTEGRATION_RUN_DIR_ENV];
    const second = integrationRunDir();

    expect(second).not.toBe(first);
  });

  it("does not create the directory when resolving a new invocation path", () => {
    const dir = integrationRunDir();

    expect(existsSync(dir)).toBe(false);
  });
});

describe("ensureIntegrationRunDir", () => {
  it("creates the invocation directory and owner file", () => {
    const root = makeRoot();
    const dir = join(root, "invocation");
    process.env[INTEGRATION_RUN_DIR_ENV] = dir;

    const resolved = ensureIntegrationRunDir();

    expect(resolved).toBe(dir);
    expect(existsSync(join(dir, INTEGRATION_OWNER_FILE))).toBe(true);
    expect(readFileSync(join(dir, INTEGRATION_OWNER_FILE), "utf8").trim()).toBe(
      String(process.pid),
    );
  });

  it("is safe when called again for the same directory", () => {
    const root = makeRoot();
    const dir = join(root, "invocation");
    process.env[INTEGRATION_RUN_DIR_ENV] = dir;

    ensureIntegrationRunDir();
    ensureIntegrationRunDir();

    expect(existsSync(join(dir, INTEGRATION_OWNER_FILE))).toBe(true);
  });
});

describe("isIntegrationRunDirLive", () => {
  it("treats a directory owned by a live process as live", () => {
    const root = makeRoot();
    const dir = join(root, "live-run");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "owner.pid"), `${process.pid}\n`);

    expect(isIntegrationRunDirLive(dir)).toBe(true);
  });

  it("treats a directory owned by a dead process as stale", () => {
    const root = makeRoot();
    const dir = join(root, "dead-run");
    mkdirSync(dir, { recursive: true });
    // PID 0 is reserved; a very large PID is overwhelmingly unlikely to exist.
    // Use a PID that definitely does not exist on Linux.
    writeFileSync(join(dir, "owner.pid"), "999999999\n");

    expect(isIntegrationRunDirLive(dir)).toBe(false);
  });

  it("treats a directory with no owner file as not live", () => {
    const root = makeRoot();
    const dir = join(root, "orphan-run");
    mkdirSync(dir, { recursive: true });

    expect(isIntegrationRunDirLive(dir)).toBe(false);
  });
});

describe("findStaleIntegrationRunDirs", () => {
  it("returns dead-owner directories and skips live-owner and ownerless in-progress directories", () => {
    const root = makeRoot();
    const liveDir = join(root, "live");
    const deadDir = join(root, "dead");
    const inProgressDir = join(root, "in-progress");
    mkdirSync(liveDir, { recursive: true });
    mkdirSync(deadDir, { recursive: true });
    mkdirSync(inProgressDir, { recursive: true });
    writeFileSync(join(liveDir, "owner.pid"), `${process.pid}\n`);
    writeFileSync(join(deadDir, "owner.pid"), "999999999\n");
    // inProgressDir has no owner.pid yet (mid-creation)

    const stale = findStaleIntegrationRunDirs(root);

    expect(stale).toEqual([deadDir]);
    expect(stale).not.toContain(liveDir);
    expect(stale).not.toContain(inProgressDir);
  });

  it("treats an old directory with a live owner PID as stale (PID reuse guard)", () => {
    const root = makeRoot();
    const dir = join(root, "old-live");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "owner.pid"), `${process.pid}\n`);
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
    utimesSync(dir, old, old);

    expect(findStaleIntegrationRunDirs(root)).toEqual([dir]);
  });

  it("keeps a fresh directory with a live owner PID", () => {
    const root = makeRoot();
    const dir = join(root, "fresh-live");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "owner.pid"), `${process.pid}\n`);

    expect(findStaleIntegrationRunDirs(root)).toEqual([]);
  });

  it("keeps a directory with no owner PID as not stale", () => {
    const root = makeRoot();
    const dir = join(root, "missing-owner");
    mkdirSync(dir, { recursive: true });
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
    utimesSync(dir, old, old);

    expect(findStaleIntegrationRunDirs(root)).toEqual([]);
  });

  it("treats a missing root as nothing to sweep", () => {
    expect(
      findStaleIntegrationRunDirs(join(tmpdir(), "tcktr-missing-int-root")),
    ).toEqual([]);
  });
});

describe("findStaleIntegrationStagingDirs", () => {
  it("treats an old staging dir with a live encoded PID as stale (PID reuse guard)", () => {
    const root = makeRoot();
    const dir = join(
      root,
      `.tmp-${process.pid}-11111111-2222-3333-4444-555555555555`,
    );
    mkdirSync(dir, { recursive: true });
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
    utimesSync(dir, old, old);

    expect(findStaleIntegrationStagingDirs(root)).toEqual([dir]);
  });

  it("keeps a fresh staging dir with a live encoded PID", () => {
    const root = makeRoot();
    const dir = join(
      root,
      `.tmp-${process.pid}-11111111-2222-3333-4444-555555555555`,
    );
    mkdirSync(dir, { recursive: true });

    expect(findStaleIntegrationStagingDirs(root)).toEqual([]);
  });

  it("treats an old staging dir with a dead encoded PID as stale", () => {
    const root = makeRoot();
    const dir = join(
      root,
      ".tmp-999999999-11111111-2222-3333-4444-555555555555",
    );
    mkdirSync(dir, { recursive: true });
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
    utimesSync(dir, old, old);

    expect(findStaleIntegrationStagingDirs(root)).toEqual([dir]);
  });
});
