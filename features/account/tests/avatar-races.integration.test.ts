import pg from "pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import { requiredEnv } from "../../../tests/support/env";
import { removeOwnAvatar, uploadOwnAvatar } from "../mutations";

const storage = vi.hoisted(() => ({
  objects: new Set<string>(),
  uploadAvatarObject: vi.fn(),
  removeAvatarObject: vi.fn(),
}));

vi.mock("../../../lib/storage", () => ({
  uploadAvatarObject: storage.uploadAvatarObject,
  removeAvatarObject: storage.removeAvatarObject,
}));

const run = createIntegrationRun("avatar-races");
const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

function avatarFile(): File {
  return new File([PNG_BYTES], "avatar.png", { type: "image/png" });
}

async function seedProfile(avatarPath: string | null): Promise<string> {
  const id = run.uuid();
  run.trackProfile(id);
  await postgres.query(
    "insert into public.profiles (id, display_name, avatar_path) values ($1, $2, $3)",
    [id, "Avatar Race User", avatarPath],
  );
  return id;
}

async function referencedAvatar(userId: string): Promise<string | null> {
  const row = await postgres.query<{ avatar_path: string | null }>(
    "select avatar_path from public.profiles where id = $1",
    [userId],
  );
  return row.rows[0].avatar_path;
}

// Holds the profile row lock in a separate connection so both operations can
// finish their reads before either write proceeds, without sleeps.
async function beginProfileGate(userId: string): Promise<() => Promise<void>> {
  await postgres.query("begin");
  await postgres.query(
    "select id from public.profiles where id = $1 for update",
    [userId],
  );
  return async () => {
    await postgres.query("commit");
  };
}

async function waitForProfileLockWaiters(count: number): Promise<void> {
  const deadline = Date.now() + 5000;
  for (;;) {
    // Blocked row-lock waiters show either a transaction-id or a tuple wait.
    const row = await postgres.query<{ waiting: number }>(
      `select count(distinct pid)::int as waiting
         from pg_locks
        where not granted`,
    );
    if (row.rows[0].waiting >= count) return;
    if (Date.now() > deadline) {
      throw new Error(
        `timed out waiting for ${count} profile lock waiters; saw ${row.rows[0].waiting}`,
      );
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

// The invariant: the profile references at most one object, and every object in
// storage is exactly that referenced one (no orphans, no dangling reference).
function expectConsistentObjectSet(referenced: string | null): void {
  expect([...storage.objects].sort()).toEqual(referenced ? [referenced] : []);
}

beforeAll(async () => {
  postgres = new pg.Client({
    connectionString: requiredEnv("DIRECT_DATABASE_URL"),
  });
  await postgres.connect();
  // The shared test pool deliberately uses one connection; races need two.
  (getPool() as unknown as { options: { max: number } }).options.max = 4;
});

beforeEach(() => {
  storage.objects.clear();
  storage.uploadAvatarObject.mockReset();
  storage.removeAvatarObject.mockReset();
  storage.uploadAvatarObject.mockImplementation(
    async (input: { userId: string }) => {
      const path = `${input.userId}/${run.uuid()}`;
      storage.objects.add(path);
      return { path };
    },
  );
  storage.removeAvatarObject.mockImplementation(async (path: string) => {
    storage.objects.delete(path);
  });
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
    await getPool().end();
  }
});

describe("avatar mutation races", () => {
  it("serialises concurrent uploads so exactly one referenced object remains", async () => {
    const userId = await seedProfile(null);
    const original = `${userId}/original`;
    storage.objects.add(original);
    await postgres.query(
      "update public.profiles set avatar_path = $2 where id = $1",
      [userId, original],
    );

    const release = await beginProfileGate(userId);
    const first = uploadOwnAvatar(claimsFor(userId), avatarFile());
    let second: Promise<{ avatarUrl: string }>;
    try {
      await waitForProfileLockWaiters(1);
      second = uploadOwnAvatar(claimsFor(userId), avatarFile());
      await waitForProfileLockWaiters(2);
    } finally {
      await release();
    }
    const results = await Promise.allSettled([first, second]);

    expect(results.map((result) => result.status)).toEqual([
      "fulfilled",
      "fulfilled",
    ]);
    const referenced = await referencedAvatar(userId);
    expect(referenced).not.toBeNull();
    expect(referenced).not.toBe(original);
    expectConsistentObjectSet(referenced);
  });

  it("keeps profile and storage consistent when an upload races a removal (upload first)", async () => {
    const userId = await seedProfile(null);
    const original = `${userId}/original`;
    storage.objects.add(original);
    await postgres.query(
      "update public.profiles set avatar_path = $2 where id = $1",
      [userId, original],
    );

    const release = await beginProfileGate(userId);
    const upload = uploadOwnAvatar(claimsFor(userId), avatarFile());
    let removal: Promise<void>;
    try {
      await waitForProfileLockWaiters(1);
      removal = removeOwnAvatar(claimsFor(userId));
      await waitForProfileLockWaiters(2);
    } finally {
      await release();
    }
    const results = await Promise.allSettled([upload, removal]);

    expect(results.map((result) => result.status)).toEqual([
      "fulfilled",
      "fulfilled",
    ]);
    expectConsistentObjectSet(await referencedAvatar(userId));
  });

  it("keeps profile and storage consistent when a removal races an upload (removal first)", async () => {
    const userId = await seedProfile(null);
    const original = `${userId}/original`;
    storage.objects.add(original);
    await postgres.query(
      "update public.profiles set avatar_path = $2 where id = $1",
      [userId, original],
    );

    const release = await beginProfileGate(userId);
    const removal = removeOwnAvatar(claimsFor(userId));
    let upload: Promise<{ avatarUrl: string }>;
    try {
      await waitForProfileLockWaiters(1);
      upload = uploadOwnAvatar(claimsFor(userId), avatarFile());
      await waitForProfileLockWaiters(2);
    } finally {
      await release();
    }
    const results = await Promise.allSettled([removal, upload]);

    expect(results.map((result) => result.status)).toEqual([
      "fulfilled",
      "fulfilled",
    ]);
    expectConsistentObjectSet(await referencedAvatar(userId));
  });

  it("removes the just-uploaded object when the profile update fails", async () => {
    const userId = await seedProfile(null);
    await postgres.query(
      "update public.profiles set is_deleted = true, display_name = 'Deleted User' where id = $1",
      [userId],
    );

    await expect(
      uploadOwnAvatar(claimsFor(userId), avatarFile()),
    ).rejects.toMatchObject({ name: "ForbiddenError" });

    expect(storage.uploadAvatarObject).toHaveBeenCalledTimes(1);
    expect([...storage.objects]).toEqual([]);
  });
});
