import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { getPool } from "@/lib/db/client";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import {
  AttachmentRejectedError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  QuotaExceededError,
  UnauthenticatedError,
} from "@/lib/observability/errors";
import {
  claimsFor,
  failureOf,
  insertPendingAttachment,
  quotaOf,
  runConcurrentQuotaRace,
  sqlState,
} from "@/tests/support/attachments";
import { requiredEnv } from "@/tests/support/env";
import { createIntegrationRun } from "@/tests/support/integration-run";
import {
  bindAttachmentsInTransaction,
  createAttachmentUpload,
  reapAttachments,
  removeAttachmentUpload,
  verifyAttachmentUpload,
  type AttachmentStorageDeps,
} from "@/features/attachments/mutations";
import { getAttachmentDownload } from "@/features/attachments/queries";
import { createTicket } from "@/features/tickets/mutations";
import { createReply } from "@/features/conversations/mutations";
import {
  listPublicMessages,
  listThreadMessages,
} from "@/features/conversations/queries";

const storageMocks = vi.hoisted(() => ({
  mintDownloadUrl: vi.fn(),
}));

function resetAttachmentStorageMocks() {
  storageMocks.mintDownloadUrl.mockReset();
}

vi.mock("@/lib/storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/storage")>();
  return {
    ...actual,
    mintDownloadUrl: storageMocks.mintDownloadUrl,
  };
});

const databaseUrl = requiredEnv("DATABASE_URL");
const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");

const MAX_FILE = 10_485_760;
const QUOTA = 524_288_000;

const run = createIntegrationRun("s08-ops");

let postgres: pg.Client;

type Workspace = {
  orgId: string;
  ownerId: string;
  agentId: string;
  customerAId: string;
  customerBId: string;
  otherOrgId: string;
  otherOwnerId: string;
  otherCustomerId: string;
  ticketId: string;
  publicMessageId: string;
  internalMessageId: string;
};

async function seedWorkspace(): Promise<Workspace> {
  const slug = run.slug("org");
  const otherSlug = run.slug("other-org");
  const ws: Workspace = {
    orgId: run.uuid(),
    ownerId: run.uuid(),
    agentId: run.uuid(),
    customerAId: run.uuid(),
    customerBId: run.uuid(),
    otherOrgId: run.uuid(),
    otherOwnerId: run.uuid(),
    otherCustomerId: run.uuid(),
    ticketId: run.uuid(),
    publicMessageId: run.uuid(),
    internalMessageId: run.uuid(),
  };
  run.trackOrganization(ws.orgId);
  run.trackOrganization(ws.otherOrgId);
  for (const userId of [
    ws.ownerId,
    ws.agentId,
    ws.customerAId,
    ws.customerBId,
    ws.otherOwnerId,
    ws.otherCustomerId,
  ]) {
    run.trackProfile(userId);
  }
  run.track("tickets", ws.ticketId);
  run.track("messages", ws.publicMessageId);
  run.track("messages", ws.internalMessageId);

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Owner'), ($2, 'Agent'), ($3, 'Customer A'), ($4, 'Customer B'),
       ($5, 'Other Owner'), ($6, 'Other Customer')`,
    [
      ws.ownerId,
      ws.agentId,
      ws.customerAId,
      ws.customerBId,
      ws.otherOwnerId,
      ws.otherCustomerId,
    ],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Ops Org', $3), ($2, 'Other Ops Org', $4)`,
    [ws.orgId, ws.otherOrgId, slug, otherSlug],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3), ($2, $4)`,
    [slug, otherSlug, ws.orgId, ws.otherOrgId],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'), ($1, $3, 'agent', 'active'),
       ($1, $4, 'customer', 'active'), ($1, $5, 'customer', 'active'),
       ($6, $7, 'owner', 'active'), ($6, $8, 'customer', 'active')`,
    [
      ws.orgId,
      ws.ownerId,
      ws.agentId,
      ws.customerAId,
      ws.customerBId,
      ws.otherOrgId,
      ws.otherOwnerId,
      ws.otherCustomerId,
    ],
  );
  await postgres.query(
    `insert into public.tickets (id, organization_id, number, customer_user_id, subject, status)
     values ($1, $2, 1, $3, 'Attachment ticket', 'open')`,
    [ws.ticketId, ws.orgId, ws.customerAId],
  );
  await postgres.query(
    `insert into public.messages (id, organization_id, ticket_id, author_user_id, visibility, body)
     values
       ($1, $3, $4, $5, 'public', 'Public message'),
       ($2, $3, $4, $6, 'internal', 'Internal note')`,
    [
      ws.publicMessageId,
      ws.internalMessageId,
      ws.orgId,
      ws.ticketId,
      ws.customerAId,
      ws.agentId,
    ],
  );
  return ws;
}

async function seedVerifiedPending(
  ws: Workspace,
  uploadedBy: string,
  options: { sizeBytes?: number; filename?: string; contentType?: string } = {},
): Promise<string> {
  const id = run.uuid();
  await insertPendingAttachment(postgres, {
    id,
    organizationId: ws.orgId,
    uploadedBy,
    filename: options.filename ?? "verified.txt",
    contentType: options.contentType ?? "text/plain",
    sizeBytes: options.sizeBytes ?? 10,
    onInserted: (insertedId) => {
      run.track("message_attachments", insertedId);
      run.trackAttachmentPath(insertedId);
    },
  });
  await postgres.query(
    "update public.message_attachments set verified_at = now() where id = $1",
    [id],
  );
  return id;
}

async function seedStalePending(
  ws: Workspace,
  uploadedBy: string,
  options: {
    filename: string;
    sizeBytes: number;
    verified?: boolean;
    ageHours?: number;
  },
): Promise<string> {
  const id = run.uuid();
  await postgres.query(
    `insert into public.message_attachments
       (id, organization_id, uploaded_by, storage_path, original_filename,
        content_type, size_bytes, status, created_at)
     values ($1, $2, $3, $4, $5, 'text/plain', $6, 'pending',
             now() - ($7::int * interval '1 hour'))`,
    [
      id,
      ws.orgId,
      uploadedBy,
      id,
      options.filename,
      options.sizeBytes,
      options.ageHours ?? 25,
    ],
  );
  run.track("message_attachments", id);
  run.trackAttachmentPath(id);
  if (options.verified) {
    await postgres.query(
      "update public.message_attachments set verified_at = now() where id = $1",
      [id],
    );
  }
  return id;
}

async function seedAvailable(
  ws: Workspace,
  uploadedBy: string,
  messageId: string,
  options: { sizeBytes?: number; filename?: string; contentType?: string } = {},
): Promise<string> {
  const id = await seedVerifiedPending(ws, uploadedBy, options);
  await postgres.query(
    "update public.message_attachments set status = 'available', message_id = $2 where id = $1",
    [id, messageId],
  );
  return id;
}

async function attachmentRow(id: string) {
  const result = await postgres.query<{
    status: string;
    message_id: string | null;
    size_bytes: string;
    verified_at: Date | null;
    storage_path: string;
  }>(
    "select status, message_id, size_bytes, verified_at, storage_path from public.message_attachments where id = $1",
    [id],
  );
  return result.rows[0];
}

// Plain stub for delete injections that are never asserted on; asserted
// delete/inspect mocks stay per-test vi.fn()s below.
async function noopDeleteObject(): Promise<void> {}

// Deterministic pg_locks probe: waits until some backend is blocked by the
// given pid. The waiter is already blocked when this returns; it never creates
// a lock or relies on a sleep for ordering.
async function waitUntilBlockedBy(
  observer: pg.Client,
  blockerPid: number,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const result = await observer.query(
          `select 1
             from pg_stat_activity
            where cardinality(pg_blocking_pids(pid)) > 0
              and $1::int = any(pg_blocking_pids(pid))
            limit 1`,
          [blockerPid],
        );
        return result.rowCount === 1;
      },
      {
        timeout: 10_000,
        interval: 10,
        message: `no transaction ever waited on pid ${blockerPid}`,
      },
    )
    .toBe(true);
}

function okInspect(sizeBytes: number) {
  return vi.fn(async () => ({ status: "ok" as const, sizeBytes }));
}

async function createIntent(
  ws: Workspace,
  userId: string,
  overrides: Partial<{
    originalFilename: string;
    contentType: string;
    sizeBytes: number;
    existingAttachmentIds: string[];
  }> = {},
  deps?: Partial<AttachmentStorageDeps>,
) {
  const created = await createAttachmentUpload(
    claimsFor(userId),
    ws.orgId,
    {
      originalFilename: "note.txt",
      contentType: "text/plain",
      sizeBytes: 10,
      existingAttachmentIds: [],
      ...overrides,
    },
    { deleteObject: deps?.deleteObject ?? noopDeleteObject },
  );
  run.track("message_attachments", created.attachmentId);
  run.trackAttachmentPath(created.attachmentId);
  return created;
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterEach(() => {
  vi.clearAllMocks();
  resetAttachmentStorageMocks();
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
  await getPool().end();
});

describe("createAttachmentUpload", () => {
  it("rejects disallowed type and oversized files before reserving", async () => {
    const ws = await seedWorkspace();
    await expect(
      createAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        {
          originalFilename: "bad.zip",
          contentType: "application/zip",
          sizeBytes: 10,
          existingAttachmentIds: [],
        },
        { deleteObject: noopDeleteObject },
      ),
    ).rejects.toMatchObject({
      name: "AttachmentRejectedError",
      reason: "type",
    });
    await expect(
      createAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        {
          originalFilename: "big.txt",
          contentType: "text/plain",
          sizeBytes: MAX_FILE + 1,
          existingAttachmentIds: [],
        },
        { deleteObject: noopDeleteObject },
      ),
    ).rejects.toMatchObject({ reason: "size" });
    await expect(
      createAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        {
          originalFilename: "zero.txt",
          contentType: "text/plain",
          sizeBytes: 0,
          existingAttachmentIds: [],
        },
        { deleteObject: noopDeleteObject },
      ),
    ).rejects.toMatchObject({ reason: "size" });

    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });

  it("checks count and combined size against caller-supplied existing ids before insert", async () => {
    const ws = await seedWorkspace();
    const existing: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const created = await createIntent(ws, ws.customerAId);
      existing.push(created.attachmentId);
    }
    await expect(
      createAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        {
          originalFilename: "sixth.txt",
          contentType: "text/plain",
          sizeBytes: 10,
          existingAttachmentIds: existing,
        },
        { deleteObject: noopDeleteObject },
      ),
    ).rejects.toMatchObject({ reason: "too-many" });

    const ws2 = await seedWorkspace();
    const a = await createIntent(ws2, ws2.customerAId, { sizeBytes: MAX_FILE });
    const b = await createIntent(ws2, ws2.customerAId, { sizeBytes: MAX_FILE });
    await expect(
      createAttachmentUpload(
        claimsFor(ws2.customerAId),
        ws2.orgId,
        {
          originalFilename: "third.txt",
          contentType: "text/plain",
          sizeBytes: 6 * 1024 * 1024,
          existingAttachmentIds: [a.attachmentId, b.attachmentId],
        },
        { deleteObject: noopDeleteObject },
      ),
    ).rejects.toMatchObject({ reason: "total-size" });

    const exact = await createIntent(ws2, ws2.customerAId, {
      sizeBytes: 5 * 1024 * 1024,
      existingAttachmentIds: [a.attachmentId, b.attachmentId],
    });
    expect(exact.upload.bucket).toBe("attachments");
  });

  it("maps more than five existing attachment ids to too-many before reserving", async () => {
    const ws = await seedWorkspace();
    const six = Array.from({ length: 6 }, () => run.uuid());
    await expect(
      createAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        {
          originalFilename: "sixth.txt",
          contentType: "text/plain",
          sizeBytes: 10,
          existingAttachmentIds: six,
        },
        { deleteObject: noopDeleteObject },
      ),
    ).rejects.toMatchObject({
      name: "AttachmentRejectedError",
      reason: "too-many",
    });
    await expect(
      createAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        {
          originalFilename: "malformed.txt",
          contentType: "text/plain",
          sizeBytes: 10,
          existingAttachmentIds: [...six.slice(0, 5), "not-a-uuid"],
        },
        { deleteObject: noopDeleteObject },
      ),
    ).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });

  it("rejects foreign, missing and non-draft existing attachment ids as ValidationError", async () => {
    const ws = await seedWorkspace();
    const mine = await createIntent(ws, ws.customerAId);
    await expect(
      createAttachmentUpload(
        claimsFor(ws.customerBId),
        ws.orgId,
        {
          originalFilename: "other.txt",
          contentType: "text/plain",
          sizeBytes: 10,
          existingAttachmentIds: [mine.attachmentId],
        },
        { deleteObject: noopDeleteObject },
      ),
    ).rejects.toMatchObject({ code: "not_available" });

    const available = await seedAvailable(
      ws,
      ws.customerAId,
      ws.publicMessageId,
    );
    await expect(
      createAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        {
          originalFilename: "bound.txt",
          contentType: "text/plain",
          sizeBytes: 10,
          existingAttachmentIds: [available],
        },
        { deleteObject: noopDeleteObject },
      ),
    ).rejects.toMatchObject({ code: "not_available" });

    await expect(
      createAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        {
          originalFilename: "missing.txt",
          contentType: "text/plain",
          sizeBytes: 10,
          existingAttachmentIds: [run.uuid()],
        },
        { deleteObject: noopDeleteObject },
      ),
    ).rejects.toMatchObject({ code: "not_available" });
  });

  it("drops stale pending and expired existing ids instead of failing the intent", async () => {
    const ws = await seedWorkspace();
    // Both stale rows are 10 MB: if either counted toward the batch, adding
    // the 20-byte file below would be rejected for total size.
    const stalePending = await seedStalePending(ws, ws.customerAId, {
      filename: "stale-pending.txt",
      sizeBytes: MAX_FILE,
      ageHours: 30,
    });
    const expired = await seedStalePending(ws, ws.customerAId, {
      filename: "expired.txt",
      sizeBytes: MAX_FILE,
      ageHours: 25,
    });
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [expired],
    );
    const fresh = await seedVerifiedPending(ws, ws.customerAId, {
      filename: "fresh.txt",
      sizeBytes: 10,
    });

    const created = await createIntent(ws, ws.customerAId, {
      sizeBytes: 20,
      // Duplicate stale id is deduped; order stays the request order.
      existingAttachmentIds: [stalePending, expired, stalePending, fresh],
    });

    expect(created.droppedAttachmentIds).toEqual([stalePending, expired]);
    expect((await attachmentRow(created.attachmentId))?.status).toBe("pending");
    expect((await attachmentRow(fresh))?.status).toBe("pending");
  });

  it("drops a stale pending id the bounded reaper has not reached yet", async () => {
    const ws = await seedWorkspace();
    // The inline reaper claims at most five rows, oldest first; the newest
    // stale row is left pending and must still be dropped by the stale check.
    for (const ageHours of [30, 29, 28, 27, 26]) {
      await seedStalePending(ws, ws.customerAId, {
        filename: `older-${ageHours}.txt`,
        sizeBytes: 10,
        ageHours,
      });
    }
    const newestStale = await seedStalePending(ws, ws.customerAId, {
      filename: "newest-stale.txt",
      sizeBytes: 10,
      ageHours: 25,
    });

    const created = await createIntent(ws, ws.customerAId, {
      existingAttachmentIds: [newestStale],
    });

    expect(created.droppedAttachmentIds).toEqual([newestStale]);
    // Proof it was dropped for staleness, not because the reaper expired it.
    expect((await attachmentRow(newestStale))?.status).toBe("pending");
  });

  it("maps quota exhaustion to QuotaExceededError without reserving", async () => {
    const ws = await seedWorkspace();
    await postgres.query(
      "update public.organizations set storage_used_bytes = $2 where id = $1",
      [ws.orgId, QUOTA - 5],
    );
    await expect(
      createAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        {
          originalFilename: "over.txt",
          contentType: "text/plain",
          sizeBytes: 10,
          existingAttachmentIds: [],
        },
        { deleteObject: noopDeleteObject },
      ),
    ).rejects.toBeInstanceOf(QuotaExceededError);
    expect(await quotaOf(postgres, ws.orgId)).toBe(QUOTA - 5);
  });

  it("reaps expired rows lazily at intent: delete failure holds quota and does not fail the intent, then success releases", async () => {
    const ws = await seedWorkspace();
    const oldId = await seedStalePending(ws, ws.customerAId, {
      filename: "old.txt",
      sizeBytes: 30,
    });

    const failingDelete = vi.fn(async () => {
      throw new Error("storage delete failed");
    });
    const first = await createIntent(
      ws,
      ws.customerAId,
      { sizeBytes: 10 },
      { deleteObject: failingDelete },
    );
    expect(failingDelete).toHaveBeenCalledWith(oldId);
    expect((await attachmentRow(oldId))?.status).toBe("expired");
    expect(await quotaOf(postgres, ws.orgId)).toBe(40);

    const succeedingDelete = vi.fn(async () => undefined);
    const second = await createIntent(
      ws,
      ws.customerAId,
      { sizeBytes: 20 },
      { deleteObject: succeedingDelete },
    );
    expect(succeedingDelete).toHaveBeenCalledWith(oldId);
    expect((await attachmentRow(oldId))?.status).toBe("reclaimed");
    expect(await quotaOf(postgres, ws.orgId)).toBe(30);
    expect(first.attachmentId).not.toBe(second.attachmentId);
  });

  it("does not block independent drafts/panels with five pending attachments already held", async () => {
    const ws = await seedWorkspace();
    for (let index = 0; index < 5; index += 1) {
      await createIntent(ws, ws.customerAId, {
        existingAttachmentIds: [],
      });
    }
    const extra = await createIntent(ws, ws.agentId, {
      existingAttachmentIds: [],
    });
    expect(extra.attachmentId).toBeTruthy();
    expect(await quotaOf(postgres, ws.orgId)).toBe(60);
  });

  it("can reserve beyond five for independent intents; bind remains authoritative", async () => {
    const ws = await seedWorkspace();
    const existing: string[] = [];
    for (let index = 0; index < 4; index += 1) {
      existing.push((await createIntent(ws, ws.customerAId)).attachmentId);
    }
    const concurrentA = await createIntent(ws, ws.customerAId, {
      existingAttachmentIds: existing,
    });
    const concurrentB = await createIntent(ws, ws.customerAId, {
      existingAttachmentIds: existing,
    });
    expect(concurrentA.attachmentId).not.toBe(concurrentB.attachmentId);

    // Verify all six pending rows so they can be bound.
    for (const id of [
      ...existing,
      concurrentA.attachmentId,
      concurrentB.attachmentId,
    ]) {
      await postgres.query(
        "update public.message_attachments set verified_at = now() where id = $1",
        [id],
      );
    }
    const message = await postgres.query<{ id: string }>(
      `insert into public.messages (organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, 'public', 'Six attachments') returning id`,
      [ws.orgId, ws.ticketId, ws.customerAId],
    );
    run.track("messages", message.rows[0].id);
    const ids = [
      ...existing,
      concurrentA.attachmentId,
      concurrentB.attachmentId,
    ];
    await expect(
      withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: message.rows[0].id,
          attachmentIds: ids,
        }),
      ),
    ).rejects.toMatchObject({ reason: "too-many" });
    // Rollback leaves every attachment pending/unbound.
    for (const id of ids) {
      expect((await attachmentRow(id))?.status).toBe("pending");
    }
  });

  it("requires authentication and active membership", async () => {
    const ws = await seedWorkspace();
    await expect(
      createAttachmentUpload(
        null,
        ws.orgId,
        {
          originalFilename: "a.txt",
          contentType: "text/plain",
          sizeBytes: 10,
          existingAttachmentIds: [],
        },
        { deleteObject: noopDeleteObject },
      ),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
    await expect(
      createAttachmentUpload(
        claimsFor(ws.otherCustomerId),
        ws.orgId,
        {
          originalFilename: "a.txt",
          contentType: "text/plain",
          sizeBytes: 10,
          existingAttachmentIds: [],
        },
        { deleteObject: noopDeleteObject },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("returns the authenticated upload target for the pending reservation", async () => {
    const ws = await seedWorkspace();
    const created = await createIntent(ws, ws.customerAId, { sizeBytes: 10 });
    expect(created.upload).toEqual({
      bucket: "attachments",
      path: created.attachmentId,
    });
    expect((await attachmentRow(created.attachmentId))?.status).toBe("pending");
  });

  it("reserves quota atomically under two concurrent connections", async () => {
    const ws = await seedWorkspace();
    await postgres.query(
      "update public.organizations set storage_used_bytes = $2 where id = $1",
      [ws.orgId, QUOTA - 1000],
    );
    const error = await runConcurrentQuotaRace({
      connectionString: databaseUrl,
      monitor: postgres,
      firstApplicationName: `${run.id}-mut-race-a`,
      secondApplicationName: `${run.id}-mut-race-b`,
      organizationId: ws.orgId,
      userId: ws.customerAId,
      firstFilename: "race-a.txt",
      secondFilename: "race-b.txt",
      contentType: "text/plain",
      sizeBytes: 600,
    });
    expect(error).toBeInstanceOf(Error);
    expect(sqlState(error)).toBe("53000");
    expect(await quotaOf(postgres, ws.orgId)).toBe(QUOTA - 400);
  });
});

describe("verifyAttachmentUpload", () => {
  it("shrinks size, verifies idempotently and returns summaries after bind", async () => {
    const ws = await seedWorkspace();
    const created = await createIntent(ws, ws.customerAId, { sizeBytes: 20 });
    const inspect = okInspect(8);
    const summary = await verifyAttachmentUpload(
      claimsFor(ws.customerAId),
      ws.orgId,
      created.attachmentId,
      { inspectObject: inspect, deleteObject: noopDeleteObject },
    );
    expect(summary).toEqual({
      id: created.attachmentId,
      originalFilename: "note.txt",
      contentType: "text/plain",
      sizeBytes: 8,
    });
    expect(await quotaOf(postgres, ws.orgId)).toBe(8);
    expect(inspect).toHaveBeenCalledTimes(1);

    const duplicate = await verifyAttachmentUpload(
      claimsFor(ws.customerAId),
      ws.orgId,
      created.attachmentId,
      { inspectObject: inspect, deleteObject: noopDeleteObject },
    );
    expect(duplicate).toEqual(summary);
    expect(inspect).toHaveBeenCalledTimes(1);

    await withUserTransaction(claimsFor(ws.customerAId), (tx) =>
      bindAttachmentsInTransaction(tx, {
        organizationId: ws.orgId,
        messageId: ws.publicMessageId,
        attachmentIds: [created.attachmentId],
      }),
    );
    const afterBind = await verifyAttachmentUpload(
      claimsFor(ws.customerAId),
      ws.orgId,
      created.attachmentId,
      { inspectObject: inspect, deleteObject: noopDeleteObject },
    );
    expect(afterBind).toEqual(summary);
    expect(inspect).toHaveBeenCalledTimes(1);
  });

  it("rejects type-mismatch, too-large and missing after deleting the object", async () => {
    const ws = await seedWorkspace();

    const wrongType = await createIntent(ws, ws.customerAId, { sizeBytes: 10 });
    const deleteA = vi.fn(async () => undefined);
    await expect(
      verifyAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        wrongType.attachmentId,
        {
          inspectObject: vi.fn(async () => ({
            status: "type-mismatch" as const,
          })),
          deleteObject: deleteA,
        },
      ),
    ).rejects.toMatchObject({ reason: "signature" });
    expect(deleteA).toHaveBeenCalledWith(wrongType.attachmentId);
    expect((await attachmentRow(wrongType.attachmentId))?.status).toBe(
      "reclaimed",
    );
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);

    const tooLarge = await createIntent(ws, ws.customerAId, { sizeBytes: 10 });
    const deleteB = vi.fn(async () => undefined);
    await expect(
      verifyAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        tooLarge.attachmentId,
        {
          inspectObject: vi.fn(async () => ({
            status: "too-large" as const,
            sizeBytes: 20,
          })),
          deleteObject: deleteB,
        },
      ),
    ).rejects.toMatchObject({ reason: "size" });
    expect(deleteB).toHaveBeenCalled();
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);

    const missing = await createIntent(ws, ws.customerAId, { sizeBytes: 10 });
    const deleteC = vi.fn(async () => undefined);
    const missingError = await failureOf(
      verifyAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        missing.attachmentId,
        {
          inspectObject: vi.fn(async () => ({ status: "missing" as const })),
          deleteObject: deleteC,
        },
      ),
    );
    expect(missingError).toBeInstanceOf(NotFoundError);
    expect((missingError as NotFoundError).code).toBe(
      "uploaded_file_not_found",
    );
    expect(deleteC).toHaveBeenCalled();
    expect((await attachmentRow(missing.attachmentId))?.status).toBe(
      "reclaimed",
    );
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });

  it("holds quota on delete failure (expired) and releases it on a later successful reap", async () => {
    const ws = await seedWorkspace();
    const created = await createIntent(ws, ws.customerAId, { sizeBytes: 10 });
    const failingDelete = vi.fn(async () => {
      throw new Error("delete failed");
    });
    await expect(
      verifyAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        created.attachmentId,
        {
          inspectObject: vi.fn(async () => ({
            status: "type-mismatch" as const,
          })),
          deleteObject: failingDelete,
        },
      ),
    ).rejects.toMatchObject({ reason: "signature" });
    expect((await attachmentRow(created.attachmentId))?.status).toBe("expired");
    expect(await quotaOf(postgres, ws.orgId)).toBe(10);

    const successDelete = vi.fn(async () => undefined);
    const summary = await reapAttachments({ deleteObject: successDelete });
    expect(summary.failed).toBe(0);
    expect(successDelete).toHaveBeenCalledWith(created.attachmentId);
    expect((await attachmentRow(created.attachmentId))?.status).toBe(
      "reclaimed",
    );
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });

  it("expires/reclaims stale rows older than 24 hours and rejects not-found/expired", async () => {
    const ws = await seedWorkspace();
    const staleId = await seedStalePending(ws, ws.customerAId, {
      filename: "stale.txt",
      sizeBytes: 10,
    });
    const inspect = okInspect(10);
    await expect(
      verifyAttachmentUpload(claimsFor(ws.customerAId), ws.orgId, staleId, {
        inspectObject: inspect,
        deleteObject: noopDeleteObject,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(inspect).not.toHaveBeenCalled();
    expect((await attachmentRow(staleId))?.status).toBe("reclaimed");
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);

    await expect(
      verifyAttachmentUpload(claimsFor(ws.customerAId), ws.orgId, staleId, {
        inspectObject: inspect,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      verifyAttachmentUpload(claimsFor(ws.customerAId), ws.orgId, run.uuid(), {
        inspectObject: inspect,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("discards stale verified pending rows instead of returning uploaded", async () => {
    const ws = await seedWorkspace();
    const staleId = await seedStalePending(ws, ws.customerAId, {
      filename: "stale-verified.txt",
      sizeBytes: 10,
      verified: true,
    });
    expect(await quotaOf(postgres, ws.orgId)).toBe(10);

    const inspect = okInspect(10);
    const deleteObject = vi.fn(async () => undefined);
    await expect(
      verifyAttachmentUpload(claimsFor(ws.customerAId), ws.orgId, staleId, {
        inspectObject: inspect,
        deleteObject,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(inspect).not.toHaveBeenCalled();
    expect(deleteObject).toHaveBeenCalledWith(staleId);
    expect((await attachmentRow(staleId))?.status).toBe("reclaimed");
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);

    const staleDeleteFails = await seedStalePending(ws, ws.customerAId, {
      filename: "stale-verified-del.txt",
      sizeBytes: 20,
      verified: true,
    });
    const failingInspect = okInspect(20);
    await expect(
      verifyAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        staleDeleteFails,
        {
          inspectObject: failingInspect,
          deleteObject: vi.fn(async () => {
            throw new Error("delete failed");
          }),
        },
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(failingInspect).not.toHaveBeenCalled();
    expect((await attachmentRow(staleDeleteFails))?.status).toBe("expired");
    expect(await quotaOf(postgres, ws.orgId)).toBe(20);

    const reaped = await reapAttachments({
      deleteObject: noopDeleteObject,
    });
    expect(reaped.failed).toBe(0);
    expect((await attachmentRow(staleDeleteFails))?.status).toBe("reclaimed");
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });

  it("returns NotFound when another user or tenant tries to verify, and requires auth", async () => {
    const ws = await seedWorkspace();
    const created = await createIntent(ws, ws.customerAId);
    await expect(
      verifyAttachmentUpload(
        claimsFor(ws.customerBId),
        ws.orgId,
        created.attachmentId,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      verifyAttachmentUpload(
        claimsFor(ws.otherCustomerId),
        ws.orgId,
        created.attachmentId,
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      verifyAttachmentUpload(null, ws.orgId, created.attachmentId),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
    await expect(
      verifyAttachmentUpload(claimsFor(ws.customerAId), ws.orgId, "not-a-uuid"),
    ).rejects.toMatchObject({
      name: "ValidationError",
      code: "invalid_attachment_id",
    });
  });
});

describe("removeAttachmentUpload", () => {
  it("deletes the object and reclaims quota, then idempotently succeeds when already reclaimed", async () => {
    const ws = await seedWorkspace();
    const created = await createIntent(ws, ws.customerAId, { sizeBytes: 15 });
    const deleteObject = vi.fn(async () => undefined);
    await removeAttachmentUpload(
      claimsFor(ws.customerAId),
      ws.orgId,
      created.attachmentId,
      { deleteObject },
    );
    expect(deleteObject).toHaveBeenCalledTimes(1);
    expect((await attachmentRow(created.attachmentId))?.status).toBe(
      "reclaimed",
    );
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);

    await removeAttachmentUpload(
      claimsFor(ws.customerAId),
      ws.orgId,
      created.attachmentId,
      { deleteObject },
    );
    expect(deleteObject).toHaveBeenCalledTimes(1);
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });

  it("leaves the row expired and quota held when delete fails, then succeeds on retry", async () => {
    const ws = await seedWorkspace();
    const created = await createIntent(ws, ws.customerAId, { sizeBytes: 15 });
    await expect(
      removeAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        created.attachmentId,
        {
          deleteObject: vi.fn(async () => {
            throw new Error("delete failed");
          }),
        },
      ),
    ).rejects.toThrow();
    // The row is out of the bindable state but its object may still exist, so
    // the quota stays held until a later successful delete.
    expect((await attachmentRow(created.attachmentId))?.status).toBe("expired");
    expect(await quotaOf(postgres, ws.orgId)).toBe(15);

    await removeAttachmentUpload(
      claimsFor(ws.customerAId),
      ws.orgId,
      created.attachmentId,
      {
        deleteObject: noopDeleteObject,
      },
    );
    expect((await attachmentRow(created.attachmentId))?.status).toBe(
      "reclaimed",
    );
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });

  it("keeps the row expired and quota held after a delete failure until the reaper reclaims it", async () => {
    const ws = await seedWorkspace();
    const created = await createIntent(ws, ws.customerAId, { sizeBytes: 12 });
    const removalError = await failureOf(
      removeAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        created.attachmentId,
        {
          deleteObject: vi.fn(async () => {
            throw new Error("delete failed");
          }),
        },
      ),
    );
    expect(removalError).toBeInstanceOf(ConflictError);
    expect((removalError as ConflictError).code).toBe("removal_failed");
    expect((await attachmentRow(created.attachmentId))?.status).toBe("expired");
    expect(await quotaOf(postgres, ws.orgId)).toBe(12);

    const reaped = await reapAttachments({ deleteObject: noopDeleteObject });
    expect(reaped.failed).toBe(0);
    expect((await attachmentRow(created.attachmentId))?.status).toBe(
      "reclaimed",
    );
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });

  it("conflicts on an available row without deleting it, treats missing rows as NotFound and requires auth", async () => {
    const ws = await seedWorkspace();
    const created = await createIntent(ws, ws.customerAId);
    await postgres.query(
      "update public.message_attachments set verified_at = now() where id = $1",
      [created.attachmentId],
    );
    await withUserTransaction(claimsFor(ws.customerAId), (tx) =>
      bindAttachmentsInTransaction(tx, {
        organizationId: ws.orgId,
        messageId: ws.publicMessageId,
        attachmentIds: [created.attachmentId],
      }),
    );
    const deleteObject = vi.fn(async () => undefined);
    await expect(
      removeAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        created.attachmentId,
        { deleteObject },
      ),
    ).rejects.toMatchObject({
      name: "ConflictError",
      code: "already_sent",
    });
    expect(deleteObject).not.toHaveBeenCalled();
    expect((await attachmentRow(created.attachmentId))?.status).toBe(
      "available",
    );
    await expect(
      removeAttachmentUpload(claimsFor(ws.customerAId), ws.orgId, run.uuid()),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      removeAttachmentUpload(
        claimsFor(ws.customerBId),
        ws.orgId,
        created.attachmentId,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      removeAttachmentUpload(null, ws.orgId, created.attachmentId),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  it("bind wins the row lock: remove waits, then conflicts without deleting the bound object", async () => {
    const ws = await seedWorkspace();
    const attachmentId = await seedVerifiedPending(ws, ws.customerAId, {
      filename: "bind-first.txt",
      sizeBytes: 10,
    });

    // A separate real connection runs the real bind while holding its
    // transaction open, so remove must wait on the same attachment row lock.
    const binder = new pg.Client({
      connectionString: databaseUrl,
      application_name: `${run.id}-remove-bind-a`,
    });
    await binder.connect();
    const db = drizzle({ client: binder });
    const binderPid = (
      await binder.query<{ pid: number }>("select pg_backend_pid() as pid")
    ).rows[0].pid;

    let releaseBind!: () => void;
    const bindGate = new Promise<void>((resolve) => {
      releaseBind = resolve;
    });
    let markBound!: () => void;
    const bound = new Promise<void>((resolve) => {
      markBound = resolve;
    });
    const bindTransaction = db.transaction(async (tx) => {
      await tx.execute(sql`
        select set_config('role', 'tcktr_app', true),
               set_config('request.jwt.claims', ${JSON.stringify(claimsFor(ws.customerAId).claims)}, true),
               set_config('request.jwt.claim.sub', ${ws.customerAId}, true)
      `);
      await bindAttachmentsInTransaction(tx, {
        organizationId: ws.orgId,
        messageId: ws.publicMessageId,
        attachmentIds: [attachmentId],
      });
      markBound();
      await bindGate;
    });

    const deleteObject = vi.fn(async () => undefined);
    try {
      await bound;
      const removePromise = removeAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        attachmentId,
        { deleteObject },
      );
      await waitUntilBlockedBy(postgres, binderPid);
      releaseBind();
      await bindTransaction;
      await expect(removePromise).rejects.toMatchObject({
        name: "ConflictError",
        code: "already_sent",
      });
      expect(deleteObject).not.toHaveBeenCalled();
    } finally {
      releaseBind();
      await bindTransaction.catch(() => undefined);
      await binder.end();
    }

    const row = await attachmentRow(attachmentId);
    expect(row?.status).toBe("available");
    expect(row?.message_id).toBe(ws.publicMessageId);
    expect(await quotaOf(postgres, ws.orgId)).toBe(10);
  });

  it("remove wins first: a concurrent bind fails and quota is released only after the object is deleted", async () => {
    const ws = await seedWorkspace();
    const attachmentId = await seedVerifiedPending(ws, ws.customerAId, {
      filename: "remove-first.txt",
      sizeBytes: 15,
    });

    let releaseDelete!: () => void;
    const deleteGate = new Promise<void>((resolve) => {
      releaseDelete = resolve;
    });
    let markDeleteStarted!: () => void;
    const deleteStarted = new Promise<void>((resolve) => {
      markDeleteStarted = resolve;
    });
    const deleteObject = vi.fn(async () => {
      markDeleteStarted();
      await deleteGate;
    });

    const removePromise = removeAttachmentUpload(
      claimsFor(ws.customerAId),
      ws.orgId,
      attachmentId,
      { deleteObject },
    );
    await deleteStarted;

    // The row left the bindable state and committed before storage ran.
    const duringDelete = await attachmentRow(attachmentId);
    expect(duringDelete?.status).toBe("expired");
    expect(duringDelete?.message_id).toBeNull();
    expect(await quotaOf(postgres, ws.orgId)).toBe(15);

    await expect(
      withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: ws.publicMessageId,
          attachmentIds: [attachmentId],
        }),
      ),
    ).rejects.toMatchObject({
      name: "AttachmentRejectedError",
      code: "not_ready_to_bind",
      params: { reason: "signature" },
    });
    expect((await attachmentRow(attachmentId))?.message_id).toBeNull();

    releaseDelete();
    await removePromise;
    expect(deleteObject).toHaveBeenCalledTimes(1);
    expect((await attachmentRow(attachmentId))?.status).toBe("reclaimed");
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });

  it("remove first: a concurrent send is rejected recoverably and commits no message, ticket change or audit row", async () => {
    const ws = await seedWorkspace();
    const attachmentId = await seedVerifiedPending(ws, ws.customerAId, {
      filename: "remove-first-send.txt",
      sizeBytes: 15,
    });
    const idempotencyKey = run.uuid();
    const ticketVersion = (
      await postgres.query<{ version: number }>(
        "select version from public.tickets where id = $1",
        [ws.ticketId],
      )
    ).rows[0].version;

    let releaseDelete!: () => void;
    const deleteGate = new Promise<void>((resolve) => {
      releaseDelete = resolve;
    });
    let markDeleteStarted!: () => void;
    const deleteStarted = new Promise<void>((resolve) => {
      markDeleteStarted = resolve;
    });
    const deleteObject = vi.fn(async () => {
      markDeleteStarted();
      await deleteGate;
    });

    const removePromise = removeAttachmentUpload(
      claimsFor(ws.customerAId),
      ws.orgId,
      attachmentId,
      { deleteObject },
    );
    await deleteStarted;

    const countState = () =>
      postgres.query<{
        messages: number;
        audits: number;
        version: number;
        updated_at: Date;
      }>(
        `select (select count(*)::int from public.messages where ticket_id = $1) as messages,
                (select count(*)::int from public.audit_events where ticket_id = $1) as audits,
                (select version from public.tickets where id = $1) as version,
                (select updated_at from public.tickets where id = $1) as updated_at`,
        [ws.ticketId],
      );
    const before = await countState();

    try {
      await expect(
        createReply(claimsFor(ws.customerAId), ws.orgId, ws.ticketId, {
          body: "Send losing the bind race.",
          visibility: "public",
          idempotencyKey,
          version: ticketVersion,
          attachmentIds: [attachmentId],
        }),
      ).rejects.toMatchObject({
        name: "AttachmentRejectedError",
        code: "not_ready_to_bind",
      });
    } finally {
      releaseDelete();
      await removePromise;
    }

    const after = await countState();
    expect(after.rows[0]).toEqual(before.rows[0]);
    const replay = await postgres.query(
      "select 1 from public.messages where idempotency_key = $1",
      [idempotencyKey],
    );
    expect(replay.rowCount).toBe(0);

    const row = await attachmentRow(attachmentId);
    expect(row?.message_id).toBeNull();
    expect(row?.status).toBe("reclaimed");
    expect(deleteObject).toHaveBeenCalledTimes(1);
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });
});

describe("reapAttachments", () => {
  it("retries failed deletes and treats concurrent reapers as idempotent success", async () => {
    const ws = await seedWorkspace();
    const oldId = await seedStalePending(ws, ws.customerAId, {
      filename: "old.txt",
      sizeBytes: 30,
    });

    const failingDelete = vi.fn(async () => {
      throw new Error("delete failed");
    });
    const partial = await reapAttachments({ deleteObject: failingDelete });
    expect(partial.failed).toBeGreaterThanOrEqual(1);
    expect(failingDelete).toHaveBeenCalledWith(oldId);
    expect((await attachmentRow(oldId))?.status).toBe("expired");
    expect(await quotaOf(postgres, ws.orgId)).toBe(30);

    const [first, second] = await Promise.all([
      reapAttachments({ deleteObject: noopDeleteObject }),
      reapAttachments({ deleteObject: noopDeleteObject }),
    ]);
    expect(first.failed).toBe(0);
    expect(second.failed).toBe(0);
    expect((await attachmentRow(oldId))?.status).toBe("reclaimed");
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });

  it("never shares a delete path between concurrent app reaps", async () => {
    const ws = await seedWorkspace();
    const oldId = await seedStalePending(ws, ws.customerAId, {
      filename: "old.txt",
      sizeBytes: 30,
    });

    let releaseDelete!: () => void;
    const deleteGate = new Promise<void>((resolve) => {
      releaseDelete = resolve;
    });
    let markDeleteStarted!: () => void;
    const deleteStarted = new Promise<void>((resolve) => {
      markDeleteStarted = resolve;
    });
    const firstPaths: string[] = [];
    const firstPromise = reapAttachments(
      {
        deleteObject: async (path) => {
          firstPaths.push(path);
          markDeleteStarted();
          await deleteGate;
        },
      },
      { limit: 5, maxBatches: 1 },
    );
    await deleteStarted;

    const secondPaths: string[] = [];
    const second = await reapAttachments(
      {
        deleteObject: async (path) => {
          secondPaths.push(path);
        },
      },
      { limit: 5, maxBatches: 1 },
    );
    expect(secondPaths).not.toContain(oldId);
    expect(second.attempted).toBe(0);

    const claimed = await postgres.query<{
      status: string;
      reap_attempts: number;
      lease_active: boolean;
    }>(
      `select status, reap_attempts, reap_claimed_at > now() as lease_active
         from public.message_attachments
        where id = $1`,
      [oldId],
    );
    expect(claimed.rows[0]).toEqual({
      status: "expired",
      reap_attempts: 1,
      lease_active: true,
    });

    releaseDelete();
    const first = await firstPromise;
    expect(firstPaths).toEqual([oldId]);
    expect(first).toEqual({ attempted: 1, reclaimed: 1, failed: 0 });
    expect(second.failed).toBe(0);
    expect((await attachmentRow(oldId))?.status).toBe("reclaimed");
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });

  it("bounds inline reaping to five rows and drains remaining batches", async () => {
    const ws = await seedWorkspace();
    const ids: string[] = [];
    for (let index = 0; index < 7; index += 1) {
      ids.push(
        await seedStalePending(ws, ws.customerAId, {
          filename: `batch-${index}.txt`,
          sizeBytes: 10,
          ageHours: 26 + index,
        }),
      );
    }

    const inline = await reapAttachments({
      deleteObject: noopDeleteObject,
    });
    expect(inline).toEqual({ attempted: 5, reclaimed: 5, failed: 0 });
    const afterInline = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = any($1::uuid[])",
      [ids],
    );
    expect(
      afterInline.rows.filter((row) => row.status === "reclaimed"),
    ).toHaveLength(5);
    expect(
      afterInline.rows.filter((row) => row.status === "pending"),
    ).toHaveLength(2);

    const drained = await reapAttachments(
      { deleteObject: noopDeleteObject },
      { limit: 5, maxBatches: 2 },
    );
    expect(drained).toEqual({ attempted: 2, reclaimed: 2, failed: 0 });
    const afterDrain = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = any($1::uuid[])",
      [ids],
    );
    expect(afterDrain.rows.map((row) => row.status)).toEqual(
      Array.from({ length: 7 }, () => "reclaimed"),
    );
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });
});

describe("bindAttachmentsInTransaction", () => {
  it("rejects malformed, duplicate and over-limit input", async () => {
    const ws = await seedWorkspace();
    await expect(
      withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: ws.publicMessageId,
          attachmentIds: ["not-a-uuid"],
        }),
      ),
    ).rejects.toMatchObject({
      name: "ValidationError",
      code: "invalid_attachment_id",
    });

    const id = run.uuid();
    await expect(
      withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: ws.publicMessageId,
          attachmentIds: [id, id],
        }),
      ),
    ).rejects.toMatchObject({
      name: "ValidationError",
      code: "duplicate_id",
    });

    await expect(
      withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: ws.publicMessageId,
          attachmentIds: Array.from({ length: 6 }, () => run.uuid()),
        }),
      ),
    ).rejects.toMatchObject({
      reason: "too-many",
      code: "attachment_rejected",
      params: { reason: "too-many" },
    });
  });

  it("binds a verified attachment and rejects unverified, missing and another user's attachment", async () => {
    const ws = await seedWorkspace();
    const verified = await seedVerifiedPending(ws, ws.customerAId);
    await withUserTransaction(claimsFor(ws.customerAId), (tx) =>
      bindAttachmentsInTransaction(tx, {
        organizationId: ws.orgId,
        messageId: ws.publicMessageId,
        attachmentIds: [verified],
      }),
    );
    const row = await attachmentRow(verified);
    expect(row?.status).toBe("available");
    expect(row?.message_id).toBe(ws.publicMessageId);

    const unverified = run.uuid();
    await insertPendingAttachment(postgres, {
      id: unverified,
      organizationId: ws.orgId,
      uploadedBy: ws.customerAId,
      filename: "unverified.txt",
      contentType: "text/plain",
      sizeBytes: 10,
      onInserted: (insertedId) => {
        run.track("message_attachments", insertedId);
        run.trackAttachmentPath(insertedId);
      },
    });
    await expect(
      withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: ws.publicMessageId,
          attachmentIds: [unverified],
        }),
      ),
    ).rejects.toMatchObject({
      name: "AttachmentRejectedError",
      code: "not_ready_to_bind",
      params: { reason: "signature" },
    });
    expect((await attachmentRow(unverified))?.status).toBe("pending");

    const mine = await seedVerifiedPending(ws, ws.customerAId);
    await expect(
      withUserTransaction(claimsFor(ws.customerBId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: ws.publicMessageId,
          attachmentIds: [mine],
        }),
      ),
    ).rejects.toMatchObject({
      name: "AttachmentRejectedError",
      code: "not_ready_to_bind",
    });
    expect((await attachmentRow(mine))?.status).toBe("pending");

    await expect(
      withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: ws.publicMessageId,
          attachmentIds: [run.uuid()],
        }),
      ),
    ).rejects.toMatchObject({
      name: "AttachmentRejectedError",
      code: "not_ready_to_bind",
    });
  });

  it("enforces count and total-size limits with distinct reasons", async () => {
    const ws = await seedWorkspace();
    const countMessage = await postgres.query<{ id: string }>(
      `insert into public.messages (organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, 'public', 'Count') returning id`,
      [ws.orgId, ws.ticketId, ws.customerAId],
    );
    run.track("messages", countMessage.rows[0].id);
    for (let index = 0; index < 5; index += 1) {
      const id = await seedVerifiedPending(ws, ws.customerAId, {
        sizeBytes: 10,
      });
      await withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: countMessage.rows[0].id,
          attachmentIds: [id],
        }),
      );
    }
    const sixth = await seedVerifiedPending(ws, ws.customerAId, {
      sizeBytes: 10,
    });
    await expect(
      withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: countMessage.rows[0].id,
          attachmentIds: [sixth],
        }),
      ),
    ).rejects.toMatchObject({ reason: "too-many" });

    const sizeMessage = await postgres.query<{ id: string }>(
      `insert into public.messages (organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, 'public', 'Size') returning id`,
      [ws.orgId, ws.ticketId, ws.customerAId],
    );
    run.track("messages", sizeMessage.rows[0].id);
    for (const size of [MAX_FILE, MAX_FILE, MAX_FILE / 2]) {
      const id = await seedVerifiedPending(ws, ws.customerAId, {
        sizeBytes: size,
      });
      await withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: sizeMessage.rows[0].id,
          attachmentIds: [id],
        }),
      );
    }
    const over = await seedVerifiedPending(ws, ws.customerAId, {
      sizeBytes: 1,
    });
    await expect(
      withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: sizeMessage.rows[0].id,
          attachmentIds: [over],
        }),
      ),
    ).rejects.toMatchObject({ reason: "total-size" });
  });
});

describe("getAttachmentDownload", () => {
  it("authorises public and internal attachments by visibility and returns no storage path", async () => {
    const ws = await seedWorkspace();
    const publicId = await seedAvailable(
      ws,
      ws.customerAId,
      ws.publicMessageId,
      {
        sizeBytes: 12,
        filename: "public-file.txt",
      },
    );
    const internalId = await seedAvailable(
      ws,
      ws.agentId,
      ws.internalMessageId,
      {
        sizeBytes: 15,
        filename: "internal.pdf",
        contentType: "application/pdf",
      },
    );
    const pendingId = (await createIntent(ws, ws.customerAId, { sizeBytes: 5 }))
      .attachmentId;

    storageMocks.mintDownloadUrl.mockImplementation(
      async (path: string, filename: string) =>
        `https://local.test/storage/sign/${path}?download=${filename}`,
    );

    const ownerDownload = await getAttachmentDownload(
      claimsFor(ws.customerAId),
      publicId,
    );
    expect(ownerDownload).toEqual({
      signedUrl: `https://local.test/storage/sign/${publicId}?download=public-file.txt`,
      filename: "public-file.txt",
      contentType: "text/plain",
    });
    expect(ownerDownload).not.toHaveProperty("storagePath");
    expect(storageMocks.mintDownloadUrl).toHaveBeenCalledWith(
      publicId,
      "public-file.txt",
    );

    expect(
      await getAttachmentDownload(claimsFor(ws.agentId), publicId),
    ).not.toBeNull();
    expect(
      await getAttachmentDownload(claimsFor(ws.agentId), internalId),
    ).not.toBeNull();
    expect(
      await getAttachmentDownload(claimsFor(ws.ownerId), internalId),
    ).not.toBeNull();
    expect(
      await getAttachmentDownload(claimsFor(ws.customerAId), internalId),
    ).toBeNull();
    expect(
      await getAttachmentDownload(claimsFor(ws.customerBId), publicId),
    ).toBeNull();
    expect(
      await getAttachmentDownload(claimsFor(ws.otherCustomerId), publicId),
    ).toBeNull();
    expect(
      await getAttachmentDownload(claimsFor(ws.customerAId), pendingId),
    ).toBeNull();
    expect(
      await getAttachmentDownload(claimsFor(ws.customerAId), run.uuid()),
    ).toBeNull();
    expect(
      await getAttachmentDownload(claimsFor(ws.customerAId), "not-a-uuid"),
    ).toBeNull();
    expect(await getAttachmentDownload(null, publicId)).toBeNull();

    await postgres.query(
      "update public.memberships set status = 'suspended' where organization_id = $1 and user_id = $2",
      [ws.orgId, ws.customerAId],
    );
    expect(
      await getAttachmentDownload(claimsFor(ws.customerAId), publicId),
    ).toBeNull();
  });

  it("sees clean mintDownloadUrl mock state after a configured implementation is reset", async () => {
    storageMocks.mintDownloadUrl.mockImplementation(
      async (path: string, filename: string) =>
        `https://leaked.test/${path}?download=${filename}`,
    );
    resetAttachmentStorageMocks();

    const ws = await seedWorkspace();
    const attachmentId = await seedAvailable(
      ws,
      ws.customerAId,
      ws.publicMessageId,
      {
        filename: "clean.txt",
        sizeBytes: 7,
      },
    );

    const download = await getAttachmentDownload(
      claimsFor(ws.customerAId),
      attachmentId,
    );

    expect(storageMocks.mintDownloadUrl).toHaveBeenCalledTimes(1);
    expect(storageMocks.mintDownloadUrl).toHaveBeenCalledWith(
      attachmentId,
      "clean.txt",
    );
    expect(download).toEqual({
      signedUrl: undefined,
      filename: "clean.txt",
      contentType: "text/plain",
    });
  });
});

describe("message binding and attachment reads", () => {
  it("createTicket binds verified attachments, returns them and replays the original attachments", async () => {
    const ws = await seedWorkspace();
    const firstId = await seedVerifiedPending(ws, ws.customerAId, {
      filename: "first.txt",
      sizeBytes: 10,
    });
    const idempotencyKey = run.uuid();
    const created = await createTicket(claimsFor(ws.customerAId), ws.orgId, {
      subject: "With attachment",
      description: "Body",
      idempotencyKey,
      attachmentIds: [firstId],
    });
    run.track("tickets", created.id);
    expect(created.attachments).toEqual([
      {
        id: firstId,
        originalFilename: "first.txt",
        contentType: "text/plain",
        sizeBytes: 10,
      },
    ]);

    const thread = (
      await listPublicMessages(claimsFor(ws.customerAId), ws.orgId, created.id)
    ).messages;
    expect(thread[0]?.id).toBeTruthy();
    const bound = await attachmentRow(firstId);
    expect(bound?.status).toBe("available");
    expect(bound?.message_id).toBe(thread[0]?.id);
    expect(thread[0]?.attachments).toEqual(created.attachments);

    const secondId = await seedVerifiedPending(ws, ws.customerAId, {
      filename: "second.txt",
      sizeBytes: 5,
    });
    const replay = await createTicket(claimsFor(ws.customerAId), ws.orgId, {
      subject: "Changed subject",
      description: "Changed body",
      idempotencyKey,
      attachmentIds: [secondId],
    });
    expect(replay).toEqual(created);
    expect((await attachmentRow(secondId))?.status).toBe("pending");
    expect((await attachmentRow(secondId))?.message_id).toBeNull();
    const counts = await postgres.query<{ tickets: string; messages: string }>(
      `select
         (select count(*)::text from public.tickets where organization_id = $1) as tickets,
         (select count(*)::text from public.messages where organization_id = $1) as messages`,
      [ws.orgId],
    );
    expect(counts.rows[0]).toEqual({ tickets: "2", messages: "3" });
  });

  it("createTicket rolls back ticket, message and audit when an attachment cannot bind", async () => {
    const ws = await seedWorkspace();
    const unverifiedId = run.uuid();
    await insertPendingAttachment(postgres, {
      id: unverifiedId,
      organizationId: ws.orgId,
      uploadedBy: ws.customerAId,
      filename: "unverified.txt",
      contentType: "text/plain",
      sizeBytes: 10,
      onInserted: (insertedId) => {
        run.track("message_attachments", insertedId);
        run.trackAttachmentPath(insertedId);
      },
    });
    const before = await postgres.query<{
      tickets: string;
      messages: string;
      audits: string;
    }>(
      `select
         (select count(*)::text from public.tickets where organization_id = $1) as tickets,
         (select count(*)::text from public.messages where organization_id = $1) as messages,
         (select count(*)::text from public.audit_events where organization_id = $1) as audits`,
      [ws.orgId],
    );
    await expect(
      createTicket(claimsFor(ws.customerAId), ws.orgId, {
        subject: "Rejected",
        description: "Body",
        idempotencyKey: run.uuid(),
        attachmentIds: [unverifiedId],
      }),
    ).rejects.toBeInstanceOf(AttachmentRejectedError);
    const after = await postgres.query<{
      tickets: string;
      messages: string;
      audits: string;
    }>(
      `select
         (select count(*)::text from public.tickets where organization_id = $1) as tickets,
         (select count(*)::text from public.messages where organization_id = $1) as messages,
         (select count(*)::text from public.audit_events where organization_id = $1) as audits`,
      [ws.orgId],
    );
    expect(after.rows[0]).toEqual(before.rows[0]);
    expect((await attachmentRow(unverifiedId))?.status).toBe("pending");
    expect((await attachmentRow(unverifiedId))?.message_id).toBeNull();
    expect(await quotaOf(postgres, ws.orgId)).toBe(10);
  });

  it("rejects a request carrying a stale attachment id, commits nothing, then succeeds after rebinding a fresh one", async () => {
    const ws = await seedWorkspace();
    const stale = await seedStalePending(ws, ws.customerAId, {
      filename: "stale-request.txt",
      sizeBytes: 10,
      verified: true,
    });
    const idempotencyKey = run.uuid();
    const countRows = () =>
      postgres.query<{ tickets: string; messages: string }>(
        `select
           (select count(*)::text from public.tickets where organization_id = $1) as tickets,
           (select count(*)::text from public.messages where organization_id = $1) as messages`,
        [ws.orgId],
      );
    const before = await countRows();

    await expect(
      createTicket(claimsFor(ws.customerAId), ws.orgId, {
        subject: "Stale attachment",
        description: "Body",
        idempotencyKey,
        attachmentIds: [stale],
      }),
    ).rejects.toBeInstanceOf(AttachmentRejectedError);

    expect((await countRows()).rows[0]).toEqual(before.rows[0]);
    expect((await attachmentRow(stale))?.status).toBe("pending");
    expect((await attachmentRow(stale))?.message_id).toBeNull();

    const fresh = await seedVerifiedPending(ws, ws.customerAId, {
      filename: "fresh-request.txt",
      sizeBytes: 10,
    });
    const created = await createTicket(claimsFor(ws.customerAId), ws.orgId, {
      subject: "Stale attachment",
      description: "Body",
      idempotencyKey,
      attachmentIds: [fresh],
    });
    run.track("tickets", created.id);
    expect(created.attachments.map((a) => a.id)).toEqual([fresh]);
  });

  it("rejects a reply carrying a stale attachment id, commits no message, then succeeds after rebinding a fresh one", async () => {
    const ws = await seedWorkspace();
    const stale = await seedStalePending(ws, ws.customerAId, {
      filename: "stale-reply.txt",
      sizeBytes: 10,
      verified: true,
    });
    const idempotencyKey = run.uuid();
    const countRows = () =>
      postgres.query<{ messages: string; audits: string }>(
        `select
           (select count(*)::text from public.messages where organization_id = $1) as messages,
           (select count(*)::text from public.audit_events where organization_id = $1) as audits`,
        [ws.orgId],
      );
    const before = await countRows();

    await expect(
      createReply(claimsFor(ws.customerAId), ws.orgId, ws.ticketId, {
        body: "Stale reply",
        visibility: "public",
        idempotencyKey,
        version: 1,
        attachmentIds: [stale],
      }),
    ).rejects.toBeInstanceOf(AttachmentRejectedError);

    expect((await countRows()).rows[0]).toEqual(before.rows[0]);
    expect((await attachmentRow(stale))?.status).toBe("pending");
    expect((await attachmentRow(stale))?.message_id).toBeNull();

    const fresh = await seedVerifiedPending(ws, ws.customerAId, {
      filename: "fresh-reply.txt",
      sizeBytes: 10,
    });
    const posted = await createReply(
      claimsFor(ws.customerAId),
      ws.orgId,
      ws.ticketId,
      {
        body: "Stale reply",
        visibility: "public",
        idempotencyKey,
        version: 1,
        attachmentIds: [fresh],
      },
    );
    run.track("messages", posted.message.id);
    expect(posted.message.attachments.map((a) => a.id)).toEqual([fresh]);
  });

  it("createReply binds attachments, rolls back on rejection and replays original attachments", async () => {
    const ws = await seedWorkspace();
    const attachmentId = await seedVerifiedPending(ws, ws.customerAId, {
      filename: "reply.txt",
      sizeBytes: 12,
    });
    const idempotencyKey = run.uuid();
    const first = await createReply(
      claimsFor(ws.customerAId),
      ws.orgId,
      ws.ticketId,
      {
        body: "Reply with file",
        visibility: "public",
        idempotencyKey,
        version: 1,
        attachmentIds: [attachmentId],
      },
    );
    run.track("messages", first.message.id);
    expect(first.message.attachments).toEqual([
      {
        id: attachmentId,
        originalFilename: "reply.txt",
        contentType: "text/plain",
        sizeBytes: 12,
      },
    ]);
    expect((await attachmentRow(attachmentId))?.message_id).toBe(
      first.message.id,
    );

    const secondId = await seedVerifiedPending(ws, ws.customerAId, {
      filename: "replay.txt",
      sizeBytes: 6,
    });
    const replay = await createReply(
      claimsFor(ws.customerAId),
      ws.orgId,
      ws.ticketId,
      {
        body: "Changed reply",
        visibility: "public",
        idempotencyKey,
        version: 1,
        attachmentIds: [secondId],
      },
    );
    expect(replay.message).toEqual(first.message);
    expect((await attachmentRow(secondId))?.status).toBe("pending");
    expect((await attachmentRow(secondId))?.message_id).toBeNull();

    const unverifiedId = run.uuid();
    await insertPendingAttachment(postgres, {
      id: unverifiedId,
      organizationId: ws.orgId,
      uploadedBy: ws.customerAId,
      filename: "bad.txt",
      contentType: "text/plain",
      sizeBytes: 10,
      onInserted: (insertedId) => {
        run.track("message_attachments", insertedId);
        run.trackAttachmentPath(insertedId);
      },
    });
    const before = await postgres.query<{ messages: string; audits: string }>(
      `select
         (select count(*)::text from public.messages where organization_id = $1) as messages,
         (select count(*)::text from public.audit_events where organization_id = $1) as audits`,
      [ws.orgId],
    );
    await expect(
      createReply(claimsFor(ws.customerAId), ws.orgId, ws.ticketId, {
        body: "Should roll back",
        visibility: "public",
        idempotencyKey: run.uuid(),
        version: 1,
        attachmentIds: [unverifiedId],
      }),
    ).rejects.toBeInstanceOf(AttachmentRejectedError);
    const after = await postgres.query<{ messages: string; audits: string }>(
      `select
         (select count(*)::text from public.messages where organization_id = $1) as messages,
         (select count(*)::text from public.audit_events where organization_id = $1) as audits`,
      [ws.orgId],
    );
    expect(after.rows[0]).toEqual(before.rows[0]);
    expect((await attachmentRow(unverifiedId))?.status).toBe("pending");
  });

  it("message queries expose only available attachments with visibility boundaries", async () => {
    const ws = await seedWorkspace();
    const publicAttachment = await seedAvailable(
      ws,
      ws.customerAId,
      ws.publicMessageId,
      { filename: "public.txt", sizeBytes: 12 },
    );
    const internalAttachment = await seedAvailable(
      ws,
      ws.agentId,
      ws.internalMessageId,
      {
        filename: "internal.pdf",
        contentType: "application/pdf",
        sizeBytes: 15,
      },
    );

    const customerPublic = (
      await listPublicMessages(claimsFor(ws.customerAId), ws.orgId, ws.ticketId)
    ).messages;
    const publicMessage = customerPublic.find(
      (message) => message.id === ws.publicMessageId,
    );
    expect(publicMessage?.attachments).toEqual([
      {
        id: publicAttachment,
        originalFilename: "public.txt",
        contentType: "text/plain",
        sizeBytes: 12,
      },
    ]);
    expect(publicMessage?.attachments.map((a) => a.id)).not.toContain(
      internalAttachment,
    );

    const staffThread = (
      await listThreadMessages(claimsFor(ws.agentId), ws.orgId, ws.ticketId)
    ).messages;
    expect(
      staffThread.find((m) => m.id === ws.publicMessageId)?.attachments[0]?.id,
    ).toBe(publicAttachment);
    expect(
      staffThread.find((m) => m.id === ws.internalMessageId)?.attachments[0],
    ).toEqual({
      id: internalAttachment,
      originalFilename: "internal.pdf",
      contentType: "application/pdf",
      sizeBytes: 15,
    });

    const customerThread = (
      await listThreadMessages(claimsFor(ws.customerAId), ws.orgId, ws.ticketId)
    ).messages;
    expect(customerThread.map((m) => m.id)).not.toContain(ws.internalMessageId);
    expect(
      customerThread.flatMap((m) => m.attachments.map((a) => a.id)),
    ).toEqual([publicAttachment]);
  });
});

describe("storage boundary", () => {
  it("keeps lib/storage and actions free of domain queries and client-side secret-key upload minting", () => {
    const source = readFileSync("lib/storage/index.ts", "utf8");
    expect(source).not.toMatch(/from\s+public\./i);
    expect(source).not.toMatch(
      /\.from\(\s*["'](?:profiles|organizations|tickets|messages|message_attachments)/,
    );
    const actionsSource = readFileSync(
      "features/attachments/actions.ts",
      "utf8",
    );
    expect(actionsSource).not.toContain("SUPABASE_SECRET_KEY");
    expect(actionsSource).not.toContain("createClient(");
  });
});
