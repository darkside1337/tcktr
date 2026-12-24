import { sql } from "drizzle-orm";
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
  configureTestPool,
  getPool,
  resetTestPoolConfig,
} from "@/lib/db/client";
import {
  withUserTransaction,
  type DbTransaction,
} from "@/lib/db/with-user-transaction";
import {
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
} from "@/lib/observability/errors";
import { createIntegrationRun } from "@/tests/support/integration-run";
import {
  createTicket,
  insertTicketWithInitialMessage,
} from "@/features/tickets/mutations";
import { claimsFor, waitForApplicationLock } from "@/tests/support/attachments";

const databaseUrl = process.env.DATABASE_URL;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!databaseUrl || !directDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("mut");
const APP_NAME = `ticket-mutations-${run.id}`;

let postgres: pg.Client;
let slugCounter = 0;

type Workspace = {
  organizationId: string;
  customerId: string;
  staffId: string;
  otherCustomerId: string;
};

async function seedWorkspace(counter = 1): Promise<Workspace> {
  slugCounter += 1;
  const organizationId = run.uuid();
  const customerId = run.uuid();
  const staffId = run.uuid();
  const otherCustomerId = run.uuid();
  const slug = run.slug(`mut-${slugCounter}`);

  run.trackOrganization(organizationId);
  run.trackProfile(customerId);
  run.trackProfile(staffId);
  run.trackProfile(otherCustomerId);
  run.track("organization_slugs", slug);

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Ticket Customer'),
       ($2, 'Ticket Owner'),
       ($3, 'Other Customer')`,
    [customerId, staffId, otherCustomerId],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug, next_ticket_number)
     values ($1, $2, $3, $4)`,
    [organizationId, `Ticket ${slugCounter}`, slug, counter],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, organizationId],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'customer', 'active'),
       ($1, $3, 'owner', 'active'),
       ($1, $4, 'customer', 'active')`,
    [organizationId, customerId, staffId, otherCustomerId],
  );

  return { organizationId, customerId, staffId, otherCustomerId };
}

async function counterFor(organizationId: string): Promise<number> {
  const result = await postgres.query<{ next_ticket_number: number }>(
    "select next_ticket_number from public.organizations where id = $1",
    [organizationId],
  );
  return result.rows[0].next_ticket_number;
}

async function ticketRowsFor(ticketId: string) {
  const result = await postgres.query<{
    id: string;
    organization_id: string;
    number: number;
    customer_user_id: string;
    subject: string;
    status: string;
    priority: string;
    idempotency_key: string | null;
    created_at: Date;
  }>(
    `select id, organization_id, number, customer_user_id, subject, status,
            priority, idempotency_key, created_at
       from public.tickets where id = $1`,
    [ticketId],
  );
  return result.rows;
}

async function messageRowsFor(ticketId: string) {
  const result = await postgres.query<{
    id: string;
    organization_id: string;
    ticket_id: string;
    author_user_id: string;
    visibility: string;
    body: string;
    idempotency_key: string | null;
  }>(
    `select id, organization_id, ticket_id, author_user_id, visibility, body,
            idempotency_key
       from public.messages where ticket_id = $1 order by created_at asc, id asc`,
    [ticketId],
  );
  return result.rows;
}

async function auditRowsFor(ticketId: string) {
  const result = await postgres.query<{
    organization_id: string;
    ticket_id: string | null;
    actor_user_id: string | null;
    actor_type: string;
    entity_type: string;
    entity_id: string;
    event_type: string;
    payload: Record<string, unknown>;
  }>(
    `select organization_id, ticket_id, actor_user_id, actor_type, entity_type,
            entity_id, event_type, payload
       from public.audit_events where ticket_id = $1 order by created_at asc`,
    [ticketId],
  );
  return result.rows;
}

async function notificationCount(organizationId: string): Promise<number> {
  const result = await postgres.query<{ total: string }>(
    "select count(*)::text as total from public.notifications where organization_id = $1",
    [organizationId],
  );
  return Number(result.rows[0].total);
}

async function clearRateLimitCounters(
  userIds: readonly string[],
): Promise<void> {
  if (userIds.length === 0) {
    return;
  }
  await postgres.query(
    "delete from private.rate_limit_counters where user_id = any($1::uuid[])",
    [[...userIds]],
  );
}

beforeAll(async () => {
  configureTestPool({ max: 1, applicationName: APP_NAME });
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

beforeEach(async () => {
  await clearRateLimitCounters(run.ownedIds().userIds);
});

afterEach(async () => {
  await clearRateLimitCounters(run.ownedIds().userIds);
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
    try {
      await getPool().end();
    } finally {
      resetTestPoolConfig();
    }
  }
});

describe("createTicket", () => {
  it("creates one ticket, one public message, one ticket.created and advances the counter", async () => {
    const { organizationId, customerId } = await seedWorkspace(5);
    const idempotencyKey = run.uuid();

    const created = await createTicket(claimsFor(customerId), organizationId, {
      subject: "  The invoice is wrong  ",
      description: "  The amount on the last invoice is incorrect.  ",
      idempotencyKey,
    });

    run.track("tickets", created.id);
    expect(created).toMatchObject({
      number: 5,
      subject: "The invoice is wrong",
      status: "open",
    });
    expect(created.id).toBeTruthy();
    expect(created.createdAt).toBeInstanceOf(Date);

    const tickets = await ticketRowsFor(created.id);
    expect(tickets).toHaveLength(1);
    expect(tickets[0]).toMatchObject({
      organization_id: organizationId,
      number: 5,
      customer_user_id: customerId,
      subject: "The invoice is wrong",
      status: "open",
      priority: "normal",
      idempotency_key: idempotencyKey,
    });

    const messages = await messageRowsFor(created.id);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      organization_id: organizationId,
      ticket_id: created.id,
      author_user_id: customerId,
      visibility: "public",
      body: "The amount on the last invoice is incorrect.",
      idempotency_key: idempotencyKey,
    });

    const audit = await auditRowsFor(created.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      organization_id: organizationId,
      ticket_id: created.id,
      actor_user_id: customerId,
      actor_type: "user",
      entity_type: "ticket",
      entity_id: created.id,
      event_type: "ticket.created",
      payload: { number: 5, status: "open" },
    });
    expect(audit[0].payload).toEqual({ number: 5, status: "open" });

    expect(await notificationCount(organizationId)).toBe(0);
    expect(await counterFor(organizationId)).toBe(6);
  });

  it("replays one idempotency key without writing a second row or moving the counter", async () => {
    const { organizationId, customerId } = await seedWorkspace(11);
    const idempotencyKey = run.uuid();

    const first = await createTicket(claimsFor(customerId), organizationId, {
      subject: "Original subject",
      description: "Original description",
      idempotencyKey,
    });
    const slotsAfterFirst = await postgres.query<{ total: string }>(
      "select count(*)::text as total from private.rate_limit_counters where user_id = $1",
      [customerId],
    );
    expect(slotsAfterFirst.rows[0].total).toBe("1");

    const replay = await createTicket(claimsFor(customerId), organizationId, {
      subject: "A different subject",
      description: "A different description",
      idempotencyKey,
    });

    expect(replay).toEqual({
      id: first.id,
      number: first.number,
      subject: "Original subject",
      status: "open",
      createdAt: first.createdAt,
      attachments: [],
    });

    expect(await ticketRowsFor(first.id)).toHaveLength(1);
    expect(await messageRowsFor(first.id)).toHaveLength(1);
    expect(await auditRowsFor(first.id)).toHaveLength(1);
    expect(await counterFor(organizationId)).toBe(12);
    expect(
      await postgres.query<{ total: string }>(
        "select count(*)::text as total from private.rate_limit_counters where user_id = $1",
        [customerId],
      ),
    ).toMatchObject({ rows: [{ total: "1" }] });
  });

  it("rejects the eleventh create in one hour and still replays an earlier key", async () => {
    const { organizationId, customerId } = await seedWorkspace(1);
    const keys = Array.from({ length: 10 }, () => run.uuid());
    const created: Awaited<ReturnType<typeof createTicket>>[] = [];

    for (const [index, idempotencyKey] of keys.entries()) {
      const ticket = await createTicket(claimsFor(customerId), organizationId, {
        subject: `Request ${index + 1}`,
        description: `Description ${index + 1}`,
        idempotencyKey,
      });
      run.track("tickets", ticket.id);
      created.push(ticket);
    }

    expect(await counterFor(organizationId)).toBe(11);

    const error = await createTicket(claimsFor(customerId), organizationId, {
      subject: "Request eleven",
      description: "Description eleven",
      idempotencyKey: run.uuid(),
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(RateLimitError);
    if (!(error instanceof RateLimitError)) {
      throw new Error("expected a rate-limit rejection");
    }
    expect(error.retryAfterSeconds).toBeGreaterThan(0);
    expect(error.retryAfterSeconds).toBeLessThanOrEqual(3600);

    const counts = await postgres.query<{ tickets: string; messages: string }>(
      `select
         (select count(*)::text from public.tickets where organization_id = $1) as tickets,
         (select count(*)::text from public.messages where organization_id = $1) as messages`,
      [organizationId],
    );
    expect(counts.rows[0]).toEqual({ tickets: "10", messages: "10" });
    expect(await counterFor(organizationId)).toBe(11);

    const replay = await createTicket(claimsFor(customerId), organizationId, {
      subject: "A different subject",
      description: "A different description",
      idempotencyKey: keys[0],
    });

    expect(replay.id).toBe(created[0].id);
    expect(replay.number).toBe(1);
    expect(replay.subject).toBe("Request 1");
    expect(await counterFor(organizationId)).toBe(11);

    const afterReplay = await postgres.query<{ total: string }>(
      "select count(*)::text as total from public.tickets where organization_id = $1",
      [organizationId],
    );
    expect(afterReplay.rows[0].total).toBe("10");
  });

  it("rolls the ticket, message, audit and counter back when the message insert fails", async () => {
    const { organizationId, customerId } = await seedWorkspace(31);
    const idempotencyKey = run.uuid();
    const before = await counterFor(organizationId);
    let executeCalls = 0;

    await expect(
      withUserTransaction(claimsFor(customerId), async (tx) => {
        const failing = new Proxy(tx, {
          get(target, property, receiver) {
            if (property === "execute") {
              return (...args: unknown[]) => {
                executeCalls += 1;
                if (executeCalls === 2) {
                  return Promise.reject(new Error("forced message failure"));
                }
                return (
                  target.execute as unknown as (
                    ...callArgs: unknown[]
                  ) => Promise<unknown>
                )(...args);
              };
            }
            const value = Reflect.get(target, property, receiver);
            return typeof value === "function" ? value.bind(target) : value;
          },
        }) as DbTransaction;

        return insertTicketWithInitialMessage(failing, {
          organizationId,
          customerUserId: customerId,
          subject: "Atomic subject",
          description: "Atomic description",
          idempotencyKey,
        });
      }),
    ).rejects.toThrow("forced message failure");

    expect(executeCalls).toBe(2);
    expect(await counterFor(organizationId)).toBe(before);
    const rows = await postgres.query<{
      tickets: string;
      messages: string;
      audits: string;
    }>(
      `select
         (select count(*)::text from public.tickets where organization_id = $1) as tickets,
         (select count(*)::text from public.messages where organization_id = $1) as messages,
         (select count(*)::text from public.audit_events where organization_id = $1) as audits`,
      [organizationId],
    );
    expect(rows.rows[0]).toEqual({ tickets: "0", messages: "0", audits: "0" });
  });

  it("gives two overlapping creates consecutive numbers on the serialized test pool", async () => {
    const { organizationId, customerId } = await seedWorkspace(40);

    // The app pool is max: 1 in tests, so this pair is serialized; the true
    // two-connection concurrency proof is P2's numbering test.
    const [first, second] = await Promise.all([
      createTicket(claimsFor(customerId), organizationId, {
        subject: "Serialized first",
        description: "First body",
        idempotencyKey: run.uuid(),
      }),
      createTicket(claimsFor(customerId), organizationId, {
        subject: "Serialized second",
        description: "Second body",
        idempotencyKey: run.uuid(),
      }),
    ]);

    run.track("tickets", first.id);
    run.track("tickets", second.id);
    expect([first.number, second.number]).toEqual([40, 41]);
    expect(await counterFor(organizationId)).toBe(42);
  });

  it("refuses a direct insert for another customer with 42501", async () => {
    const { organizationId, customerId, otherCustomerId } =
      await seedWorkspace(1);
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();

    try {
      await client.query("begin");
      await client.query("set local role tcktr_app");
      await client.query(
        "select set_config('request.jwt.claim.sub', $1, true)",
        [customerId],
      );
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: customerId, role: "authenticated" }),
      ]);

      await expect(
        client.query(
          `insert into public.tickets
             (organization_id, customer_user_id, subject, status)
           values ($1, $2, 'Spoofed customer', 'open')`,
          [organizationId, otherCustomerId],
        ),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await client.query("rollback").catch(() => undefined);
      await client.end();
    }
  });

  it("fails closed for an unwrapped query as tcktr_login", async () => {
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();

    try {
      await expect(
        client.query("select count(*) from public.tickets"),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await client.end();
    }
  });

  it("rethrows a number collision instead of mapping it to replay", async () => {
    const { organizationId, customerId } = await seedWorkspace(1);
    const seeded = await postgres.query<{ id: string }>(
      `insert into public.tickets
         (organization_id, number, customer_user_id, subject, status)
       values ($1, 1, $2, 'Seeded number one', 'open')
       returning id`,
      [organizationId, customerId],
    );
    run.track("tickets", seeded.rows[0].id);
    await postgres.query(
      "update public.organizations set next_ticket_number = 1 where id = $1",
      [organizationId],
    );

    const error = await createTicket(claimsFor(customerId), organizationId, {
      subject: "Collision",
      description: "Collision body",
      idempotencyKey: run.uuid(),
    }).catch((caught: unknown) => caught);

    const cause =
      (
        error as {
          cause?: { code?: string; constraint?: string };
          code?: string;
          constraint?: string;
        }
      ).cause ?? error;
    expect(cause).toMatchObject({
      code: "23505",
      constraint: "tickets_organization_id_number_key",
    });

    const rows = await postgres.query<{ total: string }>(
      "select count(*)::text as total from public.tickets where organization_id = $1",
      [organizationId],
    );
    expect(rows.rows[0].total).toBe("1");
    expect(await counterFor(organizationId)).toBe(1);
  });

  it("rejects missing claims, malformed input and a malformed organisation before any write", async () => {
    const { organizationId, customerId } = await seedWorkspace(1);
    const valid = {
      subject: "Valid subject",
      description: "Valid description",
      idempotencyKey: run.uuid(),
    };

    await expect(
      createTicket(null, organizationId, valid),
    ).rejects.toBeInstanceOf(UnauthenticatedError);

    for (const input of [
      { ...valid, subject: "   " },
      { ...valid, description: "" },
      { ...valid, subject: "a".repeat(201) },
      { ...valid, description: "a".repeat(10_001) },
      { ...valid, idempotencyKey: "not-a-uuid" },
    ]) {
      await expect(
        createTicket(claimsFor(customerId), organizationId, input),
      ).rejects.toBeInstanceOf(ValidationError);
    }

    await expect(
      createTicket(claimsFor(customerId), "not-a-uuid", valid),
    ).rejects.toBeInstanceOf(NotFoundError);

    const rows = await postgres.query<{ total: string }>(
      "select count(*)::text as total from public.tickets where organization_id = $1",
      [organizationId],
    );
    expect(rows.rows[0].total).toBe("0");
  });

  it("refuses a staff caller, a non-member and an inactive customer", async () => {
    const { organizationId, staffId, customerId } = await seedWorkspace(1);
    const valid = {
      subject: "Forbidden subject",
      description: "Forbidden body",
      idempotencyKey: run.uuid(),
    };

    await expect(
      createTicket(claimsFor(staffId), organizationId, valid),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      createTicket(claimsFor(run.uuid()), organizationId, valid),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await postgres.query(
      "update public.memberships set status = 'suspended' where organization_id = $1 and user_id = $2",
      [organizationId, customerId],
    );
    await expect(
      createTicket(claimsFor(customerId), organizationId, valid),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const rows = await postgres.query<{ total: string }>(
      "select count(*)::text as total from public.tickets where organization_id = $1",
      [organizationId],
    );
    expect(rows.rows[0].total).toBe("0");
  });

  it("waits on the caller profile row lock before writing any ticket, message or audit row", async () => {
    const { organizationId, customerId } = await seedWorkspace(1);
    const lock = new pg.Client({ connectionString: directDatabaseUrl });
    await lock.connect();
    let settled = false;
    let mutation:
      | Promise<
          | {
              status: "resolved";
              value: Awaited<ReturnType<typeof createTicket>>;
            }
          | { status: "rejected"; error: unknown }
        >
      | undefined;

    try {
      await lock.query("begin");
      await lock.query(
        "select id from public.profiles where id = $1 for update",
        [customerId],
      );
      mutation = createTicket(claimsFor(customerId), organizationId, {
        subject: "Profile lock order",
        description: "Waits on the actor profile before the ticket",
        idempotencyKey: run.uuid(),
      }).then(
        (value) => {
          settled = true;
          return { status: "resolved" as const, value };
        },
        (error: unknown) => {
          settled = true;
          return { status: "rejected" as const, error };
        },
      );

      await waitForApplicationLock(postgres, APP_NAME, () => settled);
      const waiting = await postgres.query<{ query: string }>(
        `select query from pg_stat_activity
          where application_name = $1
            and wait_event_type = 'Lock'
          order by query_start desc
          limit 1`,
        [APP_NAME],
      );
      expect(waiting.rows[0]?.query.toLowerCase()).toContain("public.profiles");
    } finally {
      await lock.query("rollback").catch(() => undefined);
      await lock.end();
    }

    const outcome = await mutation!;
    expect(outcome.status).toBe("resolved");
    if (outcome.status === "resolved") {
      run.track("tickets", outcome.value.id);
    }
  });
});
