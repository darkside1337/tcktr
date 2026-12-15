import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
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
import { getPool } from "../../../lib/db/client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../../lib/db/with-user-transaction";
import {
  AttachmentRejectedError,
  ForbiddenError,
  NotFoundError,
  QuotaExceededError,
  UnauthenticatedError,
  ValidationError,
} from "../../../lib/observability/errors";
import { deleteRunOwnedRows } from "../../../tests/support/cleanup";
import {
  bindAttachmentsInTransaction,
  createAttachmentUpload,
  reapAttachments,
  removeAttachmentUpload,
  verifyAttachmentUpload,
  type AttachmentStorageDeps,
} from "../mutations";
import { getAttachmentDownload } from "../queries";
import { createTicket } from "../../tickets/mutations";
import { createReply } from "../../conversations/mutations";
import {
  listPublicMessages,
  listThreadMessages,
} from "../../conversations/queries";

const storageMocks = vi.hoisted(() => ({
  mintDownloadUrl: vi.fn(),
}));

vi.mock("../../../lib/storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../lib/storage")>();
  return {
    ...actual,
    mintDownloadUrl: storageMocks.mintDownloadUrl,
  };
});

const databaseUrl = process.env.DATABASE_URL;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;
if (!databaseUrl || !directDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL",
  );
}

const RUN_ID = randomUUID().replace(/-/g, "").slice(0, 10);
const MAX_FILE = 10_485_760;
const QUOTA = 524_288_000;

let postgres: pg.Client;
const organizationIds: string[] = [];
const profileIds: string[] = [];
let slugCounter = 0;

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

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

async function seedWorkspace(): Promise<Workspace> {
  slugCounter += 1;
  const slug = `s08-ops-${RUN_ID}-${slugCounter}`;
  const ws: Workspace = {
    orgId: randomUUID(),
    ownerId: randomUUID(),
    agentId: randomUUID(),
    customerAId: randomUUID(),
    customerBId: randomUUID(),
    otherOrgId: randomUUID(),
    otherOwnerId: randomUUID(),
    otherCustomerId: randomUUID(),
    ticketId: randomUUID(),
    publicMessageId: randomUUID(),
    internalMessageId: randomUUID(),
  };
  organizationIds.push(ws.orgId, ws.otherOrgId);
  profileIds.push(
    ws.ownerId,
    ws.agentId,
    ws.customerAId,
    ws.customerBId,
    ws.otherOwnerId,
    ws.otherCustomerId,
  );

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
    [ws.orgId, ws.otherOrgId, slug, `${slug}-other`],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3), ($2, $4)`,
    [slug, `${slug}-other`, ws.orgId, ws.otherOrgId],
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

async function cleanup() {
  if (organizationIds.length === 0 && profileIds.length === 0) return;
  await deleteRunOwnedRows(postgres, {
    organizationIds: [...organizationIds],
    userIds: [...profileIds],
  });
  organizationIds.length = 0;
  profileIds.length = 0;
}

async function quotaOf(orgId: string): Promise<number> {
  const result = await postgres.query<{ storage_used_bytes: string }>(
    "select storage_used_bytes from public.organizations where id = $1",
    [orgId],
  );
  return Number(result.rows[0].storage_used_bytes);
}

async function seedVerifiedPending(
  ws: Workspace,
  uploadedBy: string,
  options: { sizeBytes?: number; filename?: string; contentType?: string } = {},
): Promise<string> {
  const id = randomUUID();
  await postgres.query(
    `insert into public.message_attachments
       (id, organization_id, uploaded_by, storage_path, original_filename,
        content_type, size_bytes, status)
     values ($1, $2, $3, $4, $5, $6, $7, 'pending')`,
    [
      id,
      ws.orgId,
      uploadedBy,
      id,
      options.filename ?? "verified.txt",
      options.contentType ?? "text/plain",
      options.sizeBytes ?? 10,
    ],
  );
  await postgres.query(
    "update public.message_attachments set verified_at = now() where id = $1",
    [id],
  );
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

function mintDeps(mintUpload: AttachmentStorageDeps["mintUpload"]) {
  return {
    mintUpload: mockMint(mintUpload),
  };
}

function mockMint(mintUpload?: AttachmentStorageDeps["mintUpload"]) {
  return vi.fn(
    mintUpload ??
      (async (path: string) => ({
        bucket: "attachments",
        path,
        token: "token",
        signedUrl: `http://127.0.0.1/storage/${path}`,
      })),
  );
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
  const mintUpload = mockMint(deps?.mintUpload);
  const result = await createAttachmentUpload(
    claimsFor(userId),
    ws.orgId,
    {
      originalFilename: "note.txt",
      contentType: "text/plain",
      sizeBytes: 10,
      existingAttachmentIds: [],
      ...overrides,
    },
    {
      mintUpload,
      deleteObject: deps?.deleteObject ?? vi.fn(async () => undefined),
    },
  );
  return { ...result, mintUpload };
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterEach(async () => {
  vi.clearAllMocks();
  await cleanup();
});

afterAll(async () => {
  await cleanup();
  await postgres?.end();
  await getPool().end();
});

describe("createAttachmentUpload", () => {
  it("rejects disallowed type and oversized files before reserving or minting", async () => {
    const ws = await seedWorkspace();
    const typeMint = mockMint();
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
        { mintUpload: typeMint, deleteObject: vi.fn(async () => undefined) },
      ),
    ).rejects.toMatchObject({
      name: "AttachmentRejectedError",
      reason: "type",
    });
    expect(typeMint).not.toHaveBeenCalled();

    const sizeMint = mockMint();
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
        { mintUpload: sizeMint, deleteObject: vi.fn(async () => undefined) },
      ),
    ).rejects.toMatchObject({ reason: "size" });
    expect(sizeMint).not.toHaveBeenCalled();

    const zeroMint = mockMint();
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
        { mintUpload: zeroMint, deleteObject: vi.fn(async () => undefined) },
      ),
    ).rejects.toMatchObject({ reason: "size" });
    expect(zeroMint).not.toHaveBeenCalled();

    expect(await quotaOf(ws.orgId)).toBe(0);
  });

  it("checks count and combined size against caller-supplied existing ids before insert/mint", async () => {
    const ws = await seedWorkspace();
    const existing: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const created = await createIntent(ws, ws.customerAId);
      existing.push(created.attachmentId);
    }
    const sixthMint = mockMint();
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
        { mintUpload: sixthMint, deleteObject: vi.fn(async () => undefined) },
      ),
    ).rejects.toMatchObject({ reason: "too-many" });
    expect(sixthMint).not.toHaveBeenCalled();

    const ws2 = await seedWorkspace();
    const a = await createIntent(ws2, ws2.customerAId, { sizeBytes: MAX_FILE });
    const b = await createIntent(ws2, ws2.customerAId, { sizeBytes: MAX_FILE });
    const totalMint = mockMint();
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
        { mintUpload: totalMint, deleteObject: vi.fn(async () => undefined) },
      ),
    ).rejects.toMatchObject({ reason: "total-size" });
    expect(totalMint).not.toHaveBeenCalled();

    const exact = await createIntent(ws2, ws2.customerAId, {
      sizeBytes: 5 * 1024 * 1024,
      existingAttachmentIds: [a.attachmentId, b.attachmentId],
    });
    expect(exact.upload.bucket).toBe("attachments");
  });

  it("maps more than five existing attachment ids to too-many before minting", async () => {
    const ws = await seedWorkspace();
    const six = Array.from({ length: 6 }, () => randomUUID());
    const mint = mockMint();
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
        { mintUpload: mint, deleteObject: vi.fn(async () => undefined) },
      ),
    ).rejects.toMatchObject({
      name: "AttachmentRejectedError",
      reason: "too-many",
    });
    expect(mint).not.toHaveBeenCalled();

    const malformedMint = mockMint();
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
        {
          mintUpload: malformedMint,
          deleteObject: vi.fn(async () => undefined),
        },
      ),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(malformedMint).not.toHaveBeenCalled();
    expect(await quotaOf(ws.orgId)).toBe(0);
  });

  it("rejects invalid, other-user and non-pending existing attachment ids as ValidationError", async () => {
    const ws = await seedWorkspace();
    const mine = await createIntent(ws, ws.customerAId);
    const mint = mockMint();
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
        { mintUpload: mint, deleteObject: vi.fn(async () => undefined) },
      ),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(mint).not.toHaveBeenCalled();

    const nonPending = await seedVerifiedPending(ws, ws.customerAId);
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [nonPending],
    );
    await expect(
      createAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        {
          originalFilename: "dup.txt",
          contentType: "text/plain",
          sizeBytes: 10,
          existingAttachmentIds: [nonPending],
        },
        { mintUpload: mint, deleteObject: vi.fn(async () => undefined) },
      ),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(mint).not.toHaveBeenCalled();
  });

  it("maps quota exhaustion to QuotaExceededError without minting", async () => {
    const ws = await seedWorkspace();
    await postgres.query(
      "update public.organizations set storage_used_bytes = $2 where id = $1",
      [ws.orgId, QUOTA - 5],
    );
    const mint = mockMint();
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
        { mintUpload: mint, deleteObject: vi.fn(async () => undefined) },
      ),
    ).rejects.toBeInstanceOf(QuotaExceededError);
    expect(mint).not.toHaveBeenCalled();
    expect(await quotaOf(ws.orgId)).toBe(QUOTA - 5);
  });

  it("reaps expired rows lazily at intent: delete failure holds quota and does not fail the intent, then success releases", async () => {
    const ws = await seedWorkspace();
    const oldId = randomUUID();
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status, created_at)
       values ($1, $2, $3, $4, 'old.txt', 'text/plain', 30, 'pending',
               now() - interval '25 hours')`,
      [oldId, ws.orgId, ws.customerAId, oldId],
    );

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
    expect(await quotaOf(ws.orgId)).toBe(40);

    const succeedingDelete = vi.fn(async () => undefined);
    const second = await createIntent(
      ws,
      ws.customerAId,
      { sizeBytes: 20 },
      { deleteObject: succeedingDelete },
    );
    expect(succeedingDelete).toHaveBeenCalledWith(oldId);
    expect((await attachmentRow(oldId))?.status).toBe("reclaimed");
    expect(await quotaOf(ws.orgId)).toBe(30);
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
    expect(await quotaOf(ws.orgId)).toBe(60);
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
        { mintUpload: mockMint(), deleteObject: vi.fn(async () => undefined) },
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
        { mintUpload: mockMint(), deleteObject: vi.fn(async () => undefined) },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("compensates pending to expired and reclaimed when mint fails", async () => {
    const ws = await seedWorkspace();
    await expect(
      createAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        {
          originalFilename: "mint.txt",
          contentType: "text/plain",
          sizeBytes: 10,
          existingAttachmentIds: [],
        },
        {
          mintUpload: vi.fn(async () => {
            throw new Error("mint failed");
          }),
          deleteObject: vi.fn(async () => undefined),
        },
      ),
    ).rejects.toThrow("mint failed");
    const rows = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where organization_id = $1",
      [ws.orgId],
    );
    expect(rows.rows).toEqual([{ status: "reclaimed" }]);
    expect(await quotaOf(ws.orgId)).toBe(0);
  });

  it("reserves quota atomically under two concurrent connections", async () => {
    const ws = await seedWorkspace();
    await postgres.query(
      "update public.organizations set storage_used_bytes = $2 where id = $1",
      [ws.orgId, QUOTA - 1000],
    );
    const first = new pg.Client({
      connectionString: databaseUrl,
      application_name: "s08-p2-mut-race-a",
    });
    const second = new pg.Client({
      connectionString: databaseUrl,
      application_name: "s08-p2-mut-race-b",
    });
    await first.connect();
    await second.connect();
    try {
      await first.query("begin");
      await first.query("set local role tcktr_app");
      await first.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: ws.customerAId, role: "authenticated" }),
      ]);
      await first.query(
        "select set_config('request.jwt.claim.sub', $1, true)",
        [ws.customerAId],
      );
      const firstId = randomUUID();
      await first.query(
        `insert into public.message_attachments
           (id, organization_id, uploaded_by, storage_path, original_filename, content_type, size_bytes, status)
         values ($1, $2, $3, $4, 'race-a.txt', 'text/plain', 600, 'pending')`,
        [firstId, ws.orgId, ws.customerAId, firstId],
      );

      await second.query("begin");
      await second.query("set local role tcktr_app");
      await second.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: ws.customerAId, role: "authenticated" }),
      ]);
      await second.query(
        "select set_config('request.jwt.claim.sub', $1, true)",
        [ws.customerAId],
      );
      const secondId = randomUUID();
      const secondInsert = second
        .query(
          `insert into public.message_attachments
             (id, organization_id, uploaded_by, storage_path, original_filename, content_type, size_bytes, status)
           values ($1, $2, $3, $4, 'race-b.txt', 'text/plain', 600, 'pending')`,
          [secondId, ws.orgId, ws.customerAId, secondId],
        )
        .catch((error: unknown) => error);

      for (let attempt = 0; attempt < 100; attempt += 1) {
        const waiting = await postgres.query<{ waiting: boolean }>(
          `select exists (
             select 1 from pg_stat_activity
              where application_name = 's08-p2-mut-race-b'
                and wait_event_type = 'Lock'
           ) as waiting`,
        );
        if (waiting.rows[0].waiting) break;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await first.query("commit");
      const error = await secondInsert;
      expect(error).toBeInstanceOf(Error);
      let code: unknown;
      let current: unknown = error;
      for (let depth = 0; depth < 6 && current; depth += 1) {
        if (
          typeof current === "object" &&
          current !== null &&
          "code" in current
        ) {
          code = (current as { code?: unknown }).code;
          break;
        }
        current =
          current instanceof Error
            ? current.cause
            : (current as { cause?: unknown }).cause;
      }
      expect(code).toBe("53000");
      await second.query("rollback");
    } finally {
      await first.query("rollback").catch(() => undefined);
      await second.query("rollback").catch(() => undefined);
      await first.end();
      await second.end();
    }
    expect(await quotaOf(ws.orgId)).toBe(QUOTA - 400);
  });
});

describe("verifyAttachmentUpload", () => {
  it("shrinks size, verifies idempotently and returns summaries after bind", async () => {
    const ws = await seedWorkspace();
    const created = await createIntent(ws, ws.customerAId, { sizeBytes: 20 });
    const inspect = vi.fn(async () => ({
      status: "ok" as const,
      sizeBytes: 8,
    }));
    const summary = await verifyAttachmentUpload(
      claimsFor(ws.customerAId),
      ws.orgId,
      created.attachmentId,
      { inspectObject: inspect, deleteObject: vi.fn(async () => undefined) },
    );
    expect(summary).toEqual({
      id: created.attachmentId,
      originalFilename: "note.txt",
      contentType: "text/plain",
      sizeBytes: 8,
    });
    expect(await quotaOf(ws.orgId)).toBe(8);
    expect(inspect).toHaveBeenCalledTimes(1);

    const duplicate = await verifyAttachmentUpload(
      claimsFor(ws.customerAId),
      ws.orgId,
      created.attachmentId,
      { inspectObject: inspect, deleteObject: vi.fn(async () => undefined) },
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
      { inspectObject: inspect, deleteObject: vi.fn(async () => undefined) },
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
    expect(await quotaOf(ws.orgId)).toBe(0);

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
    expect(await quotaOf(ws.orgId)).toBe(0);

    const missing = await createIntent(ws, ws.customerAId, { sizeBytes: 10 });
    const deleteC = vi.fn(async () => undefined);
    const missingError = await verifyAttachmentUpload(
      claimsFor(ws.customerAId),
      ws.orgId,
      missing.attachmentId,
      {
        inspectObject: vi.fn(async () => ({ status: "missing" as const })),
        deleteObject: deleteC,
      },
    ).catch((error: unknown) => error);
    expect(missingError).toBeInstanceOf(Error);
    expect(missingError).not.toBeInstanceOf(AttachmentRejectedError);
    expect(deleteC).toHaveBeenCalled();
    expect((await attachmentRow(missing.attachmentId))?.status).toBe(
      "reclaimed",
    );
    expect(await quotaOf(ws.orgId)).toBe(0);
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
    expect(await quotaOf(ws.orgId)).toBe(10);

    const successDelete = vi.fn(async () => undefined);
    const summary = await reapAttachments({ deleteObject: successDelete });
    expect(summary).toEqual({ attempted: 1, reclaimed: 1, failed: 0 });
    expect(successDelete).toHaveBeenCalledWith(created.attachmentId);
    expect((await attachmentRow(created.attachmentId))?.status).toBe(
      "reclaimed",
    );
    expect(await quotaOf(ws.orgId)).toBe(0);
  });

  it("expires/reclaims stale rows older than 24 hours and rejects not-found/expired", async () => {
    const ws = await seedWorkspace();
    const staleId = randomUUID();
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status, created_at)
       values ($1, $2, $3, $4, 'stale.txt', 'text/plain', 10, 'pending',
               now() - interval '25 hours')`,
      [staleId, ws.orgId, ws.customerAId, staleId],
    );
    const inspect = vi.fn(async () => ({
      status: "ok" as const,
      sizeBytes: 10,
    }));
    await expect(
      verifyAttachmentUpload(claimsFor(ws.customerAId), ws.orgId, staleId, {
        inspectObject: inspect,
        deleteObject: vi.fn(async () => undefined),
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(inspect).not.toHaveBeenCalled();
    expect((await attachmentRow(staleId))?.status).toBe("reclaimed");
    expect(await quotaOf(ws.orgId)).toBe(0);

    await expect(
      verifyAttachmentUpload(claimsFor(ws.customerAId), ws.orgId, staleId, {
        inspectObject: inspect,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      verifyAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        randomUUID(),
        { inspectObject: inspect },
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("discards stale verified pending rows instead of returning uploaded", async () => {
    const ws = await seedWorkspace();
    const staleId = randomUUID();
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status, created_at)
       values ($1, $2, $3, $4, 'stale-verified.txt', 'text/plain', 10, 'pending',
               now() - interval '25 hours')`,
      [staleId, ws.orgId, ws.customerAId, staleId],
    );
    await postgres.query(
      "update public.message_attachments set verified_at = now() where id = $1",
      [staleId],
    );
    expect(await quotaOf(ws.orgId)).toBe(10);

    const inspect = vi.fn(async () => ({
      status: "ok" as const,
      sizeBytes: 10,
    }));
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
    expect(await quotaOf(ws.orgId)).toBe(0);

    const staleDeleteFails = randomUUID();
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status, created_at)
       values ($1, $2, $3, $4, 'stale-verified-del.txt', 'text/plain', 20, 'pending',
               now() - interval '25 hours')`,
      [staleDeleteFails, ws.orgId, ws.customerAId, staleDeleteFails],
    );
    await postgres.query(
      "update public.message_attachments set verified_at = now() where id = $1",
      [staleDeleteFails],
    );
    const failingInspect = vi.fn(async () => ({
      status: "ok" as const,
      sizeBytes: 20,
    }));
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
    expect(await quotaOf(ws.orgId)).toBe(20);

    const reaped = await reapAttachments({
      deleteObject: vi.fn(async () => undefined),
    });
    expect(reaped).toEqual({ attempted: 1, reclaimed: 1, failed: 0 });
    expect((await attachmentRow(staleDeleteFails))?.status).toBe("reclaimed");
    expect(await quotaOf(ws.orgId)).toBe(0);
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
    ).rejects.toBeInstanceOf(ValidationError);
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
    expect(await quotaOf(ws.orgId)).toBe(0);

    await removeAttachmentUpload(
      claimsFor(ws.customerAId),
      ws.orgId,
      created.attachmentId,
      { deleteObject },
    );
    expect(deleteObject).toHaveBeenCalledTimes(1);
    expect(await quotaOf(ws.orgId)).toBe(0);
  });

  it("leaves the row pending and quota held when delete fails, then succeeds on retry", async () => {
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
    expect((await attachmentRow(created.attachmentId))?.status).toBe("pending");
    expect(await quotaOf(ws.orgId)).toBe(15);

    await removeAttachmentUpload(
      claimsFor(ws.customerAId),
      ws.orgId,
      created.attachmentId,
      {
        deleteObject: vi.fn(async () => undefined),
      },
    );
    expect((await attachmentRow(created.attachmentId))?.status).toBe(
      "reclaimed",
    );
    expect(await quotaOf(ws.orgId)).toBe(0);
  });

  it("treats available and missing rows as NotFound and requires auth", async () => {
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
    await expect(
      removeAttachmentUpload(
        claimsFor(ws.customerAId),
        ws.orgId,
        created.attachmentId,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      removeAttachmentUpload(claimsFor(ws.customerAId), ws.orgId, randomUUID()),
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
});

describe("reapAttachments", () => {
  it("retries failed deletes and treats concurrent reapers as idempotent success", async () => {
    const ws = await seedWorkspace();
    const oldId = randomUUID();
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status, created_at)
       values ($1, $2, $3, $4, 'old.txt', 'text/plain', 30, 'pending',
               now() - interval '25 hours')`,
      [oldId, ws.orgId, ws.customerAId, oldId],
    );

    const partial = await reapAttachments({
      deleteObject: vi.fn(async () => {
        throw new Error("delete failed");
      }),
    });
    expect(partial).toEqual({ attempted: 1, reclaimed: 0, failed: 1 });
    expect((await attachmentRow(oldId))?.status).toBe("expired");
    expect(await quotaOf(ws.orgId)).toBe(30);

    const deleting = vi.fn(async () => undefined);
    const [first, second] = await Promise.all([
      reapAttachments({ deleteObject: deleting }),
      reapAttachments({ deleteObject: deleting }),
    ]);
    expect(first.attempted).toBe(1);
    expect(second.attempted).toBe(1);
    expect(first.failed).toBe(0);
    expect(second.failed).toBe(0);
    expect([first.reclaimed, second.reclaimed].sort()).toEqual([0, 1]);
    expect((await attachmentRow(oldId))?.status).toBe("reclaimed");
    expect(await quotaOf(ws.orgId)).toBe(0);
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
    ).rejects.toBeInstanceOf(ValidationError);

    const id = randomUUID();
    await expect(
      withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: ws.publicMessageId,
          attachmentIds: [id, id],
        }),
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: ws.publicMessageId,
          attachmentIds: Array.from({ length: 6 }, () => randomUUID()),
        }),
      ),
    ).rejects.toMatchObject({ reason: "too-many" });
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

    const unverified = randomUUID();
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status)
       values ($1, $2, $3, $4, 'unverified.txt', 'text/plain', 10, 'pending')`,
      [unverified, ws.orgId, ws.customerAId, unverified],
    );
    await expect(
      withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: ws.publicMessageId,
          attachmentIds: [unverified],
        }),
      ),
    ).rejects.toBeInstanceOf(AttachmentRejectedError);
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
    ).rejects.toBeInstanceOf(AttachmentRejectedError);
    expect((await attachmentRow(mine))?.status).toBe("pending");

    await expect(
      withUserTransaction(claimsFor(ws.customerAId), (tx) =>
        bindAttachmentsInTransaction(tx, {
          organizationId: ws.orgId,
          messageId: ws.publicMessageId,
          attachmentIds: [randomUUID()],
        }),
      ),
    ).rejects.toBeInstanceOf(AttachmentRejectedError);
  });

  it("enforces count and total-size limits with distinct reasons", async () => {
    const ws = await seedWorkspace();
    const countMessage = await postgres.query<{ id: string }>(
      `insert into public.messages (organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, 'public', 'Count') returning id`,
      [ws.orgId, ws.ticketId, ws.customerAId],
    );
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
      await getAttachmentDownload(claimsFor(ws.customerAId), randomUUID()),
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
});

describe("message binding and attachment reads", () => {
  it("createTicket binds verified attachments, returns them and replays the original attachments", async () => {
    const ws = await seedWorkspace();
    const firstId = await seedVerifiedPending(ws, ws.customerAId, {
      filename: "first.txt",
      sizeBytes: 10,
    });
    const idempotencyKey = randomUUID();
    const created = await createTicket(claimsFor(ws.customerAId), ws.orgId, {
      subject: "With attachment",
      description: "Body",
      idempotencyKey,
      attachmentIds: [firstId],
    });
    expect(created.messageId).toBeTruthy();
    expect(created.attachments).toEqual([
      {
        id: firstId,
        originalFilename: "first.txt",
        contentType: "text/plain",
        sizeBytes: 10,
      },
    ]);
    const bound = await attachmentRow(firstId);
    expect(bound?.status).toBe("available");
    expect(bound?.message_id).toBe(created.messageId);

    const thread = await listPublicMessages(
      claimsFor(ws.customerAId),
      ws.orgId,
      created.id,
    );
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
    const unverifiedId = randomUUID();
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status)
       values ($1, $2, $3, $4, 'unverified.txt', 'text/plain', 10, 'pending')`,
      [unverifiedId, ws.orgId, ws.customerAId, unverifiedId],
    );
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
        idempotencyKey: randomUUID(),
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
    expect(await quotaOf(ws.orgId)).toBe(10);
  });

  it("createReply binds attachments, rolls back on rejection and replays original attachments", async () => {
    const ws = await seedWorkspace();
    const attachmentId = await seedVerifiedPending(ws, ws.customerAId, {
      filename: "reply.txt",
      sizeBytes: 12,
    });
    const idempotencyKey = randomUUID();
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

    const unverifiedId = randomUUID();
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status)
       values ($1, $2, $3, $4, 'bad.txt', 'text/plain', 10, 'pending')`,
      [unverifiedId, ws.orgId, ws.customerAId, unverifiedId],
    );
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
        idempotencyKey: randomUUID(),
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

    const customerPublic = await listPublicMessages(
      claimsFor(ws.customerAId),
      ws.orgId,
      ws.ticketId,
    );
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

    const staffThread = await listThreadMessages(
      claimsFor(ws.agentId),
      ws.orgId,
      ws.ticketId,
    );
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

    const customerThread = await listThreadMessages(
      claimsFor(ws.customerAId),
      ws.orgId,
      ws.ticketId,
    );
    expect(customerThread.map((m) => m.id)).not.toContain(ws.internalMessageId);
    expect(
      customerThread.flatMap((m) => m.attachments.map((a) => a.id)),
    ).toEqual([publicAttachment]);
  });
});

describe("storage boundary", () => {
  it("keeps lib/storage and actions free of domain queries and secret-key minting", () => {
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
