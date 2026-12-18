import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../../lib/db/with-user-transaction";
import { createIntegrationRun } from "../../../tests/support/integration-run";

// Ponytail audit finding 2: ticket rows have no column guard on update, and the
// per-organisation counter is writable by admins, so one statement can brick
// intake for everyone.

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("ticket-column-guards");

let postgres: pg.Client;
let slugCounter = 0;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

type SeededOrganization = {
  organizationId: string;
  adminId: string;
  customerId: string;
  assigneeId: string;
  otherAssigneeId: string;
  ticketId: string;
};

async function seedOrganization(label: string): Promise<SeededOrganization> {
  slugCounter += 1;
  const seeded: SeededOrganization = {
    organizationId: run.uuid(),
    adminId: run.uuid(),
    customerId: run.uuid(),
    assigneeId: run.uuid(),
    otherAssigneeId: run.uuid(),
    ticketId: run.uuid(),
  };
  const slug = run.slug(`${label}-${slugCounter}`);

  run.trackOrganization(seeded.organizationId);
  for (const id of [
    seeded.adminId,
    seeded.customerId,
    seeded.assigneeId,
    seeded.otherAssigneeId,
  ]) {
    run.trackProfile(id);
  }
  run.track("organization_slugs", slug);
  run.track("tickets", seeded.ticketId);

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Admin'), ($2, 'Customer'), ($3, 'Assignee'), ($4, 'Other assignee')`,
    [
      seeded.adminId,
      seeded.customerId,
      seeded.assigneeId,
      seeded.otherAssigneeId,
    ],
  );
  await postgres.query(
    "insert into public.organizations (id, name, slug, next_ticket_number) values ($1, $2, $3, 2)",
    [seeded.organizationId, `Guards ${slugCounter}`, slug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, seeded.organizationId],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'admin', 'active'),
       ($1, $3, 'customer', 'active'),
       ($1, $4, 'agent', 'active'),
       ($1, $5, 'agent', 'active')`,
    [
      seeded.organizationId,
      seeded.adminId,
      seeded.customerId,
      seeded.assigneeId,
      seeded.otherAssigneeId,
    ],
  );
  // Ticket number 1 exists, so a counter reset to 1 collides on the next insert.
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, assignee_user_id, subject, status)
     values ($1, $2, 1, $3, $4, 'Seeded ticket', 'open')`,
    [
      seeded.ticketId,
      seeded.organizationId,
      seeded.customerId,
      seeded.assigneeId,
    ],
  );

  return seeded;
}

async function readTicket(
  ticketId: string,
): Promise<{ number: number; assignee_user_id: string | null }> {
  const result = await postgres.query<{
    number: number;
    assignee_user_id: string | null;
  }>("select number, assignee_user_id from public.tickets where id = $1", [
    ticketId,
  ]);
  return result.rows[0];
}

type TicketGuardState = {
  status: string;
  priority: string;
  version: number;
  assignee_user_id: string | null;
  resolved_at: Date | null;
  closed_at: Date | null;
};

async function readGuardState(ticketId: string): Promise<TicketGuardState> {
  const result = await postgres.query<TicketGuardState>(
    `select status, priority, version, assignee_user_id, resolved_at, closed_at
       from public.tickets where id = $1`,
    [ticketId],
  );
  return result.rows[0];
}

type Attempt = { status: "resolved" } | { status: "rejected"; error: unknown };

function pgCode(error: unknown): unknown {
  if (typeof error !== "object" || error === null) return undefined;
  if ("code" in error) return (error as { code?: unknown }).code;
  if ("cause" in error) return pgCode((error as { cause?: unknown }).cause);
  return undefined;
}

async function attempt(statement: () => Promise<unknown>): Promise<Attempt> {
  try {
    await statement();
    return { status: "resolved" };
  } catch (error) {
    return { status: "rejected", error };
  }
}

async function insertWithoutNumber(
  organizationId: string,
  customerId: string,
  subject: string,
): Promise<number> {
  return withUserTransaction(claimsFor(customerId), async (tx) => {
    const rows = await tx.execute<{ number: number }>(
      sql`insert into public.tickets
            (organization_id, customer_user_id, subject, status)
          values (${organizationId}, ${customerId}, ${subject}, 'open')
          returning number`,
      "objects",
    );
    const row = rows[0];
    if (!row) {
      throw new Error("ticket insert returned no row");
    }
    return row.number;
  });
}

async function insertExplicitNumber(
  organizationId: string,
  actorId: string,
  customerId: string,
  number: number,
): Promise<Attempt> {
  return attempt(() =>
    withUserTransaction(claimsFor(actorId), (tx) =>
      tx.execute(
        sql`insert into public.tickets
              (organization_id, number, customer_user_id, subject, status)
            values (${organizationId}, ${number}, ${customerId}, 'Explicit number', 'open')`,
      ),
    ),
  );
}

async function readCounter(organizationId: string): Promise<number> {
  const result = await postgres.query<{ next_ticket_number: number }>(
    "select next_ticket_number from public.organizations where id = $1",
    [organizationId],
  );
  return result.rows[0].next_ticket_number;
}

async function setCounterAsAdmin(
  organizationId: string,
  adminId: string,
  value: number,
): Promise<Attempt> {
  return attempt(() =>
    withUserTransaction(claimsFor(adminId), (tx) =>
      tx.execute(
        sql`update public.organizations set next_ticket_number = ${value}
            where id = ${organizationId}`,
      ),
    ),
  );
}

// Runs as the table owner with JWT claims bound, so RLS does not mask the
// counter guard's actor check.
async function setCounterDirectWithClaims(
  organizationId: string,
  userId: string,
  value: number,
): Promise<void> {
  const client = new pg.Client({ connectionString: directDatabaseUrl });
  await client.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [
      userId,
    ]);
    await client.query(
      "update public.organizations set next_ticket_number = $1 where id = $2",
      [value, organizationId],
    );
    await client.query("rollback");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

// Runs as the table owner with optional JWT claims bound, so RLS and column
// grants do not mask the membership-role trigger's own branches.
async function runAsTableOwner(
  userId: string | null,
  statement: string,
  params: string[] = [],
): Promise<void> {
  const client = new pg.Client({ connectionString: directDatabaseUrl });
  await client.connect();
  try {
    await client.query("begin");
    if (userId) {
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: userId, role: "authenticated" }),
      ]);
      await client.query(
        "select set_config('request.jwt.claim.sub', $1, true)",
        [userId],
      );
    }
    await client.query(statement, params);
    await client.query("rollback");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
    await getPool().end();
  }
});

describe("ticket column immutability for customers", () => {
  it("a customer cannot change the number of their own ticket", async () => {
    const seeded = await seedOrganization("number");
    const before = await readTicket(seeded.ticketId);

    const result = await attempt(() =>
      withUserTransaction(claimsFor(seeded.customerId), (tx) =>
        tx.execute(
          sql`update public.tickets set number = ${before.number + 100}
              where id = ${seeded.ticketId}`,
        ),
      ),
    );

    expect(result.status).toBe("rejected");
    if (result.status === "rejected") {
      expect(pgCode(result.error)).toBe("42501");
    }
    expect((await readTicket(seeded.ticketId)).number).toBe(before.number);
  });

  it("a customer cannot reassign their own ticket", async () => {
    const seeded = await seedOrganization("assignee");
    const before = await readTicket(seeded.ticketId);

    const result = await attempt(() =>
      withUserTransaction(claimsFor(seeded.customerId), (tx) =>
        tx.execute(
          sql`update public.tickets set assignee_user_id = ${seeded.otherAssigneeId}
              where id = ${seeded.ticketId}`,
        ),
      ),
    );

    expect(result.status).toBe("rejected");
    if (result.status === "rejected") {
      expect(pgCode(result.error)).toBe("42501");
    }
    expect((await readTicket(seeded.ticketId)).assignee_user_id).toBe(
      before.assignee_user_id,
    );
  });

  it("lets an active staff member reassign a ticket", async () => {
    const seeded = await seedOrganization("staff-assignee");

    await withUserTransaction(claimsFor(seeded.assigneeId), (tx) =>
      tx.execute(
        sql`update public.tickets set assignee_user_id = ${seeded.otherAssigneeId}
            where id = ${seeded.ticketId}`,
      ),
    );

    expect((await readTicket(seeded.ticketId)).assignee_user_id).toBe(
      seeded.otherAssigneeId,
    );
  });
});

describe("ticket customer role guard scope", () => {
  it("still rejects an insert whose requester is not a customer with 23514", async () => {
    const seeded = await seedOrganization("insert-non-customer");

    await expect(
      runAsTableOwner(
        null,
        `insert into public.tickets
           (organization_id, number, customer_user_id, subject, status)
         values ($1, 50, $2, 'Non-customer requester', 'open')`,
        [seeded.organizationId, seeded.assigneeId],
      ),
    ).rejects.toMatchObject({ code: "23514" });

    const rows = await postgres.query(
      "select 1 from public.tickets where organization_id = $1 and subject = 'Non-customer requester'",
      [seeded.organizationId],
    );
    expect(rows.rowCount).toBe(0);
  });

  it("still rejects changing the requester to a non-customer with 23514", async () => {
    const seeded = await seedOrganization("update-non-customer");
    const before = await readTicket(seeded.ticketId);

    await expect(
      runAsTableOwner(
        null,
        "update public.tickets set customer_user_id = $1 where id = $2",
        [seeded.assigneeId, seeded.ticketId],
      ),
    ).rejects.toMatchObject({ code: "23514" });

    expect((await readTicket(seeded.ticketId)).number).toBe(before.number);
    const customer = await postgres.query<{ customer_user_id: string }>(
      "select customer_user_id from public.tickets where id = $1",
      [seeded.ticketId],
    );
    expect(customer.rows[0]?.customer_user_id).toBe(seeded.customerId);
  });

  it("allows assignment after a historical requester becomes staff", async () => {
    const seeded = await seedOrganization("historical-requester");
    await postgres.query(
      "update public.memberships set role = 'agent' where organization_id = $1 and user_id = $2",
      [seeded.organizationId, seeded.customerId],
    );

    await withUserTransaction(claimsFor(seeded.adminId), (tx) =>
      tx.execute(
        sql`update public.tickets set assignee_user_id = ${seeded.customerId}
            where id = ${seeded.ticketId}`,
      ),
    );

    expect((await readTicket(seeded.ticketId)).assignee_user_id).toBe(
      seeded.customerId,
    );
  });
});

describe("ticket state column guard", () => {
  it("rejects a customer setting resolved_at alone", async () => {
    const seeded = await seedOrganization("resolved-at");
    const before = await readGuardState(seeded.ticketId);

    const result = await attempt(() =>
      withUserTransaction(claimsFor(seeded.customerId), (tx) =>
        tx.execute(
          sql`update public.tickets set resolved_at = now()
              where id = ${seeded.ticketId}`,
        ),
      ),
    );

    expect(result.status).toBe("rejected");
    if (result.status === "rejected") {
      expect(pgCode(result.error)).toBe("42501");
    }
    expect(await readGuardState(seeded.ticketId)).toEqual(before);
  });

  it("rejects a customer setting closed_at alone", async () => {
    const seeded = await seedOrganization("closed-at");
    const before = await readGuardState(seeded.ticketId);

    const result = await attempt(() =>
      withUserTransaction(claimsFor(seeded.customerId), (tx) =>
        tx.execute(
          sql`update public.tickets set closed_at = now()
              where id = ${seeded.ticketId}`,
        ),
      ),
    );

    expect(result.status).toBe("rejected");
    if (result.status === "rejected") {
      expect(pgCode(result.error)).toBe("42501");
    }
    expect(await readGuardState(seeded.ticketId)).toEqual(before);
  });

  it("rejects a customer bumping version alone", async () => {
    const seeded = await seedOrganization("version-bump");
    const before = await readGuardState(seeded.ticketId);

    const result = await attempt(() =>
      withUserTransaction(claimsFor(seeded.customerId), (tx) =>
        tx.execute(
          sql`update public.tickets set version = version + 1
              where id = ${seeded.ticketId}`,
        ),
      ),
    );

    expect(result.status).toBe("rejected");
    if (result.status === "rejected") {
      expect(pgCode(result.error)).toBe("42501");
    }
    expect(await readGuardState(seeded.ticketId)).toEqual(before);
  });

  it("keeps customer reply reopen from resolved clearing state and bumping version", async () => {
    const seeded = await seedOrganization("customer-reopen");
    await postgres.query(
      `update public.tickets
          set status = 'resolved', resolved_at = '2026-12-02T09:00:00Z'
        where id = $1`,
      [seeded.ticketId],
    );

    await withUserTransaction(claimsFor(seeded.customerId), async (tx) => {
      await tx.execute(
        sql`update public.tickets
               set status = 'open',
                   resolved_at = null,
                   closed_at = null,
                   version = version + 1
             where id = ${seeded.ticketId}`,
      );
      await tx.execute(
        sql`insert into public.messages
              (organization_id, ticket_id, author_user_id, visibility, body)
            values (${seeded.organizationId}, ${seeded.ticketId},
                    ${seeded.customerId}, 'public', 'Customer reply')`,
      );
      await tx.execute(
        sql`insert into public.audit_events
              (organization_id, ticket_id, actor_user_id, actor_type,
               entity_type, entity_id, event_type, payload)
            values (${seeded.organizationId}, ${seeded.ticketId},
                    ${seeded.customerId}, 'user', 'ticket', ${seeded.ticketId},
                    'ticket.status_changed',
                    jsonb_build_object(
                      'from_status', 'resolved',
                      'to_status', 'open'
                    ))`,
      );
    });

    expect(await readGuardState(seeded.ticketId)).toMatchObject({
      status: "open",
      resolved_at: null,
      closed_at: null,
      version: 2,
    });
  });

  it("keeps staff status, priority and assignment version changes working", async () => {
    const statusSeeded = await seedOrganization("staff-status");
    await withUserTransaction(
      claimsFor(statusSeeded.assigneeId),
      async (tx) => {
        await tx.execute(
          sql`update public.tickets
               set status = 'in_progress', version = version + 1
             where id = ${statusSeeded.ticketId}`,
        );
        await tx.execute(
          sql`insert into public.audit_events
              (organization_id, ticket_id, actor_user_id, actor_type,
               entity_type, entity_id, event_type, payload)
            values (${statusSeeded.organizationId}, ${statusSeeded.ticketId},
                    ${statusSeeded.assigneeId}, 'user', 'ticket',
                    ${statusSeeded.ticketId}, 'ticket.status_changed',
                    jsonb_build_object(
                      'from_status', 'open',
                      'to_status', 'in_progress'
                    ))`,
        );
      },
    );
    expect(await readGuardState(statusSeeded.ticketId)).toMatchObject({
      status: "in_progress",
      version: 2,
    });

    const prioritySeeded = await seedOrganization("staff-priority");
    await withUserTransaction(
      claimsFor(prioritySeeded.assigneeId),
      async (tx) => {
        await tx.execute(
          sql`update public.tickets
                 set priority = 'high', version = version + 1
               where id = ${prioritySeeded.ticketId}`,
        );
        await tx.execute(
          sql`insert into public.audit_events
                (organization_id, ticket_id, actor_user_id, actor_type,
                 entity_type, entity_id, event_type, payload)
              values (${prioritySeeded.organizationId}, ${prioritySeeded.ticketId},
                      ${prioritySeeded.assigneeId}, 'user', 'ticket',
                      ${prioritySeeded.ticketId}, 'ticket.priority_changed',
                      jsonb_build_object(
                        'from_priority', 'normal',
                        'to_priority', 'high'
                      ))`,
        );
      },
    );
    expect(await readGuardState(prioritySeeded.ticketId)).toMatchObject({
      priority: "high",
      version: 2,
    });

    const assignSeeded = await seedOrganization("staff-assign");
    await withUserTransaction(claimsFor(assignSeeded.assigneeId), (tx) =>
      tx.execute(
        sql`update public.tickets
               set assignee_user_id = ${assignSeeded.otherAssigneeId},
                   version = version + 1
             where id = ${assignSeeded.ticketId}`,
      ),
    );
    expect(await readGuardState(assignSeeded.ticketId)).toMatchObject({
      assignee_user_id: assignSeeded.otherAssigneeId,
      version: 2,
    });
  });
});

describe("ticket inserts cannot supply an explicit number", () => {
  it("rejects a customer supplying a near-maximum number without moving the counter", async () => {
    const seeded = await seedOrganization("explicit-number-customer");

    const result = await insertExplicitNumber(
      seeded.organizationId,
      seeded.customerId,
      seeded.customerId,
      2147483646,
    );

    expect(result.status).toBe("rejected");
    if (result.status === "rejected") {
      expect(pgCode(result.error)).toBe("42501");
    }
    expect(await readCounter(seeded.organizationId)).toBe(2);
    await expect(
      insertWithoutNumber(
        seeded.organizationId,
        seeded.customerId,
        "After explicit number attempt",
      ),
    ).resolves.toBe(2);
  });

  it("rejects a staff member supplying a near-maximum number", async () => {
    const seeded = await seedOrganization("explicit-number-staff");

    const result = await insertExplicitNumber(
      seeded.organizationId,
      seeded.assigneeId,
      seeded.customerId,
      2147483646,
    );

    expect(result.status).toBe("rejected");
    if (result.status === "rejected") {
      expect(pgCode(result.error)).toBe("42501");
    }
    expect(await readCounter(seeded.organizationId)).toBe(2);
  });
});

describe("ticket counter cannot brick intake", () => {
  it("still creates a ticket after an admin resets the counter onto an existing number", async () => {
    const seeded = await seedOrganization("counter-collision");
    const result = await setCounterAsAdmin(
      seeded.organizationId,
      seeded.adminId,
      1,
    );
    expect(result.status).toBe("rejected");
    if (result.status === "rejected") {
      expect(pgCode(result.error)).toBe("42501");
    }
    expect(await readCounter(seeded.organizationId)).toBe(2);

    await expect(
      insertWithoutNumber(
        seeded.organizationId,
        seeded.customerId,
        "After counter reset",
      ),
    ).resolves.toBeGreaterThan(0);
  });

  it("still creates a ticket after an admin sets the counter to the integer maximum", async () => {
    const seeded = await seedOrganization("counter-overflow");
    const result = await setCounterAsAdmin(
      seeded.organizationId,
      seeded.adminId,
      2147483647,
    );
    expect(result.status).toBe("rejected");
    if (result.status === "rejected") {
      expect(pgCode(result.error)).toBe("42501");
    }
    expect(await readCounter(seeded.organizationId)).toBe(2);

    await expect(
      insertWithoutNumber(
        seeded.organizationId,
        seeded.customerId,
        "After counter overflow",
      ),
    ).resolves.toBeGreaterThan(0);
  });

  it("rejects a claimed direct counter update but allows the trusted fixture path", async () => {
    const seeded = await seedOrganization("counter-guard");

    await expect(
      setCounterDirectWithClaims(seeded.organizationId, seeded.adminId, 1),
    ).rejects.toMatchObject({ code: "42501" });

    await postgres.query(
      "update public.organizations set next_ticket_number = 5 where id = $1",
      [seeded.organizationId],
    );
    const result = await postgres.query<{ next_ticket_number: number }>(
      "select next_ticket_number from public.organizations where id = $1",
      [seeded.organizationId],
    );
    expect(result.rows[0]?.next_ticket_number).toBe(5);
  });
});
