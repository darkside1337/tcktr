import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { deleteRunOwnedRows } from "../../../tests/support/cleanup";
import {
  reapAttachments,
  removeAttachmentUpload,
  verifyAttachmentUpload,
} from "../mutations";

const databaseUrl = process.env.DATABASE_URL;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!databaseUrl || !directDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const RUN_ID = randomUUID().replace(/-/g, "").slice(0, 10);
const MAX_FILE = 10_485_760;
const MAX_MESSAGE = 26_214_400;
const QUOTA = 524_288_000;

let postgres: pg.Client;
const organizationIds: string[] = [];
const profileIds: string[] = [];

type Workspace = {
  orgId: string;
  slug: string;
  customerId: string;
  otherCustomerId: string;
  staffId: string;
  ticketId: string;
  publicMessageId: string;
  internalMessageId: string;
};

function claimsFor(sub: string) {
  return { sub, claims: { sub, role: "authenticated" } };
}

async function setClaims(client: pg.Client, sub: string) {
  await client.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify(claimsFor(sub).claims),
  ]);
  await client.query("select set_config('request.jwt.claim.sub', $1, true)", [
    sub,
  ]);
}

async function clearClaims(client: pg.Client) {
  await client.query("select set_config('request.jwt.claims', '', true)");
  await client.query("select set_config('request.jwt.claim.sub', '', true)");
}

function sqlState(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (typeof current !== "object" || current === null) return undefined;
    const record = current as { code?: unknown; cause?: unknown };
    if (typeof record.code === "string") return record.code;
    current = record.cause;
  }
  return undefined;
}

function errorMessage(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (typeof current !== "object" || current === null) return "";
    if (current instanceof Error && current.message) return current.message;
    const record = current as { message?: unknown; cause?: unknown };
    if (typeof record.message === "string") return record.message;
    current = record.cause;
  }
  return "";
}

function errorConstraint(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (typeof current !== "object" || current === null) return undefined;
    const record = current as { constraint?: unknown; cause?: unknown };
    if (typeof record.constraint === "string") return record.constraint;
    current = record.cause;
  }
  return undefined;
}

async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the operation to fail");
}

// Runs statements as postgres with JWT claims bound, so RLS does not mask the
// trigger's own actor checks.
async function withClaims(
  sub: string,
  fn: (client: pg.Client) => Promise<void>,
): Promise<void> {
  const client = new pg.Client({ connectionString: directDatabaseUrl });
  await client.connect();
  try {
    await client.query("begin");
    await setClaims(client, sub);
    await fn(client);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

async function runAsApp(
  sub: string,
  fn: (client: pg.Client) => Promise<void>,
): Promise<void> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("begin");
    await client.query("set local role tcktr_app");
    await setClaims(client, sub);
    await fn(client);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

async function seedWorkspace(): Promise<Workspace> {
  const orgId = randomUUID();
  const customerId = randomUUID();
  const otherCustomerId = randomUUID();
  const staffId = randomUUID();
  const slug = `s08-schema-${RUN_ID}-${organizationIds.length + 1}`;
  organizationIds.push(orgId);
  profileIds.push(customerId, otherCustomerId, staffId);

  await postgres.query(
    `insert into public.profiles (id, display_name) values ($1, 'Customer'), ($2, 'Other Customer'), ($3, 'Staff')`,
    [customerId, otherCustomerId, staffId],
  );
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [orgId, slug, slug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, orgId],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'customer', 'active'),
       ($1, $3, 'customer', 'active'),
       ($1, $4, 'owner', 'active')`,
    [orgId, customerId, otherCustomerId, staffId],
  );
  const ticket = await postgres.query<{ id: string }>(
    `insert into public.tickets (organization_id, number, customer_user_id, subject, status)
     values ($1, 1, $2, 'Attachment ticket', 'open') returning id`,
    [orgId, customerId],
  );
  const ticketId = ticket.rows[0].id;
  const publicMessage = await postgres.query<{ id: string }>(
    `insert into public.messages (organization_id, ticket_id, author_user_id, visibility, body)
     values ($1, $2, $3, 'public', 'Public message') returning id`,
    [orgId, ticketId, customerId],
  );
  const internalMessage = await postgres.query<{ id: string }>(
    `insert into public.messages (organization_id, ticket_id, author_user_id, visibility, body)
     values ($1, $2, $3, 'internal', 'Internal note') returning id`,
    [orgId, ticketId, staffId],
  );
  return {
    orgId,
    slug,
    customerId,
    otherCustomerId,
    staffId,
    ticketId,
    publicMessageId: publicMessage.rows[0].id,
    internalMessageId: internalMessage.rows[0].id,
  };
}

async function insertPending(
  input: {
    orgId: string;
    uploadedBy: string;
    sizeBytes?: number;
    contentType?: string;
    filename?: string;
    createdAt?: Date | string;
    id?: string;
  },
  client: pg.Client = postgres,
): Promise<string> {
  const id = input.id ?? randomUUID();
  await client.query(
    `insert into public.message_attachments
       (id, organization_id, uploaded_by, storage_path, original_filename,
        content_type, size_bytes, status, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, 'pending', $8)`,
    [
      id,
      input.orgId,
      input.uploadedBy,
      id,
      input.filename ?? "file.txt",
      input.contentType ?? "text/plain",
      input.sizeBytes ?? 100,
      input.createdAt ?? new Date(),
    ],
  );
  return id;
}

async function quotaOf(orgId: string): Promise<number> {
  const result = await postgres.query<{ storage_used_bytes: string }>(
    "select storage_used_bytes from public.organizations where id = $1",
    [orgId],
  );
  return Number(result.rows[0].storage_used_bytes);
}

async function heldBytes(orgId: string): Promise<number> {
  const result = await postgres.query<{ total: string }>(
    `select coalesce(sum(size_bytes), 0)::text as total
       from public.message_attachments
      where organization_id = $1 and status in ('pending', 'available', 'expired')`,
    [orgId],
  );
  return Number(result.rows[0].total);
}

async function verifyPending(id: string): Promise<void> {
  await postgres.query(
    "update public.message_attachments set verified_at = now() where id = $1",
    [id],
  );
}

async function bindToMessage(
  id: string,
  messageId: string,
  client: pg.Client = postgres,
): Promise<void> {
  await client.query(
    `update public.message_attachments
        set status = 'available', message_id = $2
      where id = $1`,
    [id, messageId],
  );
}

async function raceBindToMessage(
  firstId: string,
  secondId: string,
  messageId: string,
): Promise<{
  firstResult: pg.QueryResult | undefined;
  secondError: unknown;
}> {
  const label = randomUUID().slice(0, 8);
  const first = new pg.Client({
    connectionString: directDatabaseUrl,
    application_name: `s08-bind-race-a-${label}`,
  });
  const second = new pg.Client({
    connectionString: directDatabaseUrl,
    application_name: `s08-bind-race-b-${label}`,
  });
  await first.connect();
  await second.connect();
  let firstResult: pg.QueryResult | undefined;
  let secondError: unknown;
  try {
    await first.query("begin");
    firstResult = await first.query(
      `update public.message_attachments
          set status = 'available', message_id = $2
        where id = $1`,
      [firstId, messageId],
    );

    await second.query("begin");
    let settled = false;
    const secondUpdate = second
      .query(
        `update public.message_attachments
            set status = 'available', message_id = $2
          where id = $1`,
        [secondId, messageId],
      )
      .then(
        () => {
          settled = true;
          return undefined;
        },
        (error: unknown) => {
          settled = true;
          return error;
        },
      );

    // Wait until the second bind blocks on the message row lock (green path);
    // if it already settled, the race was not serialized (red path).
    for (let attempt = 0; attempt < 100 && !settled; attempt += 1) {
      const waiting = await postgres.query<{ waiting: boolean }>(
        `select exists (
           select 1 from pg_stat_activity
            where application_name = $1
              and wait_event_type = 'Lock'
         ) as waiting`,
        [`s08-bind-race-b-${label}`],
      );
      if (waiting.rows[0].waiting) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }

    await first.query("commit");
    secondError = await secondUpdate;
  } finally {
    await first.query("rollback").catch(() => undefined);
    await second.query("rollback").catch(() => undefined);
    await first.end();
    await second.end();
  }
  return { firstResult, secondError };
}

async function seedBoundAttachment(
  ws: Workspace,
  options: {
    sizeBytes?: number;
    messageId?: string;
    uploadedBy?: string;
  } = {},
): Promise<string> {
  const id = await insertPending({
    orgId: ws.orgId,
    uploadedBy: options.uploadedBy ?? ws.customerId,
    sizeBytes: options.sizeBytes ?? 10,
  });
  await verifyPending(id);
  await bindToMessage(id, options.messageId ?? ws.publicMessageId);
  return id;
}

async function cleanFixtures() {
  if (organizationIds.length === 0 && profileIds.length === 0) return;
  // Restore the trusted fixture path for quota changes during cleanup.
  const client = new pg.Client({ connectionString: directDatabaseUrl });
  await client.connect();
  try {
    await clearClaims(client);
  } finally {
    await client.end();
  }
  await deleteRunOwnedRows(postgres, {
    organizationIds: [...organizationIds],
    userIds: [...profileIds],
  });
  organizationIds.length = 0;
  profileIds.length = 0;
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterEach(async () => {
  await cleanFixtures();
});

afterAll(async () => {
  await cleanFixtures();
  await postgres?.end();
});

describe("attachment lifecycle and quota invariant", () => {
  it("tracks quota across pending, available, expired and reclaimed rows", async () => {
    const ws = await seedWorkspace();
    const first = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 100,
    });
    expect(await quotaOf(ws.orgId)).toBe(100);
    expect(await quotaOf(ws.orgId)).toBe(await heldBytes(ws.orgId));

    // Shrink while pending releases only the delta.
    await postgres.query(
      "update public.message_attachments set size_bytes = 40 where id = $1",
      [first],
    );
    expect(await quotaOf(ws.orgId)).toBe(40);

    // Verify (same size) is a quota no-op.
    await verifyPending(first);
    expect(await quotaOf(ws.orgId)).toBe(40);

    // Bind makes it available with no quota delta.
    await bindToMessage(first, ws.publicMessageId);
    expect(await quotaOf(ws.orgId)).toBe(40);

    // A second pending reservation and expiry keep quota held until reclaim.
    const second = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 50,
    });
    expect(await quotaOf(ws.orgId)).toBe(90);
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [second],
    );
    expect(await quotaOf(ws.orgId)).toBe(90);
    expect(await heldBytes(ws.orgId)).toBe(90);

    await postgres.query(
      "update public.message_attachments set status = 'reclaimed' where id = $1",
      [second],
    );
    expect(await quotaOf(ws.orgId)).toBe(40);
    expect(await heldBytes(ws.orgId)).toBe(40);
  });

  it("reconciles drifted quota from the fix migration idempotently", async () => {
    const ws = await seedWorkspace();
    await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 50,
    });
    const expired = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 30,
    });
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [expired],
    );
    const reclaimed = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
    });
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [reclaimed],
    );
    await postgres.query(
      "update public.message_attachments set status = 'reclaimed' where id = $1",
      [reclaimed],
    );
    expect(await heldBytes(ws.orgId)).toBe(80);

    // Trusted null-claims path simulates pre-migration quota drift.
    await postgres.query(
      "update public.organizations set storage_used_bytes = 1234 where id = $1",
      [ws.orgId],
    );
    expect(await quotaOf(ws.orgId)).toBe(1234);

    const migrationSql = readFileSync(
      "drizzle/migrations/20261215200000_attachment_lifecycle_fix/migration.sql",
      "utf8",
    );
    const statements = migrationSql
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim())
      .filter((statement) => statement.length > 0);
    for (let pass = 0; pass < 2; pass += 1) {
      for (const statement of statements) {
        await postgres.query(statement);
      }
      expect(await quotaOf(ws.orgId)).toBe(80);
      expect(await quotaOf(ws.orgId)).toBe(await heldBytes(ws.orgId));
    }
  });

  it("rejects an over-cap reservation with SQLSTATE 53000", async () => {
    const ws = await seedWorkspace();
    await postgres.query(
      "update public.organizations set storage_used_bytes = $2 where id = $1",
      [ws.orgId, QUOTA - 10],
    );
    const error = await failureOf(
      insertPending({
        orgId: ws.orgId,
        uploadedBy: ws.customerId,
        sizeBytes: 11,
      }),
    );
    expect(sqlState(error)).toBe("53000");
    expect(errorMessage(error)).toContain("attachment quota exceeded");
    expect(await quotaOf(ws.orgId)).toBe(QUOTA - 10);

    // Exact remaining quota succeeds.
    await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
    });
    expect(await quotaOf(ws.orgId)).toBe(QUOTA);
  });

  it("allows pending shrink but rejects growth and size changes on bind", async () => {
    const ws = await seedWorkspace();
    const id = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 100,
    });
    await postgres.query(
      "update public.message_attachments set size_bytes = 60 where id = $1",
      [id],
    );
    expect(await quotaOf(ws.orgId)).toBe(60);

    const grow = await failureOf(
      postgres.query(
        "update public.message_attachments set size_bytes = 61 where id = $1",
        [id],
      ),
    );
    expect(sqlState(grow)).toBe("23514");
    expect(await quotaOf(ws.orgId)).toBe(60);

    await verifyPending(id);
    const growAfterVerify = await failureOf(
      postgres.query(
        "update public.message_attachments set size_bytes = 70 where id = $1",
        [id],
      ),
    );
    expect(sqlState(growAfterVerify)).toBe("23514");

    const bindResize = await failureOf(
      postgres.query(
        `update public.message_attachments
            set status = 'available', message_id = $2, size_bytes = 50
          where id = $1`,
        [id, ws.publicMessageId],
      ),
    );
    expect(sqlState(bindResize)).toBe("23514");
  });

  it("enforces structural INSERT invariants", async () => {
    const ws = await seedWorkspace();
    const base = {
      id: randomUUID(),
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
    };
    const attempt = (sql: string, params: unknown[]) =>
      failureOf(postgres.query(sql, params));

    const insert = `insert into public.message_attachments
      (id, organization_id, uploaded_by, storage_path, original_filename,
       content_type, size_bytes, status, message_id, verified_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`;

    const badStatus = await attempt(insert, [
      base.id,
      base.orgId,
      base.uploadedBy,
      base.id,
      "a.txt",
      "text/plain",
      10,
      "available",
      ws.publicMessageId,
      new Date(),
    ]);
    expect(sqlState(badStatus)).toBe("23514");

    const badPath = await attempt(insert, [
      base.id,
      base.orgId,
      base.uploadedBy,
      "not-the-id",
      "a.txt",
      "text/plain",
      10,
      "pending",
      null,
      null,
    ]);
    expect(sqlState(badPath)).toBe("23514");

    const verifiedInsert = await attempt(insert, [
      base.id,
      base.orgId,
      base.uploadedBy,
      base.id,
      "a.txt",
      "text/plain",
      10,
      "pending",
      null,
      new Date(),
    ]);
    expect(sqlState(verifiedInsert)).toBe("23514");

    const blankName = await attempt(insert, [
      base.id,
      base.orgId,
      base.uploadedBy,
      base.id,
      "   ",
      "text/plain",
      10,
      "pending",
      null,
      null,
    ]);
    expect(sqlState(blankName)).toBe("23514");

    const longName = await attempt(insert, [
      base.id,
      base.orgId,
      base.uploadedBy,
      base.id,
      "a".repeat(256),
      "text/plain",
      10,
      "pending",
      null,
      null,
    ]);
    expect(sqlState(longName)).toBe("23514");

    const badType = await attempt(insert, [
      base.id,
      base.orgId,
      base.uploadedBy,
      base.id,
      "a.txt",
      "application/zip",
      10,
      "pending",
      null,
      null,
    ]);
    expect(sqlState(badType)).toBe("23514");

    const zeroSize = await attempt(insert, [
      base.id,
      base.orgId,
      base.uploadedBy,
      base.id,
      "a.txt",
      "text/plain",
      0,
      "pending",
      null,
      null,
    ]);
    expect(sqlState(zeroSize)).toBe("23514");

    const overSize = await attempt(insert, [
      base.id,
      base.orgId,
      base.uploadedBy,
      base.id,
      "a.txt",
      "text/plain",
      MAX_FILE + 1,
      "pending",
      null,
      null,
    ]);
    expect(sqlState(overSize)).toBe("23514");
    expect(await quotaOf(ws.orgId)).toBe(0);
  });

  it("enforces transition and immutability rules", async () => {
    const ws = await seedWorkspace();
    const id = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
    });

    const immutableCases: [string, unknown[]][] = [
      [
        "update public.message_attachments set id = $2 where id = $1",
        [id, randomUUID()],
      ],
      [
        "update public.message_attachments set organization_id = $2 where id = $1",
        [id, randomUUID()],
      ],
      [
        "update public.message_attachments set uploaded_by = $2 where id = $1",
        [id, ws.staffId],
      ],
      [
        "update public.message_attachments set storage_path = $2 where id = $1",
        [id, "other-path"],
      ],
      [
        "update public.message_attachments set original_filename = $2 where id = $1",
        [id, "renamed.txt"],
      ],
      [
        "update public.message_attachments set content_type = $2 where id = $1",
        [id, "text/csv"],
      ],
      [
        "update public.message_attachments set created_at = now() - interval '1 day' where id = $1",
        [id],
      ],
    ];
    for (const [sql, params] of immutableCases) {
      const error = await failureOf(postgres.query(sql, params));
      expect(sqlState(error), sql).toBe("23514");
    }

    // verified_at may be set once while pending, then is immutable; an
    // equal-size pending update preserving verified_at is a no-op.
    await verifyPending(id);
    await postgres.query(
      "update public.message_attachments set verified_at = verified_at where id = $1",
      [id],
    );
    const reverify = await failureOf(
      postgres.query(
        "update public.message_attachments set verified_at = now() + interval '1 second' where id = $1",
        [id],
      ),
    );
    expect(sqlState(reverify)).toBe("23514");
    const clearVerify = await failureOf(
      postgres.query(
        "update public.message_attachments set verified_at = null where id = $1",
        [id],
      ),
    );
    expect(sqlState(clearVerify)).toBe("23514");

    // Pending rows may only expire or bind; never jump straight to reclaimed.
    const directReclaim = await failureOf(
      postgres.query(
        "update public.message_attachments set status = 'reclaimed' where id = $1",
        [id],
      ),
    );
    expect(sqlState(directReclaim)).toBe("23514");
    // Setting message_id while staying pending is also invalid.
    const pendingWithMessage = await failureOf(
      postgres.query(
        "update public.message_attachments set message_id = $2 where id = $1",
        [id, ws.publicMessageId],
      ),
    );
    expect(sqlState(pendingWithMessage)).toBe("23514");

    // Available rows are immutable, including transitions out of available.
    const availableId = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
    });
    await verifyPending(availableId);
    await bindToMessage(availableId, ws.publicMessageId);
    for (const assignment of [
      "status = 'expired'",
      `status = 'available', message_id = '${ws.publicMessageId}'`,
      "size_bytes = 5",
    ]) {
      const error = await failureOf(
        postgres.query(
          `update public.message_attachments set ${assignment} where id = $1`,
          [availableId],
        ),
      );
      expect(sqlState(error)).toBe("23514");
    }

    // Expired cannot return to pending/available; expired -> reclaimed works.
    const expiring = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
    });
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [expiring],
    );
    for (const target of ["pending", "available"] as const) {
      const error = await failureOf(
        postgres.query(
          "update public.message_attachments set status = $2 where id = $1",
          [expiring, target],
        ),
      );
      expect(sqlState(error)).toBe("23514");
    }
    await postgres.query(
      "update public.message_attachments set status = 'reclaimed' where id = $1",
      [expiring],
    );
    expect(await quotaOf(ws.orgId)).toBe(20);
    const reclaimedAgain = await failureOf(
      postgres.query(
        "update public.message_attachments set status = 'reclaimed' where id = $1",
        [expiring],
      ),
    );
    expect(sqlState(reclaimedAgain)).toBe("23514");
  });

  it("enforces bind requirements: verified, author, tenant, TTL and limits", async () => {
    const ws = await seedWorkspace();

    const unverified = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
    });
    const unverifiedBind = await failureOf(
      postgres.query(
        "update public.message_attachments set status = 'available', message_id = $2 where id = $1",
        [unverified, ws.publicMessageId],
      ),
    );
    expect(sqlState(unverifiedBind)).toBe("23514");

    const wrongAuthor = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.staffId,
      sizeBytes: 10,
    });
    await verifyPending(wrongAuthor);
    const authorBind = await failureOf(
      postgres.query(
        "update public.message_attachments set status = 'available', message_id = $2 where id = $1",
        [wrongAuthor, ws.publicMessageId],
      ),
    );
    expect(sqlState(authorBind)).toBe("23514");

    const stale = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });
    await verifyPending(stale);
    const staleBind = await failureOf(
      postgres.query(
        "update public.message_attachments set status = 'available', message_id = $2 where id = $1",
        [stale, ws.publicMessageId],
      ),
    );
    expect(sqlState(staleBind)).toBe("23514");

    const otherOrg = await seedWorkspace();
    const otherMessage = await postgres.query<{ id: string }>(
      `insert into public.messages (organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, 'public', 'Other org message') returning id`,
      [otherOrg.orgId, otherOrg.ticketId, otherOrg.customerId],
    );
    const crossOrg = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
    });
    await verifyPending(crossOrg);
    const crossOrgBind = await failureOf(
      postgres.query(
        "update public.message_attachments set status = 'available', message_id = $2 where id = $1",
        [crossOrg, otherMessage.rows[0].id],
      ),
    );
    expect(sqlState(crossOrgBind)).toBe("23514");

    // Count limit: five available rows allowed, sixth rejected.
    const countMessage = await postgres.query<{ id: string }>(
      `insert into public.messages (organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, 'public', 'Count message') returning id`,
      [ws.orgId, ws.ticketId, ws.customerId],
    );
    const countMessageId = countMessage.rows[0].id;
    for (let index = 0; index < 5; index += 1) {
      await seedBoundAttachment(ws, {
        sizeBytes: 10,
        messageId: countMessageId,
      });
    }
    const sixth = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
    });
    await verifyPending(sixth);
    const sixthError = await failureOf(
      postgres.query(
        "update public.message_attachments set status = 'available', message_id = $2 where id = $1",
        [sixth, countMessageId],
      ),
    );
    expect(sqlState(sixthError)).toBe("23514");
    expect(errorMessage(sixthError)).toMatch(/count/i);

    // Total-size limit: exact 25 MB allowed, 1 byte over rejected.
    const sizeMessage = await postgres.query<{ id: string }>(
      `insert into public.messages (organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, 'public', 'Size message') returning id`,
      [ws.orgId, ws.ticketId, ws.customerId],
    );
    const sizeMessageId = sizeMessage.rows[0].id;
    for (const size of [MAX_FILE, MAX_FILE, MAX_FILE / 2]) {
      await seedBoundAttachment(ws, {
        sizeBytes: size,
        messageId: sizeMessageId,
      });
    }
    expect(MAX_FILE * 2 + MAX_FILE / 2).toBe(MAX_MESSAGE);

    const over = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 1,
    });
    await verifyPending(over);
    const overError = await failureOf(
      postgres.query(
        "update public.message_attachments set status = 'available', message_id = $2 where id = $1",
        [over, sizeMessageId],
      ),
    );
    expect(sqlState(overError)).toBe("23514");
    expect(errorMessage(overError)).toMatch(/total size/i);

    // One fewer byte still fits.
    const fits = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 20,
    });
    await verifyPending(fits);
    const fitsMessage = await postgres.query<{ id: string }>(
      `insert into public.messages (organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, 'public', 'Fits message') returning id`,
      [ws.orgId, ws.ticketId, ws.customerId],
    );
    await bindToMessage(fits, fitsMessage.rows[0].id);
  });

  it("enforces actor checks when claims are non-null and trusts null claims", async () => {
    const ws = await seedWorkspace();
    const id = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 100,
    });

    // Claimed non-uploader cannot shrink, verify or bind.
    for (const statement of [
      "update public.message_attachments set size_bytes = 50 where id = $1",
      "update public.message_attachments set verified_at = now() where id = $1",
    ]) {
      await expect(
        withClaims(ws.otherCustomerId, async (client) => {
          await client.query(statement, [id]);
        }),
      ).rejects.toMatchObject({ code: "23514" });
    }

    await verifyPending(id);
    await expect(
      withClaims(ws.otherCustomerId, async (client) => {
        await client.query(
          "update public.message_attachments set status = 'available', message_id = $2 where id = $1",
          [id, ws.publicMessageId],
        );
      }),
    ).rejects.toMatchObject({ code: "23514" });

    // Claimed uploader can verify and bind.
    await withClaims(ws.customerId, async (client) => {
      await client.query(
        "update public.message_attachments set status = 'available', message_id = $2 where id = $1",
        [id, ws.publicMessageId],
      );
    });

    // Claimed non-uploader reclaim is rejected by the trigger and the helper.
    const expiring = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 30,
    });
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [expiring],
    );
    await expect(
      withClaims(ws.otherCustomerId, async (client) => {
        await client.query(
          "update public.message_attachments set status = 'reclaimed' where id = $1",
          [expiring],
        );
      }),
    ).rejects.toMatchObject({ code: "23514" });

    let otherReclaimed = true;
    await withClaims(ws.otherCustomerId, async (client) => {
      const result = await client.query<{ reclaimed: boolean }>(
        "select private.reclaim_expired_attachment($1) as reclaimed",
        [expiring],
      );
      otherReclaimed = result.rows[0].reclaimed;
    });
    expect(otherReclaimed).toBe(false);

    // Claimed uploader can reclaim through the helper.
    let ownReclaimed = false;
    await withClaims(ws.customerId, async (client) => {
      const result = await client.query<{ reclaimed: boolean }>(
        "select private.reclaim_expired_attachment($1) as reclaimed",
        [expiring],
      );
      ownReclaimed = result.rows[0].reclaimed;
    });
    expect(ownReclaimed).toBe(true);

    // Null claims (trusted fixture/reaper) path works without actor claims.
    const fixture = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 20,
    });
    await postgres.query(
      "update public.message_attachments set verified_at = now() where id = $1",
      [fixture],
    );
    await postgres.query(
      "update public.message_attachments set status = 'available', message_id = $2 where id = $1",
      [fixture, ws.publicMessageId],
    );
    expect(await quotaOf(ws.orgId)).toBe(120);
  });
});

describe("reaper and concurrent lifecycle paths", () => {
  it("holds quota on a simulated delete failure and releases once on later success", async () => {
    const ws = await seedWorkspace();
    const oldId = randomUUID();
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status, created_at)
       values ($1, $2, $3, $4, 'old.txt', 'text/plain', 30, 'pending',
               now() - interval '25 hours')`,
      [oldId, ws.orgId, ws.customerId, oldId],
    );

    const failed = await reapAttachments({
      deleteObject: async () => {
        throw new Error("simulated delete failure");
      },
    });
    expect(failed).toEqual({ attempted: 1, reclaimed: 0, failed: 1 });
    const statusAfterFailure = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = $1",
      [oldId],
    );
    expect(statusAfterFailure.rows[0].status).toBe("expired");
    expect(await quotaOf(ws.orgId)).toBe(30);

    const succeeded = await reapAttachments({
      deleteObject: async () => undefined,
    });
    expect(succeeded).toEqual({ attempted: 1, reclaimed: 1, failed: 0 });
    const statusAfterSuccess = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = $1",
      [oldId],
    );
    expect(statusAfterSuccess.rows[0].status).toBe("reclaimed");
    expect(await quotaOf(ws.orgId)).toBe(0);
  });

  it("handles concurrent reapers idempotently without double release", async () => {
    const ws = await seedWorkspace();
    const oldId = randomUUID();
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status, created_at)
       values ($1, $2, $3, $4, 'old.txt', 'text/plain', 40, 'pending',
               now() - interval '25 hours')`,
      [oldId, ws.orgId, ws.customerId, oldId],
    );

    const [first, second] = await Promise.all([
      reapAttachments({ deleteObject: async () => undefined }),
      reapAttachments({ deleteObject: async () => undefined }),
    ]);
    expect(first.attempted).toBe(1);
    expect(second.attempted).toBe(1);
    expect(first.failed).toBe(0);
    expect(second.failed).toBe(0);
    expect([first.reclaimed, second.reclaimed].sort()).toEqual([0, 1]);
    expect(await quotaOf(ws.orgId)).toBe(0);
    const row = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = $1",
      [oldId],
    );
    expect(row.rows[0].status).toBe("reclaimed");
  });

  it("handles a concurrent verify and remove without double quota release", async () => {
    const ws = await seedWorkspace();
    const id = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
    });
    let releaseInspect!: () => void;
    const inspectGate = new Promise<void>((resolve) => {
      releaseInspect = resolve;
    });
    let inspectStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      inspectStarted = resolve;
    });

    const verifyPromise = verifyAttachmentUpload(
      claimsFor(ws.customerId),
      ws.orgId,
      id,
      {
        inspectObject: async () => {
          inspectStarted();
          await inspectGate;
          return { status: "ok", sizeBytes: 10 };
        },
        deleteObject: async () => undefined,
      },
    );
    await started;

    await removeAttachmentUpload(claimsFor(ws.customerId), ws.orgId, id, {
      deleteObject: async () => undefined,
    });
    expect(await quotaOf(ws.orgId)).toBe(0);

    releaseInspect();
    await expect(verifyPromise).rejects.toBeInstanceOf(Error);
    expect(await quotaOf(ws.orgId)).toBe(0);
    const row = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = $1",
      [id],
    );
    expect(row.rows[0].status).toBe("reclaimed");
  });
});

describe("per-message bind serialization (P-16 follow-up)", () => {
  it("serializes concurrent binds at the count boundary so only one of two passes", async () => {
    const ws = await seedWorkspace();
    const message = await postgres.query<{ id: string }>(
      `insert into public.messages (organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, 'public', 'Count race message') returning id`,
      [ws.orgId, ws.ticketId, ws.customerId],
    );
    const messageId = message.rows[0].id;
    for (let index = 0; index < 4; index += 1) {
      await seedBoundAttachment(ws, { sizeBytes: 10, messageId });
    }
    const firstId = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
    });
    const secondId = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
    });
    await verifyPending(firstId);
    await verifyPending(secondId);

    const { firstResult, secondError } = await raceBindToMessage(
      firstId,
      secondId,
      messageId,
    );
    expect(firstResult?.rowCount).toBe(1);
    expect(sqlState(secondError)).toBe("23514");
    expect(errorConstraint(secondError)).toBe(
      "message_attachments_count_limit",
    );
    expect(errorMessage(secondError)).toMatch(/count limit/i);

    const summary = await postgres.query<{
      available_count: string;
      available_total: string;
      loser_status: string;
    }>(
      `select
         (select count(*)::text from public.message_attachments
           where organization_id = $1 and message_id = $2 and status = 'available') as available_count,
         (select coalesce(sum(size_bytes), 0)::text from public.message_attachments
           where organization_id = $1 and message_id = $2 and status = 'available') as available_total,
         (select status from public.message_attachments where id = $3) as loser_status`,
      [ws.orgId, messageId, secondId],
    );
    expect(Number(summary.rows[0].available_count)).toBe(5);
    expect(Number(summary.rows[0].available_total)).toBe(50);
    expect(summary.rows[0].loser_status).toBe("pending");
    expect(await quotaOf(ws.orgId)).toBe(await heldBytes(ws.orgId));
  });

  it("serializes concurrent binds at the total-size boundary so only one of two passes", async () => {
    const ws = await seedWorkspace();
    const message = await postgres.query<{ id: string }>(
      `insert into public.messages (organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, 'public', 'Size race message') returning id`,
      [ws.orgId, ws.ticketId, ws.customerId],
    );
    const messageId = message.rows[0].id;
    for (let index = 0; index < 2; index += 1) {
      await seedBoundAttachment(ws, { sizeBytes: MAX_FILE, messageId });
    }
    // Each contender fits alongside the existing 20 MB, but both together
    // exceed the 25 MB per-message limit.
    const contenderSize = 3 * 1024 * 1024;
    const firstId = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: contenderSize,
    });
    const secondId = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: contenderSize,
    });
    await verifyPending(firstId);
    await verifyPending(secondId);

    const { firstResult, secondError } = await raceBindToMessage(
      firstId,
      secondId,
      messageId,
    );
    expect(firstResult?.rowCount).toBe(1);
    expect(sqlState(secondError)).toBe("23514");
    expect(errorConstraint(secondError)).toBe(
      "message_attachments_total_size_limit",
    );
    expect(errorMessage(secondError)).toMatch(/total size/i);

    const summary = await postgres.query<{
      available_count: string;
      available_total: string;
      loser_status: string;
    }>(
      `select
         (select count(*)::text from public.message_attachments
           where organization_id = $1 and message_id = $2 and status = 'available') as available_count,
         (select coalesce(sum(size_bytes), 0)::text from public.message_attachments
           where organization_id = $1 and message_id = $2 and status = 'available') as available_total,
         (select status from public.message_attachments where id = $3) as loser_status`,
      [ws.orgId, messageId, secondId],
    );
    expect(Number(summary.rows[0].available_total)).toBe(
      MAX_FILE * 2 + contenderSize,
    );
    expect(Number(summary.rows[0].available_count)).toBe(3);
    expect(summary.rows[0].loser_status).toBe("pending");
    expect(await quotaOf(ws.orgId)).toBe(await heldBytes(ws.orgId));
  });
});

describe("organization quota guard (P-17)", () => {
  it("rejects direct quota writes for claimed callers but allows nested and trusted paths", async () => {
    const ws = await seedWorkspace();
    await postgres.query(
      "update public.organizations set storage_used_bytes = 0 where id = $1",
      [ws.orgId],
    );

    // Direct update as tcktr_app owner: RLS permits the row, trigger rejects.
    const direct = await failureOf(
      runAsApp(ws.staffId, async (client) => {
        await client.query(
          "update public.organizations set storage_used_bytes = 123 where id = $1",
          [ws.orgId],
        );
      }),
    );
    expect(sqlState(direct)).toBe("42501");
    expect(await quotaOf(ws.orgId)).toBe(0);

    // Direct update as postgres with non-null claims also rejected.
    await expect(
      withClaims(ws.staffId, async (client) => {
        await client.query(
          "update public.organizations set storage_used_bytes = 123 where id = $1",
          [ws.orgId],
        );
      }),
    ).rejects.toMatchObject({ code: "42501" });

    // Trusted null-claims path (fixtures/migrations) is allowed.
    await postgres.query(
      "update public.organizations set storage_used_bytes = 5 where id = $1",
      [ws.orgId],
    );
    expect(await quotaOf(ws.orgId)).toBe(5);
    await postgres.query(
      "update public.organizations set storage_used_bytes = 0 where id = $1",
      [ws.orgId],
    );

    // Nested update from P-16 insertion works under non-null claims (depth >= 2).
    let attachmentId = "";
    await withClaims(ws.customerId, async (client) => {
      const nestedId = randomUUID();
      const inserted = await client.query<{ id: string }>(
        `insert into public.message_attachments
           (id, organization_id, uploaded_by, storage_path, original_filename,
            content_type, size_bytes, status)
         values ($1, $2, $3, $4, 'nested.txt', 'text/plain', 42, 'pending')
         returning id`,
        [nestedId, ws.orgId, ws.customerId, nestedId],
      );
      attachmentId = inserted.rows[0].id;
    });
    expect(attachmentId).not.toBe("");
    expect(await quotaOf(ws.orgId)).toBe(42);
  });
});

describe("attachment helper functions", () => {
  it("P-6 returns visibility results and false for non-UUID or non-available names", async () => {
    const ws = await seedWorkspace();
    const publicId = await seedBoundAttachment(ws, {
      messageId: ws.publicMessageId,
      uploadedBy: ws.customerId,
    });
    const internalId = await seedBoundAttachment(ws, {
      messageId: ws.internalMessageId,
      uploadedBy: ws.staffId,
    });
    const pendingId = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 5,
    });
    const expiredId = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 5,
    });
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [expiredId],
    );
    const otherOrg = await seedWorkspace();
    const otherOrgPublicId = await seedBoundAttachment(otherOrg, {
      messageId: otherOrg.publicMessageId,
      uploadedBy: otherOrg.customerId,
    });

    const check = async (sub: string | null, name: string) => {
      const client = new pg.Client({ connectionString: directDatabaseUrl });
      await client.connect();
      try {
        await client.query("begin");
        if (sub) await setClaims(client, sub);
        const result = await client.query<{ allowed: boolean }>(
          "select private.can_access_attachment($1) as allowed",
          [name],
        );
        await client.query("commit");
        return result.rows[0].allowed;
      } finally {
        await client.end();
      }
    };

    expect(await check(ws.customerId, publicId)).toBe(true);
    expect(await check(ws.staffId, publicId)).toBe(true);
    expect(await check(ws.otherCustomerId, publicId)).toBe(false);

    expect(await check(ws.staffId, internalId)).toBe(true);
    expect(await check(ws.customerId, internalId)).toBe(false);

    expect(await check(ws.customerId, pendingId)).toBe(false);
    expect(await check(ws.customerId, expiredId)).toBe(false);
    expect(await check(ws.customerId, otherOrgPublicId)).toBe(false);
    expect(await check(ws.staffId, otherOrgPublicId)).toBe(false);
    expect(await check(ws.customerId, randomUUID())).toBe(false);
    expect(await check(ws.customerId, "not-a-uuid")).toBe(false);
    expect(await check(null, "not-a-uuid")).toBe(false);
  });

  it("P-18 allows only the caller's fresh pending path within reserved size/MIME and false for non-UUID", async () => {
    const ws = await seedWorkspace();
    const fresh = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 5,
    });
    const stale = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 5,
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });
    const available = await seedBoundAttachment(ws);
    const expired = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 5,
    });
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [expired],
    );

    const check = async (
      sub: string,
      name: string,
      sizeBytes: number | null = null,
      contentType: string | null = null,
    ) => {
      const client = new pg.Client({ connectionString: directDatabaseUrl });
      await client.connect();
      try {
        await client.query("begin");
        await setClaims(client, sub);
        const result = await client.query<{ allowed: boolean }>(
          "select private.can_upload_attachment($1, $2, $3) as allowed",
          [name, sizeBytes, contentType],
        );
        await client.query("commit");
        return result.rows[0].allowed;
      } finally {
        await client.end();
      }
    };

    expect(await check(ws.customerId, fresh)).toBe(true);
    expect(await check(ws.customerId, fresh, 5, "text/plain")).toBe(true);
    expect(
      await check(ws.customerId, fresh, 5, "text/plain; charset=utf-8"),
    ).toBe(true);
    expect(await check(ws.customerId, fresh, 6, "text/plain")).toBe(false);
    expect(await check(ws.customerId, fresh, 5, "image/png")).toBe(false);
    expect(await check(ws.otherCustomerId, fresh)).toBe(false);
    expect(await check(ws.customerId, stale)).toBe(false);
    expect(await check(ws.customerId, available)).toBe(false);
    expect(await check(ws.customerId, expired)).toBe(false);
    expect(await check(ws.customerId, "not-a-uuid")).toBe(false);
    expect(await check(ws.customerId, randomUUID())).toBe(false);

    await postgres.query(
      "update public.memberships set status = 'suspended' where organization_id = $1 and user_id = $2",
      [ws.orgId, ws.customerId],
    );
    expect(await check(ws.customerId, fresh)).toBe(false);
  });

  it("expires stale pending rows and reclaims idempotently with quota release", async () => {
    const ws = await seedWorkspace();
    const staleA = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 12,
      createdAt: new Date(Date.now() - 26 * 60 * 60 * 1000),
    });
    const staleB = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 13,
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });
    const fresh = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 7,
    });

    const expired = await postgres.query<{
      storage_path: string;
      size_bytes: string;
    }>(
      "select storage_path, size_bytes from private.expire_pending_attachments()",
    );
    expect(expired.rows.map((row) => row.storage_path).sort()).toEqual(
      [staleA, staleB].sort(),
    );
    expect(await quotaOf(ws.orgId)).toBe(32);

    const statuses = await postgres.query<{ id: string; status: string }>(
      "select id, status from public.message_attachments where organization_id = $1",
      [ws.orgId],
    );
    const byId = new Map(statuses.rows.map((row) => [row.id, row.status]));
    expect(byId.get(staleA)).toBe("expired");
    expect(byId.get(staleB)).toBe("expired");
    expect(byId.get(fresh)).toBe("pending");

    const first = await postgres.query<{ reclaimed: boolean }>(
      "select private.reclaim_expired_attachment($1) as reclaimed",
      [staleA],
    );
    expect(first.rows[0].reclaimed).toBe(true);
    expect(await quotaOf(ws.orgId)).toBe(20);

    const second = await postgres.query<{ reclaimed: boolean }>(
      "select private.reclaim_expired_attachment($1) as reclaimed",
      [staleA],
    );
    expect(second.rows[0].reclaimed).toBe(false);
    expect(await quotaOf(ws.orgId)).toBe(20);

    const missing = await postgres.query<{ reclaimed: boolean }>(
      "select private.reclaim_expired_attachment($1) as reclaimed",
      [randomUUID()],
    );
    expect(missing.rows[0].reclaimed).toBe(false);
  });

  it("keeps tcktr_app without DELETE on message_attachments", async () => {
    const ws = await seedWorkspace();
    const id = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 5,
    });
    const error = await failureOf(
      runAsApp(ws.customerId, async (client) => {
        await client.query(
          "delete from public.message_attachments where id = $1",
          [id],
        );
      }),
    );
    expect(sqlState(error)).toBe("42501");
  });

  it("reserves quota atomically across two concurrent connections", async () => {
    const ws = await seedWorkspace();
    await postgres.query(
      "update public.organizations set storage_used_bytes = $2 where id = $1",
      [ws.orgId, QUOTA - 1000],
    );

    const first = new pg.Client({
      connectionString: databaseUrl,
      application_name: "s08-p2-race-winner",
    });
    const second = new pg.Client({
      connectionString: databaseUrl,
      application_name: "s08-p2-race-loser",
    });
    await first.connect();
    await second.connect();
    try {
      await first.query("begin");
      await first.query("set local role tcktr_app");
      await setClaims(first, ws.customerId);
      const firstId = randomUUID();
      await first.query(
        `insert into public.message_attachments
           (id, organization_id, uploaded_by, storage_path, original_filename,
            content_type, size_bytes, status)
         values ($1, $2, $3, $4, 'race-a.txt', 'text/plain', 600, 'pending')`,
        [firstId, ws.orgId, ws.customerId, firstId],
      );

      await second.query("begin");
      await second.query("set local role tcktr_app");
      await setClaims(second, ws.customerId);
      const secondId = randomUUID();
      const secondInsert = failureOf(
        second.query(
          `insert into public.message_attachments
             (id, organization_id, uploaded_by, storage_path, original_filename,
              content_type, size_bytes, status)
           values ($1, $2, $3, $4, 'race-b.txt', 'text/plain', 600, 'pending')`,
          [secondId, ws.orgId, ws.customerId, secondId],
        ),
      );

      // Wait until the second connection is blocked on the organization row lock.
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const waiting = await postgres.query<{ waiting: boolean }>(
          `select exists (
             select 1 from pg_stat_activity
              where application_name = 's08-p2-race-loser'
                and wait_event_type = 'Lock'
           ) as waiting`,
        );
        if (waiting.rows[0].waiting) break;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }

      await first.query("commit");
      const loserError = await secondInsert;
      expect(sqlState(loserError)).toBe("53000");
      await second.query("rollback");
    } finally {
      await first.query("rollback").catch(() => undefined);
      await second.query("rollback").catch(() => undefined);
      await first.end();
      await second.end();
    }

    expect(await quotaOf(ws.orgId)).toBe(QUOTA - 400);
  });

  it("installs the private bucket and exact Branch B storage policies", async () => {
    const bucket = await postgres.query<{
      id: string;
      name: string;
      public: boolean;
      file_size_limit: string;
      allowed_mime_types: string[];
    }>(
      "select id, name, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'attachments'",
    );
    expect(bucket.rows).toHaveLength(1);
    expect(bucket.rows[0]).toMatchObject({
      id: "attachments",
      name: "attachments",
      public: false,
    });
    expect(Number(bucket.rows[0].file_size_limit)).toBe(MAX_FILE);
    expect([...bucket.rows[0].allowed_mime_types].sort()).toEqual(
      [
        "application/pdf",
        "image/gif",
        "image/jpeg",
        "image/png",
        "image/webp",
        "text/csv",
        "text/markdown",
        "text/plain",
      ].sort(),
    );

    const policies = await postgres.query<{
      policyname: string;
      cmd: string;
      roles: string;
    }>(
      `select policyname, cmd, roles::text as roles from pg_policies
        where schemaname = 'storage' and tablename = 'objects'
        order by policyname`,
    );
    expect(
      policies.rows.map((policy) => [policy.policyname, policy.cmd]),
    ).toEqual([
      ["storage_attachments_insert", "INSERT"],
      ["storage_attachments_select", "SELECT"],
    ]);
    for (const policy of policies.rows) {
      expect(policy.roles).toBe("{authenticated}");
    }

    const functions = await postgres.query<{ name: string }>(
      `select p.proname as name
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private'
          and p.proname in (
            'attachment_orphan_paths', 'can_access_attachment',
            'can_upload_attachment', 'enforce_attachment_lifecycle',
            'expire_pending_attachments',
            'protect_organization_storage_used_bytes',
            'reclaim_expired_attachment'
          )
        order by p.proname`,
    );
    expect(functions.rows.map((row) => row.name)).toEqual([
      "attachment_orphan_paths",
      "can_access_attachment",
      "can_upload_attachment",
      "enforce_attachment_lifecycle",
      "expire_pending_attachments",
      "protect_organization_storage_used_bytes",
      "reclaim_expired_attachment",
    ]);

    const triggers = await postgres.query<{ name: string }>(
      `select tgname as name
         from pg_trigger
        where not tgisinternal
          and tgname in (
            'message_attachments_enforce_lifecycle',
            'organizations_protect_storage_used_bytes'
          )
        order by tgname`,
    );
    expect(triggers.rows.map((row) => row.name)).toEqual([
      "message_attachments_enforce_lifecycle",
      "organizations_protect_storage_used_bytes",
    ]);

    const authenticatedGrants = await postgres.query<{
      routine_name: string;
    }>(
      `select routine_name
         from information_schema.routine_privileges
        where routine_schema = 'private'
          and grantee = 'authenticated'
          and privilege_type = 'EXECUTE'
        order by routine_name`,
    );
    expect(authenticatedGrants.rows.map((row) => row.routine_name)).toEqual([
      "can_access_attachment",
      "can_upload_attachment",
    ]);
  });
});
