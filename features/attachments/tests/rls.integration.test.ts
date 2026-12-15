import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../../lib/db/with-user-transaction";
import { deleteRunOwnedRows } from "../../../tests/support/cleanup";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`RLS integration tests need ${name}`);
  }
  return value;
}
const databaseUrl = requiredEnv("DATABASE_URL");
const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
const publishableKey = requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
const secretKey = requiredEnv("SUPABASE_SECRET_KEY");
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
for (const [name, value] of [
  ["NEXT_PUBLIC_SUPABASE_URL", supabaseUrl],
  ["DIRECT_DATABASE_URL", directDatabaseUrl],
] as const) {
  const host = new URL(value).hostname.replace(/^\[|\]$/g, "");
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(`${name} must be local for attachment RLS tests`);
  }
}

const RUN_ID = randomUUID().replace(/-/g, "").slice(0, 10);
const storageUrl = `${new URL(supabaseUrl).origin}/storage/v1`;
const admin = createClient(supabaseUrl, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01,
]);

type AuthUser = {
  id: string;
  email: string;
  password: string;
  accessToken: string;
};

let postgres: pg.Client;
const organizationIds: string[] = [];
const profileIds: string[] = [];
const uploadedPaths: string[] = [];

const ids: Record<string, string> = {
  staff: randomUUID(),
  customerA: randomUUID(),
  customerB: randomUUID(),
  otherOrgCustomer: randomUUID(),
  orgA: randomUUID(),
  orgB: randomUUID(),
  ticketA: randomUUID(),
  messagePublic: randomUUID(),
  messageInternal: randomUUID(),
  pendingA: randomUUID(),
  pendingB: randomUUID(),
  expiredA: randomUUID(),
  reclaimedA: randomUUID(),
  publicA: randomUUID(),
  internalA: randomUUID(),
  unreserved: randomUUID(),
};

let users: Record<"staff" | "customerA" | "customerB" | "other", AuthUser>;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

async function createAuthUser(
  key: string,
): Promise<AuthUser & { client: SupabaseClient }> {
  const email = `s08-rls-${RUN_ID}-${key}-${randomUUID().slice(0, 6)}@example.test`;
  const password = `S08Rls!${randomUUID()}`;
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    throw new Error(`could not create auth user: ${created.error?.message}`);
  }
  profileIds.push(created.data.user.id);
  const client = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error || !signedIn.data.session) {
    throw new Error(`could not sign in auth user: ${signedIn.error?.message}`);
  }
  return {
    id: created.data.user.id,
    email,
    password,
    accessToken: signedIn.data.session.access_token,
    client,
  };
}

async function insertAttachment(input: {
  id: string;
  uploadedBy: string;
  status: "pending" | "available" | "expired" | "reclaimed";
  messageId?: string;
  createdAt?: Date;
}) {
  await postgres.query(
    `insert into public.message_attachments
       (id, organization_id, uploaded_by, storage_path, original_filename,
        content_type, size_bytes, status, created_at)
     values ($1, $2, $3, $4, 'probe.png', 'image/png', 10, 'pending', $5)`,
    [
      input.id,
      ids.orgA,
      input.uploadedBy,
      input.id,
      input.createdAt ?? new Date(),
    ],
  );
  if (input.status !== "pending") {
    await postgres.query(
      "update public.message_attachments set verified_at = now() where id = $1",
      [input.id],
    );
  }
  if (input.status === "available") {
    await postgres.query(
      "update public.message_attachments set status = 'available', message_id = $2 where id = $1",
      [input.id, input.messageId],
    );
  } else if (input.status === "expired") {
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [input.id],
    );
  } else if (input.status === "reclaimed") {
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [input.id],
    );
    await postgres.query(
      "update public.message_attachments set status = 'reclaimed' where id = $1",
      [input.id],
    );
  }
}

async function uploadFixtureObject(path: string) {
  const result = await admin.storage
    .from("attachments")
    .upload(path, PNG_BYTES, { contentType: "image/png", upsert: true });
  if (result.error) {
    throw new Error(
      `could not upload fixture object ${path}: ${result.error.message}`,
    );
  }
  uploadedPaths.push(path);
}

async function storageGet(path: string, accessToken: string) {
  const response = await fetch(`${storageUrl}/object/attachments/${path}`, {
    headers: {
      apikey: publishableKey,
      authorization: `Bearer ${accessToken}`,
    },
  });
  const body = await response.arrayBuffer();
  return {
    status: response.status,
    ok: response.ok,
    bytes: new Uint8Array(body),
  };
}

async function rawPut(path: string, accessToken: string) {
  const response = await fetch(`${storageUrl}/object/attachments/${path}`, {
    method: "PUT",
    headers: {
      apikey: publishableKey,
      authorization: `Bearer ${accessToken}`,
      "content-type": "image/png",
    },
    body: PNG_BYTES,
  });
  return { ok: response.ok, body: await response.text() };
}

async function uploadStandard(path: string, accessToken: string) {
  const form = new FormData();
  form.append("cacheControl", "3600");
  form.append(
    "",
    new File([PNG_BYTES as Uint8Array<ArrayBuffer>], "probe.png", {
      type: "image/png",
    }),
  );
  const response = await fetch(`${storageUrl}/object/attachments/${path}`, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      authorization: `Bearer ${accessToken}`,
      "x-upsert": "false",
    },
    body: form,
  });
  return { ok: response.ok, body: await response.text() };
}

async function visibleAttachmentIds(userId: string): Promise<string[]> {
  return withUserTransaction(claimsFor(userId), async (tx) => {
    const rows = await tx.execute<{ id: string }>(
      `select id from public.message_attachments order by id`,
      "objects",
    );
    return rows.map((row) => row.id);
  });
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  users = {
    staff: await createAuthUser("staff"),
    customerA: await createAuthUser("customer-a"),
    customerB: await createAuthUser("customer-b"),
    other: await createAuthUser("other"),
  };
  ids.staff = users.staff.id;
  ids.customerA = users.customerA.id;
  ids.customerB = users.customerB.id;
  ids.otherOrgCustomer = users.other.id;
  organizationIds.push(ids.orgA, ids.orgB);

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'RLS Staff'), ($2, 'RLS Customer A'), ($3, 'RLS Customer B'), ($4, 'RLS Other')`,
    [ids.staff, ids.customerA, ids.customerB, ids.otherOrgCustomer],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'RLS Org A', $3), ($2, 'RLS Org B', $4)`,
    [ids.orgA, ids.orgB, `s08-rls-${RUN_ID}-a`, `s08-rls-${RUN_ID}-b`],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3), ($2, $4)`,
    [`s08-rls-${RUN_ID}-a`, `s08-rls-${RUN_ID}-b`, ids.orgA, ids.orgB],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'),
       ($1, $3, 'customer', 'active'),
       ($1, $4, 'customer', 'active'),
       ($5, $6, 'customer', 'active')`,
    [
      ids.orgA,
      ids.staff,
      ids.customerA,
      ids.customerB,
      ids.orgB,
      ids.otherOrgCustomer,
    ],
  );
  await postgres.query(
    `insert into public.tickets (id, organization_id, number, customer_user_id, subject, status)
     values ($1, $2, 1, $3, 'RLS ticket', 'open')`,
    [ids.ticketA, ids.orgA, ids.customerA],
  );
  await postgres.query(
    `insert into public.messages (id, organization_id, ticket_id, author_user_id, visibility, body)
     values
       ($1, $3, $4, $5, 'public', 'Public message'),
       ($2, $3, $4, $6, 'internal', 'Internal note')`,
    [
      ids.messagePublic,
      ids.messageInternal,
      ids.orgA,
      ids.ticketA,
      ids.customerA,
      ids.staff,
    ],
  );

  await insertAttachment({
    id: ids.pendingA,
    uploadedBy: ids.customerA,
    status: "pending",
  });
  await insertAttachment({
    id: ids.pendingB,
    uploadedBy: ids.customerB,
    status: "pending",
  });
  await insertAttachment({
    id: ids.expiredA,
    uploadedBy: ids.customerA,
    status: "expired",
  });
  await insertAttachment({
    id: ids.reclaimedA,
    uploadedBy: ids.customerA,
    status: "reclaimed",
  });
  await insertAttachment({
    id: ids.publicA,
    uploadedBy: ids.customerA,
    status: "available",
    messageId: ids.messagePublic,
  });
  await insertAttachment({
    id: ids.internalA,
    uploadedBy: ids.staff,
    status: "available",
    messageId: ids.messageInternal,
  });

  await uploadFixtureObject(ids.pendingA);
  await uploadFixtureObject(ids.publicA);
  await uploadFixtureObject(ids.internalA);
});

afterAll(async () => {
  try {
    if (uploadedPaths.length > 0) {
      await admin.storage.from("attachments").remove(uploadedPaths);
    }
    if (postgres) {
      await deleteRunOwnedRows(postgres, {
        organizationIds,
        userIds: profileIds,
      });
    }
    for (const user of Object.values(users ?? {})) {
      await admin.auth.admin.deleteUser(user.id);
    }
  } finally {
    await getPool().end();
    await postgres?.end();
  }
});

describe("message_attachments RLS visibility", () => {
  it("shows uploaders their own pending/expired/reclaimed rows and available rows by message visibility", async () => {
    const customerA = await visibleAttachmentIds(ids.customerA);
    expect(customerA).toEqual(
      [ids.pendingA, ids.expiredA, ids.reclaimedA, ids.publicA].sort(),
    );
    expect(customerA).not.toContain(ids.internalA);
    expect(customerA).not.toContain(ids.pendingB);

    const customerB = await visibleAttachmentIds(ids.customerB);
    expect(customerB).toEqual([ids.pendingB]);
    expect(customerB).not.toContain(ids.publicA);
    expect(customerB).not.toContain(ids.internalA);

    const staff = await visibleAttachmentIds(ids.staff);
    expect(staff).toEqual([ids.publicA, ids.internalA].sort());
    expect(staff).not.toContain(ids.pendingA);

    expect(await visibleAttachmentIds(ids.otherOrgCustomer)).toEqual([]);
  });
});

describe("storage objects RLS", () => {
  it("allows public attachment reads to the ticket customer and staff, denies other customers and tenants", async () => {
    const owner = await storageGet(ids.publicA, users.customerA.accessToken);
    expect(owner.ok).toBe(true);
    expect(owner.bytes).toEqual(PNG_BYTES);

    const staff = await storageGet(ids.publicA, users.staff.accessToken);
    expect(staff.ok).toBe(true);

    const otherCustomer = await storageGet(
      ids.publicA,
      users.customerB.accessToken,
    );
    expect(otherCustomer.ok).toBe(false);

    const otherOrg = await storageGet(ids.publicA, users.other.accessToken);
    expect(otherOrg.ok).toBe(false);
  });

  it("allows internal attachment reads to staff only and denies the ticket customer", async () => {
    const staff = await storageGet(ids.internalA, users.staff.accessToken);
    expect(staff.ok).toBe(true);
    expect(staff.bytes).toEqual(PNG_BYTES);

    const customer = await storageGet(
      ids.internalA,
      users.customerA.accessToken,
    );
    expect(customer.ok).toBe(false);

    const otherCustomer = await storageGet(
      ids.internalA,
      users.customerB.accessToken,
    );
    expect(otherCustomer.ok).toBe(false);
  });

  it("does not allow pending objects to be downloaded directly", async () => {
    const owner = await storageGet(ids.pendingA, users.customerA.accessToken);
    expect(owner.ok).toBe(false);
    const staff = await storageGet(ids.pendingA, users.staff.accessToken);
    expect(staff.ok).toBe(false);
  });

  it("keeps the bucket private and rejects direct unsigned PUTs", async () => {
    const bucket = await admin.storage.getBucket("attachments");
    expect(bucket.data?.public).toBe(false);

    const publicUrl = `${storageUrl}/object/public/attachments/${ids.publicA}`;
    expect((await fetch(publicUrl)).ok).toBe(false);
    expect(
      (
        await fetch(publicUrl, {
          headers: { apikey: publishableKey },
        })
      ).ok,
    ).toBe(false);

    const unreservedPut = await rawPut(
      ids.unreserved,
      users.customerA.accessToken,
    );
    expect(unreservedPut.ok).toBe(false);
    expect(unreservedPut.body).toContain(
      "new row violates row-level security policy",
    );

    const otherUserPathPut = await rawPut(
      ids.pendingA,
      users.customerB.accessToken,
    );
    expect(otherUserPathPut.ok).toBe(false);
    expect(otherUserPathPut.body).toContain(
      "new row violates row-level security policy",
    );

    const expiredPath = randomUUID();
    await insertAttachment({
      id: expiredPath,
      uploadedBy: ids.customerA,
      status: "pending",
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });
    uploadedPaths.push(expiredPath);
    const expiredPut = await rawPut(expiredPath, users.customerA.accessToken);
    expect(expiredPut.ok).toBe(false);
    expect(expiredPut.body).toContain(
      "new row violates row-level security policy",
    );
  });

  it("allows standard authenticated upload only for the caller's own pending path and denies delete/overwrite", async () => {
    const uploadPath = randomUUID();
    await insertAttachment({
      id: uploadPath,
      uploadedBy: ids.customerA,
      status: "pending",
    });
    const own = await uploadStandard(uploadPath, users.customerA.accessToken);
    expect(own.ok, own.body).toBe(true);
    uploadedPaths.push(uploadPath);

    const otherUser = await uploadStandard(
      ids.pendingB,
      users.customerA.accessToken,
    );
    expect(otherUser.ok).toBe(false);
    expect(otherUser.body).toContain("row-level security policy");

    const expiredPath = randomUUID();
    await insertAttachment({
      id: expiredPath,
      uploadedBy: ids.customerA,
      status: "pending",
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });
    const expired = await uploadStandard(
      expiredPath,
      users.customerA.accessToken,
    );
    expect(expired.ok).toBe(false);
    expect(expired.body).toContain("row-level security policy");

    const overwrite = await uploadStandard(
      uploadPath,
      users.customerA.accessToken,
    );
    expect(overwrite.ok).toBe(false);

    const deleteResponse = await fetch(
      `${storageUrl}/object/attachments/${uploadPath}`,
      {
        method: "DELETE",
        headers: {
          apikey: publishableKey,
          authorization: `Bearer ${users.customerA.accessToken}`,
        },
      },
    );
    expect(deleteResponse.ok).toBe(false);
    const stillThere = await admin.storage
      .from("attachments")
      .download(uploadPath);
    expect(stillThere.error).toBeNull();

    const rejectedPath = randomUUID();
    await insertAttachment({
      id: rejectedPath,
      uploadedBy: ids.customerA,
      status: "expired",
    });
    const rejected = await uploadStandard(
      rejectedPath,
      users.customerA.accessToken,
    );
    expect(rejected.ok).toBe(false);
    expect(rejected.body).toContain("row-level security policy");
  });
});
