import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  insertPendingAttachment,
  PNG_BYTES,
  quotaOf,
} from "@/tests/support/attachments";
import { requiredEnv } from "@/tests/support/env";
import { createIntegrationRun } from "@/tests/support/integration-run";
import { runAttachmentCleanup } from "@/features/attachments/maintenance";
import { reapAttachments } from "@/features/attachments/mutations";

const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
const secretKey = requiredEnv("SUPABASE_SECRET_KEY");
const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
const admin = createClient(supabaseUrl, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const run = createIntegrationRun("cleanup");

let postgres: pg.Client;
let orgId = "";
let userId = "";
let ticketId = "";
let messageId = "";

async function uploadObject(path: string) {
  const result = await admin.storage
    .from("attachments")
    .upload(path, PNG_BYTES, { contentType: "image/png", upsert: true });
  expect(result.error).toBeNull();
  run.trackAttachmentPath(path);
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
  run.track("message_attachments", input.path);
  run.trackAttachmentPath(input.path);
  await insertPendingAttachment(postgres, {
    id: input.path,
    organizationId: orgId,
    uploadedBy: userId,
    filename: "probe.png",
    contentType: "image/png",
    sizeBytes: input.sizeBytes,
    createdAt: input.createdAt ?? new Date(),
  });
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

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  orgId = run.uuid();
  run.trackOrganization(orgId);
  ticketId = run.uuid();
  run.track("tickets", ticketId);
  messageId = run.uuid();
  run.track("messages", messageId);
  const orgSlug = run.slug("org");
  const created = await run.createConfirmedUser("cleanup");
  userId = created.id;
  await postgres.query(
    "insert into public.profiles (id, display_name) values ($1, 'Cleanup User')",
    [userId],
  );
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [orgId, orgSlug, orgSlug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [orgSlug, orgId],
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
    await run.cleanup(postgres ? { db: postgres, admin } : { admin });
  } finally {
    await postgres?.end();
  }
});

describe("attachment cleanup job", () => {
  it("removes orphan storage objects, expires stale pending reservations, and leaves live objects untouched", async () => {
    const pendingPath = run.uuid();
    const availablePath = run.uuid();
    const stalePath = run.uuid();
    const extraStalePaths = Array.from({ length: 5 }, () => run.uuid());
    const reclaimedPath = run.uuid();
    const orphanPath = run.uuid();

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
    for (const path of extraStalePaths) {
      await insertAttachment({
        path,
        status: "pending",
        sizeBytes: 1,
        createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      });
    }
    await insertAttachment({
      path: reclaimedPath,
      status: "reclaimed",
      sizeBytes: 10,
    });

    await uploadObject(pendingPath);
    await uploadObject(availablePath);
    await uploadObject(stalePath);
    for (const path of extraStalePaths) {
      await uploadObject(path);
    }
    await uploadObject(reclaimedPath);
    await uploadObject(orphanPath);
    expect(await quotaOf(postgres, orgId)).toBe(55);

    const first = await runAttachmentCleanup();
    expect(first.reaped.reclaimed).toBeGreaterThanOrEqual(6);
    expect(first.orphansRemoved).toBeGreaterThanOrEqual(2);
    expect(first.orphanDeleteFailed).toBe(0);

    // Orphans and reclaimed-path objects are removed.
    expect(await objectBytes(orphanPath)).toBeNull();
    expect(await objectBytes(reclaimedPath)).toBeNull();

    // Stale pending reservations are expired/reclaimed and their objects deleted.
    const stalePaths = [stalePath, ...extraStalePaths];
    for (const path of stalePaths) {
      expect(await objectBytes(path)).toBeNull();
    }
    const staleRows = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = any($1::uuid[])",
      [stalePaths],
    );
    expect(staleRows.rows.map((row) => row.status)).toEqual(
      Array.from({ length: stalePaths.length }, () => "reclaimed"),
    );
    expect(await quotaOf(postgres, orgId)).toBe(20);

    // Valid pending and available objects remain untouched.
    expect(await objectBytes(pendingPath)).toEqual(PNG_BYTES);
    expect(await objectBytes(availablePath)).toEqual(PNG_BYTES);

    // Second run is idempotent for this run's rows/objects. Global reaper
    // totals are shared with other runs, so assert per-path/per-org state.
    const second = await runAttachmentCleanup();
    expect(second.orphanDeleteFailed).toBe(0);
    expect(await objectBytes(orphanPath)).toBeNull();
    expect(await objectBytes(reclaimedPath)).toBeNull();
    for (const path of stalePaths) {
      expect(await objectBytes(path)).toBeNull();
    }
    const staleRowsAfterSecond = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = any($1::uuid[])",
      [stalePaths],
    );
    expect(staleRowsAfterSecond.rows.map((row) => row.status)).toEqual(
      Array.from({ length: stalePaths.length }, () => "reclaimed"),
    );
    expect(await quotaOf(postgres, orgId)).toBe(20);
    expect(await objectBytes(pendingPath)).toEqual(PNG_BYTES);
    expect(await objectBytes(availablePath)).toEqual(PNG_BYTES);
  });

  it("resumes a claimed expired batch after its lease expires", async () => {
    const paths = Array.from({ length: 3 }, () => run.uuid());
    const staleAt = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000);
    for (const path of paths) {
      await insertAttachment({
        path,
        status: "pending",
        sizeBytes: 10,
        createdAt: staleAt,
      });
      await uploadObject(path);
    }
    const quotaBefore = await quotaOf(postgres, orgId);

    // The deadline is crossed by the first delete, so the batch is claimed but
    // only one row is processed; the rest stay claimed with a lease.
    let time = 0;
    const deleted: string[] = [];
    const first = await reapAttachments(
      {
        deleteObject: async (path) => {
          time += 10;
          deleted.push(path);
        },
      },
      {
        limit: 3,
        maxBatches: 1,
        respectLock: false,
        deadlineAt: 5,
        now: () => time,
      },
    );
    expect(first).toEqual({ attempted: 1, reclaimed: 1, failed: 0 });
    expect(deleted).toHaveLength(1);
    const processedPath = deleted[0]!;
    const leftoverPaths = paths.filter((path) => path !== processedPath);

    const afterFirst = await postgres.query<{
      id: string;
      status: string;
      reap_claimed_at: Date | null;
    }>(
      "select id, status, reap_claimed_at from public.message_attachments where id = any($1::uuid[])",
      [paths],
    );
    const byId = new Map(afterFirst.rows.map((row) => [row.id, row]));
    expect(byId.get(processedPath)?.status).toBe("reclaimed");
    for (const path of leftoverPaths) {
      expect(byId.get(path)?.status).toBe("expired");
      expect(byId.get(path)?.reap_claimed_at).not.toBeNull();
    }
    // Quota is released once, for the processed row only.
    expect(await quotaOf(postgres, orgId)).toBe(quotaBefore - 10);

    // Lease expiry without sleeping: move the claim into the past.
    await postgres.query(
      "update public.message_attachments set reap_claimed_at = now() - interval '1 minute' where id = any($1::uuid[])",
      [leftoverPaths],
    );

    // One leftover object was already deleted by an earlier partial attempt.
    const alreadyDeleted = leftoverPaths[0]!;
    const removed = await admin.storage
      .from("attachments")
      .remove([alreadyDeleted]);
    expect(removed.error).toBeNull();

    const second = await reapAttachments(
      { deleteObject: async () => undefined },
      { limit: 10, maxBatches: 1, respectLock: false },
    );
    expect(second.failed).toBe(0);
    expect(second.reclaimed).toBeGreaterThanOrEqual(leftoverPaths.length);

    const afterSecond = await postgres.query<{ id: string; status: string }>(
      "select id, status from public.message_attachments where id = any($1::uuid[])",
      [paths],
    );
    expect(afterSecond.rows.every((row) => row.status === "reclaimed")).toBe(
      true,
    );
    expect(await quotaOf(postgres, orgId)).toBe(quotaBefore - 30);

    // A third run leaves this organisation's rows and quota untouched.
    const third = await reapAttachments(
      { deleteObject: async () => undefined },
      { limit: 10, maxBatches: 1, respectLock: false },
    );
    expect(third.failed).toBe(0);
    const afterThird = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = any($1::uuid[])",
      [paths],
    );
    expect(afterThird.rows.every((row) => row.status === "reclaimed")).toBe(
      true,
    );
    expect(await quotaOf(postgres, orgId)).toBe(quotaBefore - 30);
  });

  it("drains cron batches from stale rows even while an inline reaper holds the advisory lock", async () => {
    const seededIds = Array.from({ length: 120 }, () => run.uuid());
    for (const id of seededIds) {
      run.track("message_attachments", id);
      run.trackAttachmentPath(id);
    }
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status, created_at)
       select t.id, $2::uuid, $3::uuid, t.id::text, 'cron-stale.png', 'image/png',
              10, 'pending', now() - interval '26 hours'
         from unnest($1::uuid[]) as t(id)`,
      [seededIds, orgId, userId],
    );

    const locker = new pg.Client({ connectionString: directDatabaseUrl });
    await locker.connect();
    try {
      await locker.query("begin");
      const acquired = await locker.query<{ locked: boolean }>(
        `select pg_try_advisory_xact_lock(
           hashtextextended('tcktr:attachment-reaper', 0)
         ) as locked`,
      );
      expect(acquired.rows[0]?.locked).toBe(true);

      // Inline reaping keeps respecting the shared advisory lock.
      const inline = await reapAttachments({
        deleteObject: async () => undefined,
      });
      expect(inline).toEqual({ attempted: 0, reclaimed: 0, failed: 0 });

      const untouched = await postgres.query<{ status: string }>(
        "select status from public.message_attachments where id = any($1::uuid[])",
        [seededIds],
      );
      expect(untouched.rows.every((row) => row.status === "pending")).toBe(
        true,
      );

      // The cron path bypasses the lock and drains via SKIP LOCKED + leases.
      // The default call budget is capped for Cloudflare Free; this contention
      // test grants enough calls to drain the seeded 120 rows in one run.
      const summary = await runAttachmentCleanup(
        {
          listPage: async () => ({ paths: [], nextOffset: null }),
          deleteObject: async () => undefined,
        },
        { maxExternalCalls: 500 },
      );
      expect(summary.reaped).toEqual({
        attempted: 120,
        reclaimed: 120,
        failed: 0,
      });

      const drained = await postgres.query<{ status: string }>(
        "select status from public.message_attachments where id = any($1::uuid[])",
        [seededIds],
      );
      expect(drained.rows.every((row) => row.status === "reclaimed")).toBe(
        true,
      );
    } finally {
      await locker.query("rollback").catch(() => undefined);
      await locker.end();
    }
  });
});
