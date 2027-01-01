import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PNG_BYTES } from "@/tests/support/attachments";
import { sweepIntegrationMarkers } from "@/tests/support/integration-global-setup";
import {
  createIntegrationAdminClient,
  createIntegrationRun,
} from "@/tests/support/integration-run";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:env`",
  );
}

let postgres: pg.Client;
const admin = createIntegrationAdminClient();

async function uploadAvatar(path: string) {
  const result = await admin.storage
    .from("avatars")
    .upload(path, PNG_BYTES, { contentType: "image/png", upsert: false });
  expect(result.error).toBeNull();
}

async function avatarExists(path: string): Promise<boolean> {
  const result = await admin.storage.from("avatars").download(path);
  return !result.error && result.data !== null;
}

async function seedProfile(
  id: string,
  displayName: string,
  avatarPath: string,
): Promise<void> {
  await postgres.query(
    "insert into public.profiles (id, display_name, avatar_path) values ($1, $2, $3)",
    [id, displayName, avatarPath],
  );
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterAll(async () => {
  await postgres?.end();
});

describe("integration avatar cleanup", () => {
  it("deletes run-owned avatar objects discovered from the database", async () => {
    const run = createIntegrationRun("avatar-cleanup");
    const user = await run.createConfirmedUser("avatar-cleanup-owner");
    const avatarPath = `${user.id}/${run.uuid()}.png`;
    const foreignId = run.uuid();
    const foreignAvatarPath = `${foreignId}/${run.uuid()}.png`;

    await uploadAvatar(avatarPath);
    await uploadAvatar(foreignAvatarPath);
    await seedProfile(user.id, "Avatar Cleanup Owner", avatarPath);
    await seedProfile(foreignId, "Foreign Avatar Owner", foreignAvatarPath);
    run.trackProfile(user.id);

    try {
      expect(await avatarExists(avatarPath)).toBe(true);

      await run.cleanup({ db: postgres, admin });

      expect(await avatarExists(avatarPath)).toBe(false);
      expect(await avatarExists(foreignAvatarPath)).toBe(true);
      const remaining = await postgres.query<{ id: string }>(
        "select id from public.profiles where id = any($1::uuid[])",
        [[user.id, foreignId]],
      );
      expect(remaining.rows).toEqual([{ id: foreignId }]);
    } finally {
      await admin.storage
        .from("avatars")
        .remove([avatarPath, foreignAvatarPath]);
      await postgres.query("delete from public.profiles where id = $1", [
        foreignId,
      ]);
      await run.cleanup({ db: postgres, admin }).catch(() => undefined);
    }
  });

  it("sweeps run-owned avatar objects discovered from the database", async () => {
    const run = createIntegrationRun("avatar-sweep");
    const user = await run.createConfirmedUser("avatar-sweep-owner");
    const avatarPath = `${user.id}/${run.uuid()}.png`;
    const foreignId = run.uuid();
    const foreignAvatarPath = `${foreignId}/${run.uuid()}.png`;
    const markersDir = mkdtempSync(join(tmpdir(), "tcktr-avatar-sweep-"));

    await uploadAvatar(avatarPath);
    await uploadAvatar(foreignAvatarPath);
    await seedProfile(user.id, "Avatar Sweep Owner", avatarPath);
    await seedProfile(foreignId, "Foreign Avatar Owner", foreignAvatarPath);
    run.trackProfile(user.id);

    // Simulate the crashed run: its marker/journal sit in the sweep directory.
    copyFileSync(run.markerPath, join(markersDir, `${run.id}.json`));
    copyFileSync(run.journalPath, join(markersDir, `${run.id}.journal`));
    rmSync(run.markerPath, { force: true });
    rmSync(run.journalPath, { force: true });

    try {
      expect(await avatarExists(avatarPath)).toBe(true);

      await sweepIntegrationMarkers(markersDir);

      expect(await avatarExists(avatarPath)).toBe(false);
      expect(await avatarExists(foreignAvatarPath)).toBe(true);
      const remaining = await postgres.query<{ id: string }>(
        "select id from public.profiles where id = any($1::uuid[])",
        [[user.id, foreignId]],
      );
      expect(remaining.rows).toEqual([{ id: foreignId }]);
    } finally {
      rmSync(markersDir, { recursive: true, force: true });
      await admin.storage
        .from("avatars")
        .remove([avatarPath, foreignAvatarPath]);
      await postgres.query("delete from public.profiles where id = $1", [
        foreignId,
      ]);
      await run.cleanup({ db: postgres, admin }).catch(() => undefined);
    }
  });
});
