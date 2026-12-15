import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ATTACHMENTS_BUCKET,
  deleteStoredObject,
  inspectStoredObject,
  mintDownloadUrl,
  mintUploadTarget,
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
const anonClient = createClient(supabaseUrl, publishableKey, {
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

async function uploadSigned(input: {
  signedUrl: string;
  accessToken: string;
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
  upsert: boolean;
  filename?: string;
}) {
  return rawRequest(input.signedUrl, {
    method: "PUT",
    headers: {
      apikey: publishableKey,
      authorization: `Bearer ${input.accessToken}`,
      "x-upsert": String(input.upsert),
    },
    body: browserUploadForm(
      input.bytes,
      input.filename ?? "probe.bin",
      input.contentType,
    ),
  });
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

describe("user-scoped mint and signed upload", () => {
  it("mints an absolute target with the 7200 s TTL and uploads with the pinned wire shape", async () => {
    const path = randomUUID();
    await insertPending({ path, uploadedBy: userA.id });

    const target = await mintUploadTarget(userA.client, path);
    expect(target.bucket).toBe(ATTACHMENTS_BUCKET);
    expect(target.path).toBe(path);
    expect(target.token).toBeTruthy();
    expect(target.signedUrl).toMatch(/^https?:\/\//);
    expect(new URL(target.signedUrl).searchParams.get("token")).toBe(
      target.token,
    );
    const payload = decodeJwt(target.token);
    expect(payload.scope).toBe("upload");
    expect(payload.upsert).toBe(false);
    expect(Number(payload.exp) - Number(payload.iat)).toBe(7200);
    expect(payload.url).toBe(`${ATTACHMENTS_BUCKET}/${path}`);

    const uploaded = await uploadSigned({
      signedUrl: target.signedUrl,
      accessToken: userA.accessToken,
      bytes: PNG_BYTES as Uint8Array<ArrayBuffer>,
      contentType: "image/png",
      filename: "probe.png",
      upsert: false,
    });
    expect(uploaded.ok, uploaded.body).toBe(true);
    expect(bytesEqual(await downloadStored(path), PNG_BYTES)).toBe(true);
  });

  it("never falls back to the service key when minting without a user session", async () => {
    const path = randomUUID();
    await insertPending({ path, uploadedBy: userA.id });
    await expect(mintUploadTarget(anonClient, path)).rejects.toThrow();
  });

  it("does not overwrite the stored bytes on a second signed PUT even with upsert", async () => {
    const path = randomUUID();
    await insertPending({ path, uploadedBy: userA.id });
    const target = await mintUploadTarget(userA.client, path);
    const first = await uploadSigned({
      signedUrl: target.signedUrl,
      accessToken: userA.accessToken,
      bytes: PNG_BYTES as Uint8Array<ArrayBuffer>,
      contentType: "image/png",
      filename: "probe.png",
      upsert: false,
    });
    expect(first.ok).toBe(true);

    const overwrite = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 99, 99]);
    for (const upsert of [false, true]) {
      const second = await uploadSigned({
        signedUrl: target.signedUrl,
        accessToken: userA.accessToken,
        bytes: overwrite,
        contentType: "image/png",
        filename: "probe.png",
        upsert,
      });
      expect(second.ok).toBe(false);
      expect(second.body).toContain("The resource already exists");
    }
    expect(bytesEqual(await downloadStored(path), PNG_BYTES)).toBe(true);
  });
});

describe("direct unsigned PUT matrix", () => {
  it("rejects unreserved, other-user and expired pending paths, and characterizes the Branch B own-pending path", async () => {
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
    expect(unreservedPut.body).toContain(
      "new row violates row-level security policy",
    );

    const otherPath = randomUUID();
    await insertPending({ path: otherPath, uploadedBy: userB.id });
    const otherPut = await barePut(
      otherPath,
      PNG_BYTES as Uint8Array<ArrayBuffer>,
    );
    expect(otherPut.ok).toBe(false);
    expect(otherPut.body).toContain(
      "new row violates row-level security policy",
    );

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
    expect(expiredPut.body).toContain(
      "new row violates row-level security policy",
    );

    // Branch B characterization: the narrow storage INSERT policy passes
    // P-18 for the caller's own fresh pending path (minting above relies on
    // it), but a direct unsigned PUT is still rejected locally because the
    // storage API needs SELECT on the row and the only SELECT policy admits
    // available attachments (P-6), keeping pending objects undownloadable.
    const ownPath = randomUUID();
    await insertPending({ path: ownPath, uploadedBy: userA.id });
    const ownPut = await barePut(ownPath, PNG_BYTES as Uint8Array<ArrayBuffer>);
    expect(ownPut.ok).toBe(false);
    expect(ownPut.body).toContain("new row violates row-level security policy");
    expect(await downloadStored(ownPath)).toBeNull();
  });
});

describe("signed download and inspection", () => {
  it("downloads through an absolute 60 s URL with attachment disposition", async () => {
    const path = randomUUID();
    await insertPending({ path, uploadedBy: userA.id });
    const target = await mintUploadTarget(userA.client, path);
    expect(
      (
        await uploadSigned({
          signedUrl: target.signedUrl,
          accessToken: userA.accessToken,
          bytes: PDF_BYTES as Uint8Array<ArrayBuffer>,
          contentType: "application/pdf",
          filename: "doc.pdf",
          upsert: false,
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
    }) => {
      const path = randomUUID();
      await insertPending({
        path,
        uploadedBy: userA.id,
        contentType: input.reservedType,
        filename: input.filename ?? "file.bin",
      });
      const target = await mintUploadTarget(userA.client, path);
      const uploaded = await uploadSigned({
        signedUrl: target.signedUrl,
        accessToken: userA.accessToken,
        bytes: input.bytes,
        contentType: input.storedType,
        filename: input.filename ?? "file.bin",
        upsert: false,
      });
      expect(uploaded.ok).toBe(true);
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
      filename: "photo.jpg",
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
    const target = await mintUploadTarget(userA.client, path);
    expect(
      (
        await uploadSigned({
          signedUrl: target.signedUrl,
          accessToken: userA.accessToken,
          bytes: PNG_BYTES as Uint8Array<ArrayBuffer>,
          contentType: "image/png",
          filename: "delete.png",
          upsert: false,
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
