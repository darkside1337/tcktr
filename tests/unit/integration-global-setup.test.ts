import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  sweepIntegrationInvocationDir,
  sweepIntegrationMarkers,
} from "@/tests/support/integration-global-setup";
import { INTEGRATION_OWNER_FILE } from "@/tests/support/integration-run-dir";

const roots: string[] = [];

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "tcktr-int-gsetup-"));
  roots.push(root);
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("sweepIntegrationInvocationDir", () => {
  it("removes an empty invocation dir containing only owner.pid", async () => {
    const root = makeRoot();
    const dir = join(root, "invocation");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, INTEGRATION_OWNER_FILE), "999999999\n");

    await sweepIntegrationInvocationDir(dir);

    expect(existsSync(dir)).toBe(false);
  });

  it("removes an invocation dir even when a leftover torn marker dotfile remains", async () => {
    const root = makeRoot();
    const dir = join(root, "invocation");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, INTEGRATION_OWNER_FILE), "999999999\n");
    // Simulates a torn persistMarker temp file left behind by a crash.
    writeFileSync(join(dir, ".run.12345.1.tmp"), '{"runId":"run"}');

    await sweepIntegrationInvocationDir(dir);

    expect(existsSync(dir)).toBe(false);
  });

  it("keeps the directory when marker cleanup cannot complete", async () => {
    const root = makeRoot();
    const dir = join(root, "invocation");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, INTEGRATION_OWNER_FILE), "999999999\n");
    // A malformed marker with no valid markers makes the sweep fail before
    // any database connection; the directory must not be removed.
    writeFileSync(join(dir, "broken.json"), "{not json");

    await expect(sweepIntegrationInvocationDir(dir)).rejects.toThrow(
      /Could not read integration run broken/,
    );

    expect(existsSync(dir)).toBe(true);
    expect(existsSync(join(dir, INTEGRATION_OWNER_FILE))).toBe(true);
    expect(existsSync(join(dir, "broken.json"))).toBe(true);
  });
});

describe("sweepIntegrationMarkers", () => {
  it("removes a stale dead-owner directory itself after cleaning it", async () => {
    const root = makeRoot();
    const staleDir = join(root, "dead-run");
    mkdirSync(staleDir, { recursive: true });
    writeFileSync(join(staleDir, INTEGRATION_OWNER_FILE), "999999999\n");

    await sweepIntegrationMarkers(root);

    expect(existsSync(staleDir)).toBe(false);
    expect(existsSync(root)).toBe(true);
  });

  it("removes a stale dead-owner directory even when a leftover torn marker dotfile remains", async () => {
    const root = makeRoot();
    const staleDir = join(root, "dead-run");
    mkdirSync(staleDir, { recursive: true });
    writeFileSync(join(staleDir, INTEGRATION_OWNER_FILE), "999999999\n");
    writeFileSync(join(staleDir, ".run.12345.1.tmp"), '{"runId":"run"}');

    await sweepIntegrationMarkers(root);

    expect(existsSync(staleDir)).toBe(false);
    expect(existsSync(root)).toBe(true);
  });

  it("keeps a stale dead-owner directory when marker cleanup cannot complete", async () => {
    const root = makeRoot();
    const staleDir = join(root, "dead-run");
    mkdirSync(staleDir, { recursive: true });
    writeFileSync(join(staleDir, INTEGRATION_OWNER_FILE), "999999999\n");
    writeFileSync(join(staleDir, "broken.json"), "{not json");

    await expect(sweepIntegrationMarkers(root)).rejects.toThrow(
      /Could not read integration run broken/,
    );

    expect(existsSync(staleDir)).toBe(true);
    expect(existsSync(join(staleDir, INTEGRATION_OWNER_FILE))).toBe(true);
    expect(existsSync(join(staleDir, "broken.json"))).toBe(true);
  });

  it("removes dead-pid temp staging dirs but skips live-pid temp staging dirs and ownerless proper dirs", async () => {
    const root = makeRoot();
    const deadStaging = join(root, ".tmp-999999999-dead");
    const liveStaging = join(root, `.tmp-${process.pid}-live`);
    const ownerlessProper = join(root, "ownerless-proper");
    mkdirSync(deadStaging, { recursive: true });
    mkdirSync(liveStaging, { recursive: true });
    mkdirSync(ownerlessProper, { recursive: true });
    // ownerless proper dir has no owner.pid (mid-creation) - must be skipped

    await sweepIntegrationMarkers(root);

    expect(existsSync(deadStaging)).toBe(false);
    expect(existsSync(liveStaging)).toBe(true);
    expect(existsSync(ownerlessProper)).toBe(true);
    expect(existsSync(root)).toBe(true);
  });
});
