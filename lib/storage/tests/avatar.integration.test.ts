import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../db/client";
import {
  createAvatarSignedUrl,
  removeAvatarObject,
  uploadAvatarObject,
} from "../index";
import {
  createIntegrationAdminClient,
  createIntegrationRun,
} from "../../../tests/support/integration-run";
import { requiredEnv } from "../../../tests/support/env";

const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
const publishableKey = requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
const storageUrl = `${new URL(supabaseUrl).origin}/storage/v1`;

const run = createIntegrationRun("s11-avatar");
const admin = createIntegrationAdminClient();

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

let postgres: pg.Client;
let userA: Awaited<ReturnType<typeof run.createAuthenticatedUser>>;
let userB: Awaited<ReturnType<typeof run.createAuthenticatedUser>>;

function decodeJwt(token: string): Record<string, unknown> {
  const payload = token.split(".")[1];
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}

async function storedObject(path: string): Promise<Uint8Array | null> {
  const result = await admin.storage.from("avatars").download(path);
  if (result.error || !result.data) return null;
  return new Uint8Array(await result.data.arrayBuffer());
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  userA = await run.createAuthenticatedUser({ key: "avatar-a" });
  userB = await run.createAuthenticatedUser({ key: "avatar-b" });
  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, 'Avatar A'), ($2, 'Avatar B')",
    [userA.id, userB.id],
  );
  run.trackProfile(userA.id);
  run.trackProfile(userB.id);
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres, admin });
  } finally {
    await postgres?.end();
    await getPool().end();
  }
});

describe("avatars storage bucket", () => {
  it("is private with the 2 MB limit and exact allowed MIME types", async () => {
    const bucket = await admin.storage.getBucket("avatars");
    expect(bucket.error).toBeNull();
    expect(bucket.data).toMatchObject({
      id: "avatars",
      name: "avatars",
      public: false,
      file_size_limit: 2 * 1024 * 1024,
      allowed_mime_types: ["image/png", "image/jpeg", "image/webp"],
    });
  });

  it("has no storage.objects policy for avatars: direct authenticated upload is rejected", async () => {
    const policies = await postgres.query<{ policyname: string }>(
      `select policyname from pg_policies
        where schemaname = 'storage' and tablename = 'objects'
          and (coalesce(qual, '') like '%avatars%' or coalesce(with_check, '') like '%avatars%')`,
    );
    expect(policies.rows).toHaveLength(0);

    const path = `${userA.id}/${run.uuid()}`;
    const form = new FormData();
    form.append("cacheControl", "3600");
    form.append(
      "",
      new File([PNG_BYTES as Uint8Array<ArrayBuffer>], "avatar.png", {
        type: "image/png",
      }),
    );
    const response = await fetch(`${storageUrl}/object/avatars/${path}`, {
      method: "POST",
      headers: {
        apikey: publishableKey,
        authorization: `Bearer ${userA.accessToken}`,
        "x-upsert": "false",
      },
      body: form,
    });
    const body = await response.text();
    expect(response.ok).toBe(false);
    expect(body).toMatch(/row-level security|not allowed|403/i);
    expect(await storedObject(path)).toBeNull();
  });
});

describe("avatar storage helpers", () => {
  it("uploads to the server-generated userId/randomUUID path and signs a 60 s download", async () => {
    const { path } = await uploadAvatarObject({
      userId: userA.id,
      bytes: PNG_BYTES,
      contentType: "image/png",
    });
    run.trackAvatarPath(path);
    expect(path).toMatch(new RegExp(`^${userA.id}/[0-9a-f-]{36}$`));
    const stored = await storedObject(path);
    expect(stored).not.toBeNull();
    expect(Array.from(stored ?? [])).toEqual(Array.from(PNG_BYTES));

    const signedUrl = await createAvatarSignedUrl(path);
    expect(signedUrl).toMatch(/^https?:\/\//);
    const token = new URL(signedUrl).searchParams.get("token");
    expect(token).toBeTruthy();
    const payload = decodeJwt(token ?? "");
    expect(Number(payload.exp) - Number(payload.iat)).toBe(60);

    const response = await fetch(signedUrl);
    expect(response.status).toBe(200);
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(Array.from(bytes)).toEqual(Array.from(PNG_BYTES));

    await removeAvatarObject(path);
    expect(await storedObject(path)).toBeNull();
    await expect(removeAvatarObject(path)).resolves.toBeUndefined();
  });

  it("rejects an oversized avatar at the bucket limit when uploaded through the admin helper", async () => {
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set(PNG_BYTES.subarray(0, 12), 0);
    await expect(
      uploadAvatarObject({
        userId: userB.id,
        bytes: big,
        contentType: "image/png",
      }),
    ).rejects.toThrow(/avatar|upload|too large|size/i);
  });
});
