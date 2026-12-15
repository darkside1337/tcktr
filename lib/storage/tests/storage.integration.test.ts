import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ATTACHMENTS_BUCKET,
  deleteStoredObject,
  inspectStoredObject,
  mintDownloadUrl,
} from "../index";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required for storage integration tests`);
  }
  return value;
}

function assertLocal(name: string, value: string) {
  const url = new URL(value);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `${name} points at non-local host ${host}; storage tests only run locally`,
    );
  }
  return url;
}

const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
assertLocal("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);
const publishableKey = requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
const secretKey = requiredEnv("SUPABASE_SECRET_KEY");
const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
assertLocal("DIRECT_DATABASE_URL", directDatabaseUrl);
const storageUrl = `${new URL(supabaseUrl).origin}/storage/v1`;
const RUN_ID = randomUUID().replace(/-/g, "").slice(0, 10);

const admin = createClient(supabaseUrl, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let postgres: pg.Client;

type TestUser = {
  id: string;
  email: string;
  password: string;
  accessToken: string;
  client: SupabaseClient;
};

const createdPaths: string[] = [];
const createdUserIds: string[] = [];
let organizationId = "";
let userA: TestUser;
let userB: TestUser;

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a]);
const PDF_BYTES = new TextEncoder().encode("%PDF-1.7\nprobe");
const TEXT_BYTES = new TextEncoder().encode("hello storage\n");

function browserUploadForm(
  bytes: Uint8Array<ArrayBuffer>,
  filename: string,
  contentType: string,
) {
  const form = new FormData();
  form.append("cacheControl", "3600");
  form.append("", new File([bytes], filename, { type: contentType }));
  return form;
}

async function rawRequest(url: string, init: RequestInit = {}) {
  const response = await fetch(url, init);
  const body = await response.text();
  return { status: response.status, ok: response.ok, body };
}

async function uploadAuthenticated(input: {
  path: string;
  accessToken: string;
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
  filename?: string;
  upsert?: boolean;
}) {
  return rawRequest(
    `${storageUrl}/object/${ATTACHMENTS_BUCKET}/${input.path}`,
    {
      method: "POST",
      headers: {
        apikey: publishableKey,
        authorization: `Bearer ${input.accessToken}`,
        "x-upsert": String(input.upsert ?? false),
      },
      body: browserUploadForm(
        input.bytes,
        input.filename ?? "probe.bin",
        input.contentType,
      ),
    },
  );
}

async function createTestUser(key: string): Promise<TestUser> {
  const email = `s08-storage-${RUN_ID}-${key}-${randomUUID().slice(0, 8)}@example.test`;
  const password = `S08Storage!${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) {
    throw new Error(`could not create test user: ${error?.message}`);
  }
  createdUserIds.push(data.user.id);
  const client = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error || !signedIn.data.session) {
    throw new Error(`could not sign in test user: ${signedIn.error?.message}`);
  }
  return {
    id: data.user.id,
    email,
    password,
    accessToken: signedIn.data.session.access_token,
    client,
  };
}

async function insertPending(input: {
  path: string;
  uploadedBy: string;
  contentType?: string;
  sizeBytes?: number;
  filename?: string;
  createdAt?: Date;
}) {
  await postgres.query(
    `insert into public.message_attachments
       (id, organization_id, uploaded_by, storage_path, original_filename,
        content_type, size_bytes, status, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, 'pending', $8)`,
    [
      input.path,
      organizationId,
      input.uploadedBy,
      input.path,
      input.filename ?? "probe.png",
      input.contentType ?? "image/png",
      input.sizeBytes ?? 1024,
      input.createdAt ?? new Date(),
    ],
  );
  createdPaths.push(input.path);
}

function decodeJwt(token: string): Record<string, unknown> {
  const payload = token.split(".")[1];
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}

async function downloadStored(path: string): Promise<Uint8Array | null> {
  const result = await admin.storage.from(ATTACHMENTS_BUCKET).download(path);
  if (result.error || !result.data) return null;
  return new Uint8Array(await result.data.arrayBuffer());
}

function bytesEqual(a: Uint8Array | null, b: Uint8Array): boolean {
  return (
    a !== null && a.length === b.length && a.every((value, i) => value === b[i])
  );
}

async function storedRowExists(path: string): Promise<boolean> {
  const result = await postgres.query(
    "select 1 from storage.objects where bucket_id = $1 and name = $2",
    [ATTACHMENTS_BUCKET, path],
  );
  return result.rowCount !== 0;
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  organizationId = randomUUID();
  userA = await createTestUser("a");
  userB = await createTestUser("b");

  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, 'Storage A'), ($2, 'Storage B')",
    [userA.id, userB.id],
  );
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [organizationId, `s08-storage-${RUN_ID}`, `s08-storage-${RUN_ID}`],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [`s08-storage-${RUN_ID}`, organizationId],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'customer', 'active'),
       ($1, $3, 'customer', 'active')`,
    [organizationId, userA.id, userB.id],
  );
});

afterAll(async () => {
  try {
    if (createdPaths.length > 0) {
      await admin.storage.from(ATTACHMENTS_BUCKET).remove(createdPaths);
    }
    if (organizationId) {
      await postgres.query(
        "delete from public.message_attachments where organization_id = $1",
        [organizationId],
      );
      await postgres.query(
        "delete from public.organization_slugs where organization_id = $1",
        [organizationId],
      );
      await postgres.query(
        "delete from public.memberships where organization_id = $1",
        [organizationId],
      );
      await postgres.query("delete from public.organizations where id = $1", [
        organizationId,
      ]);
      await postgres.query(
        "delete from public.profiles where id = any($1::uuid[])",
        [createdUserIds],
      );
    }
    for (const userId of createdUserIds) {
      await admin.auth.admin.deleteUser(userId);
    }
  } finally {
    await postgres?.end();
  }
});

describe("attachment bucket", () => {
  it("is private with the 10 MB limit and exact allowed MIME types", async () => {
    const bucket = await admin.storage.getBucket(ATTACHMENTS_BUCKET);
    expect(bucket.error).toBeNull();
    expect(bucket.data).toBeTruthy();
    expect(bucket.data?.public).toBe(false);
    expect(bucket.data?.file_size_limit).toBe(10_485_760);
    expect(bucket.data?.allowed_mime_types).toEqual([
      "image/png",
      "image/jpeg",
      "image/webp",
      "image/gif",
      "application/pdf",
      "text/plain",
      "text/csv",
      "text/markdown",
    ]);
  });
});

describe("authenticated direct upload policy", () => {
  it("uploads directly with the user's session JWT and no signed URL", async () => {
    const path = randomUUID();
    await insertPending({ path, uploadedBy: userA.id, sizeBytes: 1024 });

    const uploaded = await uploadAuthenticated({
      path,
      accessToken: userA.accessToken,
      bytes: PNG_BYTES as Uint8Array<ArrayBuffer>,
      contentType: "image/png",
      filename: "probe.png",
    });
    expect(uploaded.ok, uploaded.body).toBe(true);
    expect(bytesEqual(await downloadStored(path), PNG_BYTES)).toBe(true);

    const noSession = await rawRequest(
      `${storageUrl}/object/${ATTACHMENTS_BUCKET}/${path}`,
      {
        method: "POST",
        headers: { apikey: publishableKey, "x-upsert": "false" },
        body: browserUploadForm(
          JPEG_BYTES as Uint8Array<ArrayBuffer>,
          "probe.jpg",
          "image/jpeg",
        ),
      },
    );
    expect(noSession.ok).toBe(false);
  });

  it("rejects upload after the reservation is rejected or deleted", async () => {
    const expiredPath = randomUUID();
    await insertPending({
      path: expiredPath,
      uploadedBy: userA.id,
      sizeBytes: 1024,
    });
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [expiredPath],
    );
    const expired = await uploadAuthenticated({
      path: expiredPath,
      accessToken: userA.accessToken,
      bytes: PNG_BYTES as Uint8Array<ArrayBuffer>,
      contentType: "image/png",
      filename: "probe.png",
    });
    expect(expired.ok).toBe(false);
    expect(expired.body).toContain("row-level security policy");
    expect(await storedRowExists(expiredPath)).toBe(false);

    const reclaimedPath = randomUUID();
    await insertPending({
      path: reclaimedPath,
      uploadedBy: userA.id,
      sizeBytes: 1024,
    });
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [reclaimedPath],
    );
    await postgres.query(
      "update public.message_attachments set status = 'reclaimed' where id = $1",
      [reclaimedPath],
    );
    const reclaimed = await uploadAuthenticated({
      path: reclaimedPath,
      accessToken: userA.accessToken,
      bytes: PNG_BYTES as Uint8Array<ArrayBuffer>,
      contentType: "image/png",
      filename: "probe.png",
    });
    expect(reclaimed.ok).toBe(false);
    expect(reclaimed.body).toContain("row-level security policy");

    const deletedPath = randomUUID();
    await insertPending({
      path: deletedPath,
      uploadedBy: userA.id,
      sizeBytes: 1024,
    });
    await postgres.query(
      "delete from public.message_attachments where id = $1",
      [deletedPath],
    );
    const deleted = await uploadAuthenticated({
      path: deletedPath,
      accessToken: userA.accessToken,
      bytes: PNG_BYTES as Uint8Array<ArrayBuffer>,
      contentType: "image/png",
      filename: "probe.png",
    });
    expect(deleted.ok).toBe(false);
    expect(deleted.body).toContain("row-level security policy");
    expect(await storedRowExists(deletedPath)).toBe(false);
  });

  it("enforces the reserved size in the INSERT policy and the 10 MB bucket cap", async () => {
    const path = randomUUID();
    await insertPending({
      path,
      uploadedBy: userA.id,
      sizeBytes: 10,
      contentType: "image/png",
    });
    const tooLargeForReservation = await uploadAuthenticated({
      path,
      accessToken: userA.accessToken,
      bytes: new Uint8Array(20).fill(0x41) as Uint8Array<ArrayBuffer>,
      contentType: "image/png",
      filename: "too-big.png",
    });
    expect(tooLargeForReservation.ok).toBe(false);
    expect(tooLargeForReservation.body).toContain("row-level security policy");
    expect(await storedRowExists(path)).toBe(false);

    const fits = await uploadAuthenticated({
      path,
      accessToken: userA.accessToken,
      bytes: new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2,
      ]) as Uint8Array<ArrayBuffer>,
      contentType: "image/png",
      filename: "fits.png",
    });
    expect(fits.ok, fits.body).toBe(true);

    const bucketCapPath = randomUUID();
    await insertPending({
      path: bucketCapPath,
      uploadedBy: userA.id,
      sizeBytes: 10_485_760,
      contentType: "image/png",
    });
    const overBucketCap = await uploadAuthenticated({
      path: bucketCapPath,
      accessToken: userA.accessToken,
      bytes: new Uint8Array(10_485_761) as Uint8Array<ArrayBuffer>,
      contentType: "image/png",
      filename: "over-bucket-cap.png",
    });
    expect(overBucketCap.ok).toBe(false);
    expect(await storedRowExists(bucketCapPath)).toBe(false);
  });

  it("rejects uploading to another user's reservation path", async () => {
    const path = randomUUID();
    await insertPending({ path, uploadedBy: userB.id, sizeBytes: 1024 });
    const result = await uploadAuthenticated({
      path,
      accessToken: userA.accessToken,
      bytes: PNG_BYTES as Uint8Array<ArrayBuffer>,
      contentType: "image/png",
      filename: "other.png",
    });
    expect(result.ok).toBe(false);
    expect(result.body).toContain("row-level security policy");
    expect(await storedRowExists(path)).toBe(false);
  });

  it("does not overwrite an existing object with upsert false or true (no UPDATE policy)", async () => {
    const path = randomUUID();
    await insertPending({ path, uploadedBy: userA.id, sizeBytes: 1024 });
    const first = await uploadAuthenticated({
      path,
      accessToken: userA.accessToken,
      bytes: PNG_BYTES as Uint8Array<ArrayBuffer>,
      contentType: "image/png",
      filename: "probe.png",
    });
    expect(first.ok, first.body).toBe(true);

    const overwrite = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 99, 99]);
    const duplicate = await uploadAuthenticated({
      path,
      accessToken: userA.accessToken,
      bytes: overwrite as Uint8Array<ArrayBuffer>,
      contentType: "image/png",
      filename: "probe.png",
      upsert: false,
    });
    expect(duplicate.ok).toBe(false);
    expect(duplicate.body).toContain("already exists");

    const updateAttempt = await uploadAuthenticated({
      path,
      accessToken: userA.accessToken,
      bytes: overwrite as Uint8Array<ArrayBuffer>,
      contentType: "image/png",
      filename: "probe.png",
      upsert: true,
    });
    expect(updateAttempt.ok).toBe(false);
    expect(updateAttempt.body).toContain("row-level security policy");
    expect(bytesEqual(await downloadStored(path), PNG_BYTES)).toBe(true);
  });

  it("rejects a MIME mismatch in the policy before the server verification", async () => {
    const path = randomUUID();
    await insertPending({
      path,
      uploadedBy: userA.id,
      sizeBytes: 1024,
      contentType: "image/png",
    });
    const result = await uploadAuthenticated({
      path,
      accessToken: userA.accessToken,
      bytes: JPEG_BYTES as Uint8Array<ArrayBuffer>,
      contentType: "image/jpeg",
      filename: "wrong.jpg",
    });
    expect(result.ok).toBe(false);
    expect(result.body).toContain("row-level security policy");
  });
});

describe("direct unsigned PUT matrix", () => {
  it("rejects unreserved, other-user and expired pending paths", async () => {
    const barePut = async (path: string, bytes: Uint8Array<ArrayBuffer>) =>
      rawRequest(`${storageUrl}/object/${ATTACHMENTS_BUCKET}/${path}`, {
        method: "PUT",
        headers: {
          apikey: publishableKey,
          authorization: `Bearer ${userA.accessToken}`,
          "content-type": "image/png",
        },
        body: bytes,
      });

    const unreserved = randomUUID();
    const unreservedPut = await barePut(
      unreserved,
      PNG_BYTES as Uint8Array<ArrayBuffer>,
    );
    expect(unreservedPut.ok).toBe(false);
    expect(unreservedPut.body).toContain("row-level security policy");

    const otherPath = randomUUID();
    await insertPending({ path: otherPath, uploadedBy: userB.id });
    const otherPut = await barePut(
      otherPath,
      PNG_BYTES as Uint8Array<ArrayBuffer>,
    );
    expect(otherPut.ok).toBe(false);
    expect(otherPut.body).toContain("row-level security policy");

    const oldPath = randomUUID();
    await insertPending({
      path: oldPath,
      uploadedBy: userA.id,
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });
    const expiredPut = await barePut(
      oldPath,
      PNG_BYTES as Uint8Array<ArrayBuffer>,
    );
    expect(expiredPut.ok).toBe(false);
    expect(expiredPut.body).toContain("row-level security policy");
    expect(await storedRowExists(oldPath)).toBe(false);
  });
});

describe("signed download and inspection", () => {
  it("downloads through an absolute 60 s URL with attachment disposition", async () => {
    const path = randomUUID();
    await insertPending({
      path,
      uploadedBy: userA.id,
      contentType: "application/pdf",
      filename: "doc.pdf",
    });
    expect(
      (
        await uploadAuthenticated({
          path,
          accessToken: userA.accessToken,
          bytes: PDF_BYTES as Uint8Array<ArrayBuffer>,
          contentType: "application/pdf",
          filename: "doc.pdf",
        })
      ).ok,
    ).toBe(true);

    const signedUrl = await mintDownloadUrl(path, "doc.pdf");
    expect(signedUrl).toMatch(/^https?:\/\//);
    const token = new URL(signedUrl).searchParams.get("token");
    expect(token).toBeTruthy();
    const payload = decodeJwt(token ?? "");
    expect(Number(payload.exp) - Number(payload.iat)).toBe(60);

    const response = await fetch(signedUrl);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(response.headers.get("content-disposition")).toContain("doc.pdf");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(bytesEqual(bytes, PDF_BYTES)).toBe(true);
  });

  it("inspects with HEAD and ranged GET: ok, too-large, type-mismatch and missing", async () => {
    const put = async (input: {
      bytes: Uint8Array<ArrayBuffer>;
      storedType: string;
      reservedType: string;
      reservedSize?: number;
      filename?: string;
      bypassPolicy?: boolean;
    }) => {
      const path = randomUUID();
      await insertPending({
        path,
        uploadedBy: userA.id,
        contentType: input.reservedType,
        sizeBytes: input.reservedSize ?? 1024,
        filename: input.filename ?? "file.bin",
      });
      if (input.bypassPolicy) {
        const uploaded = await admin.storage
          .from(ATTACHMENTS_BUCKET)
          .upload(path, input.bytes, {
            contentType: input.storedType,
            upsert: false,
          });
        expect(uploaded.error).toBeNull();
      } else {
        const uploaded = await uploadAuthenticated({
          path,
          accessToken: userA.accessToken,
          bytes: input.bytes,
          contentType: input.storedType,
          filename: input.filename ?? "file.bin",
        });
        expect(uploaded.ok, uploaded.body).toBe(true);
      }
      return path;
    };

    const goodPng = await put({
      bytes: PNG_BYTES as Uint8Array<ArrayBuffer>,
      storedType: "image/png",
      reservedType: "image/png",
      filename: "good.png",
    });
    await expect(
      inspectStoredObject({
        path: goodPng,
        reservedSizeBytes: PNG_BYTES.length,
        contentType: "image/png",
      }),
    ).resolves.toEqual({ status: "ok", sizeBytes: PNG_BYTES.length });

    const shrunk = await put({
      bytes: TEXT_BYTES as Uint8Array<ArrayBuffer>,
      storedType: "text/plain",
      reservedType: "text/plain",
      filename: "note.txt",
    });
    await expect(
      inspectStoredObject({
        path: shrunk,
        reservedSizeBytes: TEXT_BYTES.length + 100,
        contentType: "text/plain",
      }),
    ).resolves.toEqual({ status: "ok", sizeBytes: TEXT_BYTES.length });

    const oversized = await put({
      bytes: JPEG_BYTES as Uint8Array<ArrayBuffer>,
      storedType: "image/jpeg",
      reservedType: "image/jpeg",
      reservedSize: JPEG_BYTES.length - 1,
      filename: "photo.jpg",
      bypassPolicy: true,
    });
    await expect(
      inspectStoredObject({
        path: oversized,
        reservedSizeBytes: JPEG_BYTES.length - 1,
        contentType: "image/jpeg",
      }),
    ).resolves.toEqual({
      status: "too-large",
      sizeBytes: JPEG_BYTES.length,
    });

    const wrongMagic = await put({
      bytes: JPEG_BYTES as Uint8Array<ArrayBuffer>,
      storedType: "image/png",
      reservedType: "image/png",
      filename: "liar.png",
    });
    await expect(
      inspectStoredObject({
        path: wrongMagic,
        reservedSizeBytes: 1024,
        contentType: "image/png",
      }),
    ).resolves.toEqual({ status: "type-mismatch" });

    const wrongDeclared = await put({
      bytes: PNG_BYTES as Uint8Array<ArrayBuffer>,
      storedType: "image/jpeg",
      reservedType: "image/png",
      filename: "declared.png",
      bypassPolicy: true,
    });
    await expect(
      inspectStoredObject({
        path: wrongDeclared,
        reservedSizeBytes: 1024,
        contentType: "image/png",
      }),
    ).resolves.toEqual({ status: "type-mismatch" });

    const nulText = new Uint8Array([0x68, 0x00, 0x69]);
    const badText = await put({
      bytes: nulText as Uint8Array<ArrayBuffer>,
      storedType: "text/plain",
      reservedType: "text/plain",
      filename: "bad.txt",
    });
    await expect(
      inspectStoredObject({
        path: badText,
        reservedSizeBytes: 1024,
        contentType: "text/plain",
      }),
    ).resolves.toEqual({ status: "type-mismatch" });

    await expect(
      inspectStoredObject({
        path: randomUUID(),
        reservedSizeBytes: 1024,
        contentType: "image/png",
      }),
    ).resolves.toEqual({ status: "missing" });
  });

  it("deletes an object and treats a missing object as confirmed deleted", async () => {
    const path = randomUUID();
    await insertPending({ path, uploadedBy: userA.id });
    expect(
      (
        await uploadAuthenticated({
          path,
          accessToken: userA.accessToken,
          bytes: PNG_BYTES as Uint8Array<ArrayBuffer>,
          contentType: "image/png",
          filename: "delete.png",
        })
      ).ok,
    ).toBe(true);
    expect(await downloadStored(path)).not.toBeNull();

    await deleteStoredObject(path);
    expect(await downloadStored(path)).toBeNull();
    await expect(deleteStoredObject(path)).resolves.toBeUndefined();
    await expect(
      inspectStoredObject({
        path,
        reservedSizeBytes: 1024,
        contentType: "image/png",
      }),
    ).resolves.toEqual({ status: "missing" });
  });
});
