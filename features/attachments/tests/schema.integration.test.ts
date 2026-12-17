import { readFileSync } from "node:fs";
import pg from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import {
  claimsFor,
  errorConstraint,
  errorMessage,
  failureOf,
  insertPendingAttachment,
  quotaOf,
  runConcurrentQuotaRace,
  setClaims,
  sqlState,
  waitForApplicationLock,
} from "../../../tests/support/attachments";
import { requiredEnv } from "../../../tests/support/env";
import {
  createIntegrationRun,
  type IntegrationRun,
} from "../../../tests/support/integration-run";
import {
  reapAttachments,
  removeAttachmentUpload,
  verifyAttachmentUpload,
} from "../mutations";

const databaseUrl = requiredEnv("DATABASE_URL");
const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");

const MAX_FILE = 10_485_760;
const MAX_MESSAGE = 26_214_400;
const QUOTA = 524_288_000;

// One run per test: each test seeds its own workspace(s) and afterEach
// deletes exactly that run's rows, auth-free profiles and storage objects.
let run: IntegrationRun;
let postgres: pg.Client;

type Workspace = {
  orgId: string;
  customerId: string;
  otherCustomerId: string;
  staffId: string;
  ticketId: string;
  publicMessageId: string;
  internalMessageId: string;
};

// Runs statements with JWT claims bound, so RLS does not mask the trigger's
// own actor checks. In app mode the tcktr_app role is set before the claims.
async function withClaimedClient(
  options: { connectionString: string; appRole?: boolean },
  sub: string,
  fn: (client: pg.Client) => Promise<void>,
): Promise<void> {
  const client = new pg.Client({ connectionString: options.connectionString });
  await client.connect();
  try {
    await client.query("begin");
    if (options.appRole) {
      await client.query("set local role tcktr_app");
    }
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

// Runs statements as postgres with JWT claims bound, so RLS does not mask the
// trigger's own actor checks.
async function withClaims(
  sub: string,
  fn: (client: pg.Client) => Promise<void>,
): Promise<void> {
  return withClaimedClient({ connectionString: directDatabaseUrl }, sub, fn);
}

async function runAsApp(
  sub: string,
  fn: (client: pg.Client) => Promise<void>,
): Promise<void> {
  return withClaimedClient(
    { connectionString: databaseUrl, appRole: true },
    sub,
    fn,
  );
}

// Runs a transaction as the trusted null-claims reaper role on an existing
// client so concurrency and lock tests can control transaction boundaries.
async function withAppNullClaims(
  client: pg.Client,
  fn: (client: pg.Client) => Promise<void>,
): Promise<void> {
  await client.query("begin");
  try {
    await client.query("set local role tcktr_app");
    await client.query(
      "select set_config('request.jwt.claims', '{}', true), set_config('request.jwt.claim.sub', '', true)",
    );
    await fn(client);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  }
}

// Calls a private attachment helper on a fresh client per call. A null sub
// (P-6 only) skips the claims, matching the original local helpers.
async function callAttachmentHelper(
  sql: string,
  params: unknown[],
  sub: string | null,
): Promise<boolean> {
  const client = new pg.Client({ connectionString: directDatabaseUrl });
  await client.connect();
  try {
    await client.query("begin");
    if (sub) await setClaims(client, sub);
    const result = await client.query<{ allowed: boolean }>(sql, params);
    await client.query("commit");
    return result.rows[0].allowed;
  } finally {
    await client.end();
  }
}

async function seedWorkspace(): Promise<Workspace> {
  const orgId = run.uuid();
  const customerId = run.uuid();
  const otherCustomerId = run.uuid();
  const staffId = run.uuid();
  const slug = run.slug("workspace");
  run.trackOrganization(orgId);
  run.trackProfile(customerId);
  run.trackProfile(otherCustomerId);
  run.trackProfile(staffId);
  run.track("organization_slugs", slug);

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
  const membershipIds = [run.uuid(), run.uuid(), run.uuid()];
  for (const membershipId of membershipIds) {
    run.track("memberships", membershipId);
  }
  await postgres.query(
    `insert into public.memberships (id, organization_id, user_id, role, status) values
       ($5, $1, $2, 'customer', 'active'),
       ($6, $1, $3, 'customer', 'active'),
       ($7, $1, $4, 'owner', 'active')`,
    [
      orgId,
      customerId,
      otherCustomerId,
      staffId,
      membershipIds[0],
      membershipIds[1],
      membershipIds[2],
    ],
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
  run.track("tickets", ticketId);
  run.track("messages", publicMessage.rows[0].id);
  run.track("messages", internalMessage.rows[0].id);
  return {
    orgId,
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
  const insertedId = await insertPendingAttachment(client, {
    id: input.id ?? run.uuid(),
    organizationId: input.orgId,
    uploadedBy: input.uploadedBy,
    filename: input.filename ?? "file.txt",
    contentType: input.contentType ?? "text/plain",
    sizeBytes: input.sizeBytes ?? 100,
    createdAt: input.createdAt ?? new Date(),
  });
  // storage_path equals the row id by schema invariant, so the same value
  // covers both the tracked row and its storage object at cleanup.
  run.track("message_attachments", insertedId);
  run.trackAttachmentPath(insertedId);
  return insertedId;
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
  const label = run.uuid().slice(0, 8);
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
    await waitForApplicationLock(
      postgres,
      `s08-bind-race-b-${label}`,
      () => settled,
    );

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

async function applyMigrationFile(
  path: string,
  client: pg.Client = postgres,
): Promise<void> {
  const migrationSql = readFileSync(path, "utf8");
  const statements = migrationSql
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
  for (const statement of statements) {
    await client.query(statement);
  }
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

beforeEach(() => {
  run = createIntegrationRun("s08-schema");
});

afterEach(async () => {
  await run.cleanup({ db: postgres });
});

afterAll(async () => {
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
    expect(await quotaOf(postgres, ws.orgId)).toBe(100);
    expect(await quotaOf(postgres, ws.orgId)).toBe(await heldBytes(ws.orgId));

    // Shrink while pending releases only the delta.
    await postgres.query(
      "update public.message_attachments set size_bytes = 40 where id = $1",
      [first],
    );
    expect(await quotaOf(postgres, ws.orgId)).toBe(40);

    // Verify (same size) is a quota no-op.
    await verifyPending(first);
    expect(await quotaOf(postgres, ws.orgId)).toBe(40);

    // Bind makes it available with no quota delta.
    await bindToMessage(first, ws.publicMessageId);
    expect(await quotaOf(postgres, ws.orgId)).toBe(40);

    // A second pending reservation and expiry keep quota held until reclaim.
    const second = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 50,
    });
    expect(await quotaOf(postgres, ws.orgId)).toBe(90);
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [second],
    );
    expect(await quotaOf(postgres, ws.orgId)).toBe(90);
    expect(await heldBytes(ws.orgId)).toBe(90);

    await postgres.query(
      "update public.message_attachments set status = 'reclaimed' where id = $1",
      [second],
    );
    expect(await quotaOf(postgres, ws.orgId)).toBe(40);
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

    // Replay inside one transaction on this client: the drift, the fix
    // migration's CREATE OR REPLACE and its global quota UPDATE are all
    // rolled back together, so the shared schema other workers see never
    // changes and no restore migration is needed afterwards. Assertions
    // read through the same client, so they see the uncommitted state.
    await postgres.query("begin");
    try {
      // Trusted null-claims path simulates pre-migration quota drift.
      await postgres.query(
        "update public.organizations set storage_used_bytes = 1234 where id = $1",
        [ws.orgId],
      );
      expect(await quotaOf(postgres, ws.orgId)).toBe(1234);

      for (let pass = 0; pass < 2; pass += 1) {
        await applyMigrationFile(
          "drizzle/migrations/20261215200000_attachment_lifecycle_fix/migration.sql",
          postgres,
        );
        expect(await quotaOf(postgres, ws.orgId)).toBe(80);
        expect(await quotaOf(postgres, ws.orgId)).toBe(
          await heldBytes(ws.orgId),
        );
      }
    } finally {
      await postgres.query("rollback").catch(() => undefined);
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
    expect(await quotaOf(postgres, ws.orgId)).toBe(QUOTA - 10);

    // Exact remaining quota succeeds.
    await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
    });
    expect(await quotaOf(postgres, ws.orgId)).toBe(QUOTA);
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
    expect(await quotaOf(postgres, ws.orgId)).toBe(60);

    const grow = await failureOf(
      postgres.query(
        "update public.message_attachments set size_bytes = 61 where id = $1",
        [id],
      ),
    );
    expect(sqlState(grow)).toBe("23514");
    expect(await quotaOf(postgres, ws.orgId)).toBe(60);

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
      id: run.uuid(),
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
    };
    const attempt = (sql: string, params: unknown[]) =>
      failureOf(postgres.query(sql, params));

    const insert = `insert into public.message_attachments
      (id, organization_id, uploaded_by, storage_path, original_filename,
       content_type, size_bytes, status, message_id, verified_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`;

    const valid = {
      id: base.id,
      organizationId: base.orgId,
      uploadedBy: base.uploadedBy,
      storagePath: base.id,
      filename: "a.txt",
      contentType: "text/plain",
      sizeBytes: 10,
      status: "pending",
      messageId: null as string | null,
      verifiedAt: null as Date | null,
    };
    const cases = [
      {
        name: "available status on insert",
        overrides: {
          status: "available",
          messageId: ws.publicMessageId,
          verifiedAt: new Date(),
        },
      },
      {
        name: "storage_path differs from id",
        overrides: { storagePath: "not-the-id" },
      },
      {
        name: "verified_at set on insert",
        overrides: { verifiedAt: new Date() },
      },
      { name: "blank filename", overrides: { filename: "   " } },
      { name: "overlong filename", overrides: { filename: "a".repeat(256) } },
      {
        name: "disallowed content type",
        overrides: { contentType: "application/zip" },
      },
      { name: "zero size", overrides: { sizeBytes: 0 } },
      { name: "size over cap", overrides: { sizeBytes: MAX_FILE + 1 } },
    ];
    for (const { name, overrides } of cases) {
      const row = { ...valid, ...overrides };
      const error = await attempt(insert, [
        row.id,
        row.organizationId,
        row.uploadedBy,
        row.storagePath,
        row.filename,
        row.contentType,
        row.sizeBytes,
        row.status,
        row.messageId,
        row.verifiedAt,
      ]);
      expect(sqlState(error), name).toBe("23514");
    }
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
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
        [id, run.uuid()],
      ],
      [
        "update public.message_attachments set organization_id = $2 where id = $1",
        [id, run.uuid()],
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
    expect(await quotaOf(postgres, ws.orgId)).toBe(20);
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
    run.track("messages", otherMessage.rows[0].id);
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
    run.track("messages", countMessageId);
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
    run.track("messages", sizeMessageId);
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
    run.track("messages", fitsMessage.rows[0].id);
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
    expect(await quotaOf(postgres, ws.orgId)).toBe(120);
  });
});

describe("reaper and concurrent lifecycle paths", () => {
  it("holds quota on a simulated delete failure and releases once on later success", async () => {
    const ws = await seedWorkspace();
    const oldId = run.uuid();
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status, created_at)
       values ($1, $2, $3, $4, 'old.txt', 'text/plain', 30, 'pending',
               now() - interval '25 hours')`,
      [oldId, ws.orgId, ws.customerId, oldId],
    );
    run.track("message_attachments", oldId);
    run.trackAttachmentPath(oldId);

    // The reaper is global, so assert per-path/per-org instead of totals:
    // this row's path was attempted, its status and org quota moved.
    const failedPaths: string[] = [];
    const failed = await reapAttachments({
      deleteObject: async (path) => {
        failedPaths.push(path);
        throw new Error("simulated delete failure");
      },
    });
    expect(failedPaths).toContain(oldId);
    expect(failed.reclaimed).toBe(0);
    expect(failed.failed).toBeGreaterThanOrEqual(1);
    expect(failed.attempted).toBe(failed.failed);
    const statusAfterFailure = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = $1",
      [oldId],
    );
    expect(statusAfterFailure.rows[0].status).toBe("expired");
    expect(await quotaOf(postgres, ws.orgId)).toBe(30);

    const succeededPaths: string[] = [];
    const succeeded = await reapAttachments({
      deleteObject: async (path) => {
        succeededPaths.push(path);
      },
    });
    expect(succeededPaths).toContain(oldId);
    expect(succeeded.failed).toBe(0);
    expect(succeeded.reclaimed).toBeGreaterThanOrEqual(1);
    const statusAfterSuccess = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = $1",
      [oldId],
    );
    expect(statusAfterSuccess.rows[0].status).toBe("reclaimed");
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });

  it("handles concurrent reapers idempotently without double release", async () => {
    const ws = await seedWorkspace();
    const oldId = run.uuid();
    await postgres.query(
      `insert into public.message_attachments
         (id, organization_id, uploaded_by, storage_path, original_filename,
          content_type, size_bytes, status, created_at)
       values ($1, $2, $3, $4, 'old.txt', 'text/plain', 40, 'pending',
               now() - interval '25 hours')`,
      [oldId, ws.orgId, ws.customerId, oldId],
    );
    run.track("message_attachments", oldId);
    run.trackAttachmentPath(oldId);

    // Per-path/per-org form of the old exact totals: both reapers ran
    // this path without failure, and the org quota below proves the
    // single release was not doubled.
    const attemptedPaths: string[] = [];
    const recordDelete = async (path: string) => {
      attemptedPaths.push(path);
    };
    const [first, second] = await Promise.all([
      reapAttachments({ deleteObject: recordDelete }),
      reapAttachments({ deleteObject: recordDelete }),
    ]);
    expect(attemptedPaths).toContain(oldId);
    expect(first.failed).toBe(0);
    expect(second.failed).toBe(0);
    expect(first.reclaimed + second.reclaimed).toBeGreaterThanOrEqual(1);
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
    const row = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = $1",
      [oldId],
    );
    expect(row.rows[0].status).toBe("reclaimed");
  });

  it("claims expired rows exclusively across two concurrent expire calls", async () => {
    const ws = await seedWorkspace();
    const seeded: string[] = [];
    for (let index = 0; index < 8; index += 1) {
      seeded.push(
        await insertPending({
          orgId: ws.orgId,
          uploadedBy: ws.customerId,
          sizeBytes: 5,
          createdAt: new Date(Date.now() - (26 - index) * 60 * 60 * 1000),
        }),
      );
    }

    const first = new pg.Client({ connectionString: databaseUrl });
    const second = new pg.Client({ connectionString: databaseUrl });
    await first.connect();
    await second.connect();
    const claim = async (client: pg.Client): Promise<string[]> => {
      let paths: string[] = [];
      await withAppNullClaims(client, async (tx) => {
        const result = await tx.query<{ storage_path: string }>(
          "select storage_path from private.expire_pending_attachments(4)",
        );
        paths = result.rows.map((row) => row.storage_path);
      });
      return paths;
    };
    try {
      const [firstPaths, secondPaths] = await Promise.all([
        claim(first),
        claim(second),
      ]);
      expect(firstPaths.filter((path) => secondPaths.includes(path))).toEqual(
        [],
      );
      const all = [...firstPaths, ...secondPaths];
      expect(new Set(all).size).toBe(all.length);
      expect(all.length).toBeGreaterThan(0);
      for (const path of all) {
        expect(seeded).toContain(path);
        const row = await postgres.query<{
          status: string;
          reap_attempts: number;
          lease_active: boolean;
        }>(
          `select status, reap_attempts, reap_claimed_at > now() as lease_active
             from public.message_attachments
            where storage_path = $1`,
          [path],
        );
        expect(row.rows[0]).toEqual({
          status: "expired",
          reap_attempts: 1,
          lease_active: true,
        });
      }
    } finally {
      await first.end();
      await second.end();
    }
  });

  it("skips rows locked by another transaction when claiming", async () => {
    const ws = await seedWorkspace();
    const older = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 5,
      createdAt: new Date(Date.now() - 26 * 60 * 60 * 1000),
    });
    const newer = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 6,
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id in ($1, $2)",
      [older, newer],
    );

    const locker = new pg.Client({ connectionString: directDatabaseUrl });
    const app = new pg.Client({ connectionString: databaseUrl });
    await locker.connect();
    await app.connect();
    try {
      await locker.query("begin");
      await locker.query(
        "select id from public.message_attachments where id = $1 for update",
        [older],
      );

      let firstPaths: string[] = [];
      await withAppNullClaims(app, async (tx) => {
        const result = await tx.query<{ storage_path: string }>(
          "select storage_path from private.expire_pending_attachments(1)",
        );
        firstPaths = result.rows.map((row) => row.storage_path);
      });
      expect(firstPaths).toEqual([newer]);

      await locker.query("rollback");
      let secondPaths: string[] = [];
      await withAppNullClaims(app, async (tx) => {
        const result = await tx.query<{ storage_path: string }>(
          "select storage_path from private.expire_pending_attachments(1)",
        );
        secondPaths = result.rows.map((row) => row.storage_path);
      });
      expect(secondPaths).toEqual([older]);
    } finally {
      await locker.query("rollback").catch(() => undefined);
      await locker.end();
      await app.end();
    }
  });

  it("failed delete releases the claim so newer expired rows are claimed first", async () => {
    const ws = await seedWorkspace();
    const older = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
      createdAt: new Date(Date.now() - 26 * 60 * 60 * 1000),
    });
    const newer = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 15,
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });

    const failedPaths: string[] = [];
    const failed = await reapAttachments(
      {
        deleteObject: async (path) => {
          failedPaths.push(path);
          if (path === older) {
            throw new Error("simulated delete failure");
          }
        },
      },
      { limit: 1, maxBatches: 1 },
    );
    expect(failedPaths).toEqual([older]);
    expect(failed).toEqual({ attempted: 1, reclaimed: 0, failed: 1 });
    const olderAfterFailure = await postgres.query<{
      status: string;
      reap_attempts: number;
      reap_claimed_at: Date | null;
    }>(
      `select status, reap_attempts, reap_claimed_at
         from public.message_attachments
        where id = $1`,
      [older],
    );
    expect(olderAfterFailure.rows[0]).toEqual({
      status: "expired",
      reap_attempts: 1,
      reap_claimed_at: null,
    });
    expect(await quotaOf(postgres, ws.orgId)).toBe(25);

    const successPaths: string[] = [];
    const next = await reapAttachments(
      {
        deleteObject: async (path) => {
          successPaths.push(path);
        },
      },
      { limit: 1, maxBatches: 1 },
    );
    expect(successPaths).toEqual([newer]);
    expect(next).toEqual({ attempted: 1, reclaimed: 1, failed: 0 });
    expect(await quotaOf(postgres, ws.orgId)).toBe(10);
    const olderStillHeld = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = $1",
      [older],
    );
    expect(olderStillHeld.rows[0]?.status).toBe("expired");
    const newerReclaimed = await postgres.query<{ status: string }>(
      "select status from public.message_attachments where id = $1",
      [newer],
    );
    expect(newerReclaimed.rows[0]?.status).toBe("reclaimed");

    const retryPaths: string[] = [];
    const retry = await reapAttachments(
      {
        deleteObject: async (path) => {
          retryPaths.push(path);
        },
      },
      { limit: 1, maxBatches: 1 },
    );
    expect(retryPaths).toEqual([older]);
    expect(retry).toEqual({ attempted: 1, reclaimed: 1, failed: 0 });
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
  });

  it("guards expired bookkeeping from claimed callers and trusts null claims", async () => {
    const ws = await seedWorkspace();
    const id = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
    });
    await postgres.query(
      "update public.message_attachments set status = 'expired' where id = $1",
      [id],
    );

    for (const assignment of ["reap_attempts = 1", "reap_claimed_at = now()"]) {
      const error = await failureOf(
        runAsApp(ws.customerId, async (client) => {
          await client.query(
            `update public.message_attachments set ${assignment} where id = $1`,
            [id],
          );
        }),
      );
      expect(sqlState(error), assignment).toBe("23514");
    }

    const releaseError = await failureOf(
      runAsApp(ws.customerId, async (client) => {
        await client.query(
          "select private.release_expired_attachment_claim($1)",
          [id],
        );
      }),
    );
    expect(sqlState(releaseError)).toBe("42501");

    for (const column of ["reap_attempts", "reap_claimed_at"]) {
      const insertId = run.uuid();
      const value =
        column === "reap_attempts" ? "1" : "now() + interval '5 minutes'";
      const error = await failureOf(
        postgres.query(
          `insert into public.message_attachments
             (id, organization_id, uploaded_by, storage_path, original_filename,
              content_type, size_bytes, status, ${column})
           values ($1, $2, $3, $4, 'bad.txt', 'text/plain', 5, 'pending', ${value})`,
          [insertId, ws.orgId, ws.customerId, insertId],
        ),
      );
      expect(sqlState(error), column).toBe("23514");
    }
    expect(await quotaOf(postgres, ws.orgId)).toBe(10);

    await postgres.query(
      `update public.message_attachments
          set reap_attempts = 1,
              reap_claimed_at = now() + interval '5 minutes'
        where id = $1`,
      [id],
    );
    const trusted = await postgres.query<{
      status: string;
      reap_attempts: number;
      lease_active: boolean;
    }>(
      `select status, reap_attempts, reap_claimed_at > now() as lease_active
         from public.message_attachments
        where id = $1`,
      [id],
    );
    expect(trusted.rows[0]).toEqual({
      status: "expired",
      reap_attempts: 1,
      lease_active: true,
    });
    expect(await quotaOf(postgres, ws.orgId)).toBe(10);

    const released = await postgres.query<{ released: boolean }>(
      "select private.release_expired_attachment_claim($1) as released",
      [id],
    );
    expect(released.rows[0]?.released).toBe(true);
    const afterRelease = await postgres.query<{
      reap_attempts: number;
      reap_claimed_at: Date | null;
    }>(
      `select reap_attempts, reap_claimed_at
         from public.message_attachments
        where id = $1`,
      [id],
    );
    expect(afterRelease.rows[0]).toEqual({
      reap_attempts: 1,
      reap_claimed_at: null,
    });
  });

  it("recovers an expired lease after a crashed claim", async () => {
    const ws = await seedWorkspace();
    const id = await insertPending({
      orgId: ws.orgId,
      uploadedBy: ws.customerId,
      sizeBytes: 10,
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });

    const firstClaim = await postgres.query<{ storage_path: string }>(
      "select storage_path from private.expire_pending_attachments(1)",
    );
    expect(firstClaim.rows.map((row) => row.storage_path)).toEqual([id]);
    const secondClaim = await postgres.query<{ storage_path: string }>(
      "select storage_path from private.expire_pending_attachments(1)",
    );
    expect(secondClaim.rows).toEqual([]);

    await postgres.query(
      `update public.message_attachments
          set reap_claimed_at = now() - interval '6 minutes'
        where id = $1`,
      [id],
    );
    const reaped = await reapAttachments(
      { deleteObject: async () => undefined },
      { limit: 1, maxBatches: 1 },
    );
    expect(reaped).toEqual({ attempted: 1, reclaimed: 1, failed: 0 });
    const row = await postgres.query<{
      status: string;
      reap_attempts: number;
    }>(
      "select status, reap_attempts from public.message_attachments where id = $1",
      [id],
    );
    expect(row.rows[0]).toEqual({ status: "reclaimed", reap_attempts: 2 });
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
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
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);

    releaseInspect();
    await expect(verifyPromise).rejects.toBeInstanceOf(Error);
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);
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
    run.track("messages", messageId);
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
    expect(await quotaOf(postgres, ws.orgId)).toBe(await heldBytes(ws.orgId));
  });

  it("serializes concurrent binds at the total-size boundary so only one of two passes", async () => {
    const ws = await seedWorkspace();
    const message = await postgres.query<{ id: string }>(
      `insert into public.messages (organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, 'public', 'Size race message') returning id`,
      [ws.orgId, ws.ticketId, ws.customerId],
    );
    const messageId = message.rows[0].id;
    run.track("messages", messageId);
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
    expect(await quotaOf(postgres, ws.orgId)).toBe(await heldBytes(ws.orgId));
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
    expect(await quotaOf(postgres, ws.orgId)).toBe(0);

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
    expect(await quotaOf(postgres, ws.orgId)).toBe(5);
    await postgres.query(
      "update public.organizations set storage_used_bytes = 0 where id = $1",
      [ws.orgId],
    );

    // Nested update from P-16 insertion works under non-null claims (depth >= 2).
    let attachmentId = "";
    await withClaims(ws.customerId, async (client) => {
      const nestedId = run.uuid();
      const inserted = await client.query<{ id: string }>(
        `insert into public.message_attachments
           (id, organization_id, uploaded_by, storage_path, original_filename,
            content_type, size_bytes, status)
         values ($1, $2, $3, $4, 'nested.txt', 'text/plain', 42, 'pending')
         returning id`,
        [nestedId, ws.orgId, ws.customerId, nestedId],
      );
      attachmentId = inserted.rows[0].id;
      run.track("message_attachments", attachmentId);
      run.trackAttachmentPath(attachmentId);
    });
    expect(attachmentId).not.toBe("");
    expect(await quotaOf(postgres, ws.orgId)).toBe(42);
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

    const check = (sub: string | null, name: string) =>
      callAttachmentHelper(
        "select private.can_access_attachment($1) as allowed",
        [name],
        sub,
      );

    expect(await check(ws.customerId, publicId)).toBe(true);
    expect(await check(ws.staffId, publicId)).toBe(true);
    expect(await check(ws.otherCustomerId, publicId)).toBe(false);

    expect(await check(ws.staffId, internalId)).toBe(true);
    expect(await check(ws.customerId, internalId)).toBe(false);

    expect(await check(ws.customerId, pendingId)).toBe(false);
    expect(await check(ws.customerId, expiredId)).toBe(false);
    expect(await check(ws.customerId, otherOrgPublicId)).toBe(false);
    expect(await check(ws.staffId, otherOrgPublicId)).toBe(false);
    expect(await check(ws.customerId, run.uuid())).toBe(false);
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

    const check = (
      sub: string,
      name: string,
      sizeBytes: number | null = null,
      contentType: string | null = null,
    ) =>
      callAttachmentHelper(
        "select private.can_upload_attachment($1, $2, $3) as allowed",
        [name, sizeBytes, contentType],
        sub,
      );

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
    expect(await check(ws.customerId, run.uuid())).toBe(false);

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
    // expire_pending_attachments is global, so assert per-path: both
    // stale paths expired, this org's fresh path did not (status and
    // quota for the org are asserted below).
    const expiredPaths = expired.rows.map((row) => row.storage_path);
    expect(expiredPaths).toEqual(expect.arrayContaining([staleA, staleB]));
    expect(expiredPaths).not.toContain(fresh);
    expect(await quotaOf(postgres, ws.orgId)).toBe(32);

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
    expect(await quotaOf(postgres, ws.orgId)).toBe(20);

    const second = await postgres.query<{ reclaimed: boolean }>(
      "select private.reclaim_expired_attachment($1) as reclaimed",
      [staleA],
    );
    expect(second.rows[0].reclaimed).toBe(false);
    expect(await quotaOf(postgres, ws.orgId)).toBe(20);

    const missing = await postgres.query<{ reclaimed: boolean }>(
      "select private.reclaim_expired_attachment($1) as reclaimed",
      [run.uuid()],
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

    const loserError = await runConcurrentQuotaRace({
      connectionString: databaseUrl,
      monitor: postgres,
      firstApplicationName: `s08-${run.id}-p2-race-winner`,
      secondApplicationName: `s08-${run.id}-p2-race-loser`,
      organizationId: ws.orgId,
      userId: ws.customerId,
      firstFilename: "race-a.txt",
      secondFilename: "race-b.txt",
      contentType: "text/plain",
      sizeBytes: 600,
    });
    expect(sqlState(loserError)).toBe("53000");

    expect(await quotaOf(postgres, ws.orgId)).toBe(QUOTA - 400);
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
            'reclaim_expired_attachment',
            'release_expired_attachment_claim'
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
      "release_expired_attachment_claim",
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
      "can_read_notification",
      "can_upload_attachment",
    ]);
  });
});
