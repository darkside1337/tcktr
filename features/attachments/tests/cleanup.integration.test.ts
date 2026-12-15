import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteRunOwnedRows } from "../../../tests/support/cleanup";
import { runAttachmentCleanup } from "../maintenance";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`cleanup test needs ${name}`);
  return value;
}
const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
const secretKey = requiredEnv("SUPABASE_SECRET_KEY");
const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
for (const [name, value] of [
  ["NEXT_PUBLIC_SUPABASE_URL", supabaseUrl],
  ["DIRECT_DATABASE_URL", directDatabaseUrl],
] as const) {
  const host = new URL(value).hostname.replace(/^\[|\]$/g, "");
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(`${name} must be local`);
  }
}
const admin = createClient(supabaseUrl, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const RUN_ID = randomUUID().replace(/-/g, "").slice(0, 10);
const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01,
]);

let postgres: pg.Client;
let orgId = "";
let userId = "";
let authUserId = "";
let ticketId = "";
let messageId = "";
const uploadedPaths: string[] = [];

async function uploadObject(path: string) {
  const result = await admin.storage
    .from("attachments")
    .upload(path, PNG_BYTES, { contentType: "image/png", upsert: true });
  expect(result.error).toBeNull();
  uploadedPaths.push(path);
}

async function objectBytes(path: string): Promise<Uint8Array | null> {
  const result = await admin.storage.from("attachments").download(path);
  if (result.error || !result.data) return null;
  return new Uint8Array(await result.data.arrayBuffer());
}

async function insertAttachment(input: {
  path: string;
  status: "pending" | "available" | "reclaimed";
  sizeBytes: number;
  createdAt?: Date;
}) {
  await postgres.query(
    `insert into public.message_attachments
       (id, organization_id, uploaded_by, storage_path, original_filename,
        content_type, size_bytes, status, created_at)
     values ($1, $2, $3, $4, 'probe.png', 'image/png', $5, 'pending', $6)`,
    [
      input.path,
      orgId,
      userId,
      input.path,
      input.sizeBytes,
      input.createdAt ?? new Date(),
    ],
  );
  if (input.status === "available") {
    await postgres.query(
      "update public.message_attachments set verified_at = now() where id = $1",
      [input.path],
    );
    await postgres.query(
      "update public.message_attachments set status = 'available', message_id = $2 where id = $1",
      [input.path, messageId],
    );
  } else if (input.status === "reclaimed") {
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [input.path],
    );
    await postgres.query(
      "update public.message_attachments set status = 'reclaimed' where id = $1",
      [input.path],
    );
  }
}

async function quotaOf(): Promise<number> {
  const result = await postgres.query<{ storage_used_bytes: string }>(
    "select storage_used_bytes from public.organizations where id = $1",
    [orgId],
  );
  return Number(result.rows[0].storage_used_bytes);
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  orgId = randomUUID();
  userId = randomUUID();
  ticketId = randomUUID();
  messageId = randomUUID();
  const email = `s08-cleanup-${RUN_ID}@example.test`;
  const password = `Cleanup!${randomUUID()}`;
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    throw new Error(created.error?.message ?? "could not create auth user");
  }
  authUserId = created.data.user.id;
  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, 'Cleanup User')",
    [authUserId],
  );
  userId = authUserId;
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [orgId, `cleanup-${RUN_ID}`, `cleanup-${RUN_ID}`],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [`cleanup-${RUN_ID}`, orgId],
  );
  await postgres.query(
    "insert into public.memberships (organization_id, user_id, role, status) values ($1, $2, 'customer', 'active')",
    [orgId, userId],
  );
  await postgres.query(
    `insert into public.tickets (id, organization_id, number, customer_user_id, subject, status)
     values ($1, $2, 1, $3, 'Cleanup ticket', 'open')`,
    [ticketId, orgId, userId],
  );
  await postgres.query(
    `insert into public.messages (id, organization_id, ticket_id, author_user_id, visibility, body)
     values ($1, $2, $3, $4, 'public', 'Cleanup message')`,
    [messageId, orgId, ticketId, userId],
  );
});

afterAll(async () => {
  try {
    if (uploadedPaths.length > 0) {
      await admin.storage.from("attachments").remove(uploadedPaths);
    }
    if (orgId) {
      await deleteRunOwnedRows(postgres, {
        organizationIds: [orgId],
        userIds: [userId],
      });
    }
    if (authUserId) await admin.auth.admin.deleteUser(authUserId);
  } finally {
    await postgres?.end();
  }
});

describe("attachment cleanup job", () => {
  it("removes orphan storage objects, expires stale pending reservations, and leaves live objects untouched", async () => {
    const pendingPath = randomUUID();
    const availablePath = randomUUID();
    const stalePath = randomUUID();
    const reclaimedPath = randomUUID();
    const orphanPath = randomUUID();

    await insertAttachment({
      path: pendingPath,
      status: "pending",
      sizeBytes: 10,
    });
    await insertAttachment({
      path: availablePath,
      status: "available",
      sizeBytes: 10,
    });
    await insertAttachment({
      path: stalePath,
      status: "pending",
      sizeBytes: 30,
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });
    await insertAttachment({
      path: reclaimedPath,
      status: "reclaimed",
      sizeBytes: 10,
    });

    await uploadObject(pendingPath);
    await uploadObject(availablePath);
    await uploadObject(stalePath);
    await uploadObject(reclaimedPath);
    await uploadObject(orphanPath);
    expect(await quotaOf()).toBe(50);

    const first = await runAttachmentCleanup();
    expect(first.reaped.reclaimed).toBeGreaterThanOrEqual(1);
    expect(first.orphansRemoved).toBeGreaterThanOrEqual(2);
    expect(first.orphanDeleteFailed).toBe(0);

    // Orphans and reclaimed-path objects are removed.
    expect(await objectBytes(orphanPath)).toBeNull();
    expect(await objectBytes(reclaimedPath)).toBeNull();

    // Stale pending reservation is expired/reclaimed and its object deleted.
    expect(await objectBytes(stalePath)).toBeNull();
    const staleRow = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = $1",
      [stalePath],
    );
    expect(staleRow.rows[0]?.status).toBe("reclaimed");
    expect(await quotaOf()).toBe(20);

    // Valid pending and available objects remain untouched.
    expect(await objectBytes(pendingPath)).toEqual(PNG_BYTES);
    expect(await objectBytes(availablePath)).toEqual(PNG_BYTES);

    // Second run is idempotent.
    const second = await runAttachmentCleanup();
    expect(second.reaped.attempted).toBe(0);
    expect(second.orphansRemoved).toBe(0);
    expect(second.orphanDeleteFailed).toBe(0);
    expect(await objectBytes(pendingPath)).toEqual(PNG_BYTES);
    expect(await objectBytes(availablePath)).toEqual(PNG_BYTES);
  });
});
