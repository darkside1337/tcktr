import { cpSync, mkdtempSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { checkSnapshotChain } from "../../scripts/db/snapshot-chain.mts";

const migrationsDir = fileURLToPath(
  new URL("../../drizzle/migrations", import.meta.url),
);

describe("drizzle migration snapshot chain", () => {
  it("forms one linear chain whose leaf matches drizzle/schema.ts", async () => {
    await expect(checkSnapshotChain()).resolves.toEqual([]);
  });

  it("rejects a missing snapshot in the chain", async () => {
    const fixture = mkdtempSync(join(tmpdir(), "tcktr-snapshot-chain-"));
    try {
      cpSync(migrationsDir, fixture, { recursive: true });
      unlinkSync(
        join(
          fixture,
          "20261217160000_notifications_unread_index",
          "snapshot.json",
        ),
      );

      const failures = await checkSnapshotChain({ migrationsDir: fixture });

      expect(failures).toEqual(
        expect.arrayContaining([
          expect.stringContaining(
            "20261217160000_notifications_unread_index is missing snapshot.json",
          ),
        ]),
      );
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });
});
