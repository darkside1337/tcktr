import {
  mkdtempSync,
  writeFileSync,
  rmSync,
  statSync,
  utimesSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import {
  readServerActionManifest,
  resolveServerActionIds,
} from "@/tests/support/server-actions";

function tempManifestDir() {
  return mkdtempSync(join(tmpdir(), "server-actions-"));
}

function writeManifest(dir: string, content: string): string {
  const path = join(dir, "server-reference-manifest.json");
  writeFileSync(path, content);
  return path;
}

function validManifest(
  entries: Record<string, { filename: string; exportedName: string }>,
) {
  return JSON.stringify({
    node: Object.fromEntries(
      Object.entries(entries).map(([id, ref]) => [id, ref]),
    ),
  });
}

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("readServerActionManifest", () => {
  it("reads a valid manifest", () => {
    const dir = tempManifestDir();
    dirs.push(dir);
    const path = writeManifest(
      dir,
      validManifest({
        id1: { filename: "features/a.ts", exportedName: "doA" },
      }),
    );

    const manifest = readServerActionManifest({
      manifestPath: path,
      retries: 1,
    });

    expect(manifest.node.id1).toEqual({
      filename: "features/a.ts",
      exportedName: "doA",
    });
  });

  it("fails clearly on malformed JSON", () => {
    const dir = tempManifestDir();
    dirs.push(dir);
    const path = writeManifest(dir, "{not json");

    expect(() =>
      readServerActionManifest({ manifestPath: path, retries: 1 }),
    ).toThrowError(/malformed|invalid|JSON/i);
    expect(() =>
      readServerActionManifest({ manifestPath: path, retries: 1 }),
    ).toThrowError(path);
  });

  it("fails clearly when manifest file is missing", () => {
    const dir = tempManifestDir();
    dirs.push(dir);
    const path = join(dir, "missing.json");

    expect(() =>
      readServerActionManifest({ manifestPath: path, retries: 1 }),
    ).toThrowError(path);
    expect(() =>
      readServerActionManifest({ manifestPath: path, retries: 1 }),
    ).toThrowError(/manifest/i);
  });

  it("retries a partial/torn manifest a bounded number of times then errors", () => {
    const dir = tempManifestDir();
    dirs.push(dir);
    const path = writeManifest(dir, '{"node":');

    let reads = 0;
    const readFile = () => {
      reads += 1;
      return '{"node":';
    };
    const statFile = () => ({ mtimeMs: 1, size: 8 });

    expect(() =>
      readServerActionManifest({
        manifestPath: path,
        retries: 3,
        readFile,
        statFile,
      }),
    ).toThrowError(/partial|torn|incomplete|after 3 attempts/i);
    expect(reads).toBe(3);
  });

  it("fails clearly on invalid manifest shape", () => {
    const dir = tempManifestDir();
    dirs.push(dir);
    const path = writeManifest(dir, JSON.stringify({ nope: true }));

    expect(() =>
      readServerActionManifest({ manifestPath: path, retries: 1 }),
    ).toThrowError(/shape|node/i);
  });
});

describe("resolveServerActionIds", () => {
  it("resolves valid actions", () => {
    const dir = tempManifestDir();
    dirs.push(dir);
    const path = writeManifest(
      dir,
      validManifest({
        aaa: { filename: "features/a.ts", exportedName: "doA" },
        bbb: { filename: "features/b.ts", exportedName: "doB" },
      }),
    );

    const ids = resolveServerActionIds(["features/a.ts#doA"], {
      manifestPath: path,
      retries: 1,
      require: "all",
    });

    expect([...ids]).toEqual(["aaa"]);
  });

  it("fails loudly naming missing required action and manifest when require=all", () => {
    const dir = tempManifestDir();
    dirs.push(dir);
    const path = writeManifest(
      dir,
      validManifest({
        aaa: { filename: "features/a.ts", exportedName: "doA" },
      }),
    );

    expect(() =>
      resolveServerActionIds(["features/a.ts#doA", "features/b.ts#doB"], {
        manifestPath: path,
        retries: 1,
        require: "all",
      }),
    ).toThrowError(/features\/b\.ts#doB/);
    expect(() =>
      resolveServerActionIds(["features/a.ts#doA", "features/b.ts#doB"], {
        manifestPath: path,
        retries: 1,
        require: "all",
      }),
    ).toThrowError(path);
  });

  it("fails loudly when require=any and no actions resolve", () => {
    const dir = tempManifestDir();
    dirs.push(dir);
    const path = writeManifest(
      dir,
      validManifest({
        aaa: { filename: "features/other.ts", exportedName: "nope" },
      }),
    );

    expect(() =>
      resolveServerActionIds(["features/a.ts#doA", "features/b.ts#doB"], {
        manifestPath: path,
        retries: 1,
        require: "any",
      }),
    ).toThrowError(/features\/a\.ts#doA/);
    expect(() =>
      resolveServerActionIds(["features/a.ts#doA", "features/b.ts#doB"], {
        manifestPath: path,
        retries: 1,
        require: "any",
      }),
    ).toThrowError(path);
  });

  it("re-reads a rewritten manifest (cache invalidation by mtime/size)", () => {
    const dir = tempManifestDir();
    dirs.push(dir);
    const path = writeManifest(
      dir,
      validManifest({
        aaa: { filename: "features/a.ts", exportedName: "doA" },
      }),
    );

    const first = resolveServerActionIds(["features/a.ts#doA"], {
      manifestPath: path,
      retries: 1,
      require: "all",
    });
    expect([...first]).toEqual(["aaa"]);

    // Rewrite manifest with different id for same action.
    writeFileSync(
      path,
      validManifest({
        bbb: { filename: "features/a.ts", exportedName: "doA" },
      }),
    );
    // Ensure mtime/size changes are observable; bump mtime explicitly.
    const now = new Date(Date.now() + 2000);
    utimesSync(path, now, now);
    // Also ensure size differs if mtime resolution is coarse.
    const stat = statSync(path);
    expect(stat.size).toBeGreaterThan(0);

    const second = resolveServerActionIds(["features/a.ts#doA"], {
      manifestPath: path,
      retries: 1,
      require: "all",
    });
    expect([...second]).toEqual(["bbb"]);
  });

  it("does not poison cache when read/stat observe an unstable rewrite", () => {
    const dir = tempManifestDir();
    dirs.push(dir);
    const path = writeManifest(dir, "{}");

    const manifestA = validManifest({
      aaa: { filename: "features/a.ts", exportedName: "doA" },
    });
    const manifestB = validManifest({
      bbb: { filename: "features/a.ts", exportedName: "doA" },
    });
    const reads = [manifestA, manifestB];
    let readCount = 0;
    const readFile = () => reads[Math.min(readCount++, reads.length - 1)];

    // First resolution: pre-read stat S1, read A, post-read stat S2 (changed)
    // => unstable, must not cache A under S2. Second: stable S2/S2 reads B.
    const stats = [
      { mtimeMs: 1, size: 10 },
      { mtimeMs: 2, size: 20 },
      { mtimeMs: 2, size: 20 },
      { mtimeMs: 2, size: 20 },
    ];
    let statCount = 0;
    const statFile = () => stats[Math.min(statCount++, stats.length - 1)];

    const first = resolveServerActionIds(["features/a.ts#doA"], {
      manifestPath: path,
      retries: 1,
      require: "all",
      readFile,
      statFile,
    });
    expect([...first]).toEqual(["aaa"]);

    const second = resolveServerActionIds(["features/a.ts#doA"], {
      manifestPath: path,
      retries: 1,
      require: "all",
      readFile,
      statFile,
    });
    expect([...second]).toEqual(["bbb"]);
    expect(readCount).toBe(2);
  });
});
