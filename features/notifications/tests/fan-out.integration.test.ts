import { randomUUID } from "node:crypto";
import { SQL, sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "../../../lib/db/with-user-transaction";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import {
  assignTicket,
  assignTicketInTransaction,
  updateTicket,
} from "../../tickets/mutations";
import { createReply } from "../../conversations/mutations";
import type { ReplyInput } from "../../conversations/schemas";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("notification-fan-out");

const ids = {
  ownerA: run.uuid(),
  adminA: run.uuid(),
  agentA: run.uuid(),
  agentB: run.uuid(),
  suspendedA: run.uuid(),
  removedA: run.uuid(),
  customerA: run.uuid(),
  customerB: run.uuid(),
  suspendedCustomer: run.uuid(),
  nonMember: run.uuid(),
  orgBOwner: run.uuid(),
  orgBCustomer: run.uuid(),
  orgA: run.uuid(),
  orgB: run.uuid(),
  ticketAssign: run.uuid(),
  ticketSelf: run.uuid(),
  ticketUnassign: run.uuid(),
  ticketStatusUnassigned: run.uuid(),
  ticketStatusAssigned: run.uuid(),
  ticketPriority: run.uuid(),
  ticketCustomerReplyAssigned: run.uuid(),
  ticketCustomerReplyUnassigned: run.uuid(),
  ticketStaffReply: run.uuid(),
  ticketStaffReplySuspendedCustomer: run.uuid(),
  ticketInternal: run.uuid(),
  ticketReplay: run.uuid(),
  ticketAtomic: run.uuid(),
  ticketAbuse: run.uuid(),
  ticketDirectInsert: run.uuid(),
  ticketReopen: run.uuid(),
  ticketOrgB: run.uuid(),
  abuseWrongTypeEvent: run.uuid(),
  abuseInternalMessage: run.uuid(),
  abuseOtherAuthorMessage: run.uuid(),
} as const;

const profileIds = [
  ids.ownerA,
  ids.adminA,
  ids.agentA,
  ids.agentB,
  ids.suspendedA,
  ids.removedA,
  ids.customerA,
  ids.customerB,
  ids.suspendedCustomer,
  ids.nonMember,
  ids.orgBOwner,
  ids.orgBCustomer,
];
const organizationIds = [ids.orgA, ids.orgB];

for (const profileId of profileIds) {
  run.trackProfile(profileId);
}
for (const organizationId of organizationIds) {
  run.trackOrganization(organizationId);
}

let postgres: pg.Client;
let abuseEventId: string;
let orgBEventId: string;
let baselineAuditIds: string[] = [];
let baselineMessageIds: string[] = [];
let baselineNotificationIds: string[] = [];

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

type TicketSeed = {
  id: string;
  organization_id: string;
  number: number;
  customer_user_id: string;
  assignee_user_id: string | null;
  status: string;
};

function ticket(
  id: string,
  number: number,
  overrides: Partial<TicketSeed> = {},
): TicketSeed {
  return {
    id,
    organization_id: ids.orgA,
    number,
    customer_user_id: ids.customerA,
    assignee_user_id: null,
    status: "open",
    ...overrides,
  };
}

const baselineTickets: TicketSeed[] = [
  ticket(ids.ticketAssign, 1),
  ticket(ids.ticketSelf, 2),
  ticket(ids.ticketUnassign, 3, { assignee_user_id: ids.agentA }),
  ticket(ids.ticketStatusUnassigned, 4),
  ticket(ids.ticketStatusAssigned, 5, { assignee_user_id: ids.agentA }),
  ticket(ids.ticketPriority, 6),
  ticket(ids.ticketCustomerReplyAssigned, 7, {
    assignee_user_id: ids.agentA,
  }),
  ticket(ids.ticketCustomerReplyUnassigned, 8),
  ticket(ids.ticketStaffReply, 9, { assignee_user_id: ids.agentA }),
  ticket(ids.ticketStaffReplySuspendedCustomer, 10, {
    assignee_user_id: ids.agentA,
    customer_user_id: ids.suspendedCustomer,
  }),
  ticket(ids.ticketInternal, 11, { assignee_user_id: ids.agentA }),
  ticket(ids.ticketReplay, 12, { assignee_user_id: ids.agentA }),
  ticket(ids.ticketAtomic, 13),
  ticket(ids.ticketAbuse, 14, { assignee_user_id: ids.agentA }),
  ticket(ids.ticketDirectInsert, 15),
  ticket(ids.ticketReopen, 16, { status: "resolved" }),
  ticket(ids.ticketOrgB, 1, {
    organization_id: ids.orgB,
    customer_user_id: ids.orgBCustomer,
    assignee_user_id: ids.orgBOwner,
  }),
];

for (const seededTicket of baselineTickets) {
  run.track("tickets", seededTicket.id);
}

async function seedTickets(): Promise<void> {
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, assignee_user_id,
        subject, status)
     select id, organization_id, number, customer_user_id, assignee_user_id,
            'Fan-out ' || number, status
       from json_to_recordset($1::json) as x(
         id uuid, organization_id uuid, number integer,
         customer_user_id uuid, assignee_user_id uuid, status text
       )`,
    [JSON.stringify(baselineTickets)],
  );
}

async function seedFixture(): Promise<void> {
  // The ticket trigger rejects a customer who is already inactive, so the
  // fixture is seeded while active and suspended afterwards.
  await postgres.query(
    "update public.memberships set status = 'active' where user_id = $1",
    [ids.suspendedCustomer],
  );
  await seedTickets();
  const events = await postgres.query<{ id: string; ticket_id: string }>(
    `insert into public.audit_events
       (organization_id, ticket_id, actor_user_id, actor_type, entity_type,
        entity_id, event_type, payload)
     values
       ($1, $2, $3, 'user', 'ticket', $2, 'ticket.assigned', '{}'::jsonb),
       ($4, $5, $6, 'user', 'ticket', $5, 'ticket.assigned', '{}'::jsonb)
     returning id, ticket_id`,
    [
      ids.orgA,
      ids.ticketAbuse,
      ids.customerA,
      ids.orgB,
      ids.ticketOrgB,
      ids.orgBOwner,
    ],
  );
  abuseEventId =
    events.rows.find((row) => row.ticket_id === ids.ticketAbuse)?.id ?? "";
  orgBEventId =
    events.rows.find((row) => row.ticket_id === ids.ticketOrgB)?.id ?? "";
  // Kind-binding abuse fixtures: a same-ticket audit event of the wrong type,
  // an internal-note message and a public message by another author.
  await postgres.query(
    `insert into public.audit_events
       (id, organization_id, ticket_id, actor_user_id, actor_type, entity_type,
        entity_id, event_type, payload)
     values ($1, $2, $3, $4, 'user', 'ticket', $3,
             'ticket.status_changed', '{}'::jsonb)`,
    [ids.abuseWrongTypeEvent, ids.orgA, ids.ticketAbuse, ids.adminA],
  );
  await postgres.query(
    `insert into public.messages
       (id, organization_id, ticket_id, author_user_id, visibility, body)
     values
       ($1, $3, $4, $5, 'internal', 'Internal note'),
       ($2, $3, $4, $6, 'public', 'Written by another author')`,
    [
      ids.abuseInternalMessage,
      ids.abuseOtherAuthorMessage,
      ids.orgA,
      ids.ticketAbuse,
      ids.agentA,
      ids.agentB,
    ],
  );
  await postgres.query(
    "update public.memberships set status = 'suspended' where user_id = $1",
    [ids.suspendedCustomer],
  );

  const auditIds = await postgres.query<{ id: string }>(
    "select id from public.audit_events where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  baselineAuditIds = auditIds.rows.map((row) => row.id);
  const messageIds = await postgres.query<{ id: string }>(
    "select id from public.messages where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  baselineMessageIds = messageIds.rows.map((row) => row.id);
  const notificationIds = await postgres.query<{ id: string }>(
    "select id from public.notifications where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  baselineNotificationIds = notificationIds.rows.map((row) => row.id);
}

// Deletes only the rows a test added and restores the baseline ticket state.
// The append-only trigger is bypassed transaction-locally with replica mode
// instead of catalogue DDL, so nothing is locked for other test files.
async function clearTestRows(): Promise<void> {
  const resetTickets = baselineTickets.map(
    ({ id, assignee_user_id, status }) => ({ id, assignee_user_id, status }),
  );
  await postgres.query("begin");
  try {
    await postgres.query("set local session_replication_role = replica");
    await postgres.query(
      "delete from public.notifications where organization_id = any($1::uuid[]) and not (id = any($2::uuid[]))",
      [organizationIds, baselineNotificationIds],
    );
    await postgres.query(
      "delete from public.messages where organization_id = any($1::uuid[]) and not (id = any($2::uuid[]))",
      [organizationIds, baselineMessageIds],
    );
    await postgres.query(
      "delete from public.audit_events where organization_id = any($1::uuid[]) and not (id = any($2::uuid[]))",
      [organizationIds, baselineAuditIds],
    );
    await postgres.query(
      `update public.tickets t
          set assignee_user_id = x.assignee_user_id,
              status = x.status,
              priority = 'normal',
              version = 1
         from json_to_recordset($1::json) as x(
           id uuid, assignee_user_id uuid, status text
         )
        where t.id = x.id`,
      [JSON.stringify(resetTickets)],
    );
    await postgres.query(
      "delete from private.rate_limit_counters where user_id = any($1::uuid[])",
      [profileIds],
    );
    await postgres.query("commit");
  } catch (error) {
    await postgres.query("rollback").catch(() => undefined);
    throw error;
  }
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  const orgASlug = run.slug("fan-out-a");
  const orgBSlug = run.slug("fan-out-b");

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Fan Owner'), ($2, 'Fan Admin'), ($3, 'Fan Agent A'),
       ($4, 'Fan Agent B'), ($5, 'Fan Suspended'), ($6, 'Fan Removed'),
       ($7, 'Fan Customer A'), ($8, 'Fan Customer B'),
       ($9, 'Fan Suspended Customer'), ($10, 'Fan Nonmember'),
       ($11, 'Fan Other Owner'), ($12, 'Fan Other Customer')`,
    profileIds,
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug, next_ticket_number) values
       ($1, 'Fan-out A', $3, 100),
       ($2, 'Fan-out B', $4, 100)`,
    [ids.orgA, ids.orgB, orgASlug, orgBSlug],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3), ($2, $4)`,
    [orgASlug, orgBSlug, ids.orgA, ids.orgB],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'),
       ($1, $3, 'admin', 'active'),
       ($1, $4, 'agent', 'active'),
       ($1, $5, 'agent', 'active'),
       ($1, $6, 'agent', 'suspended'),
       ($1, $7, 'agent', 'removed'),
       ($1, $8, 'customer', 'active'),
       ($1, $9, 'customer', 'active'),
       ($1, $10, 'customer', 'active'),
       ($11, $12, 'owner', 'active'),
       ($11, $13, 'customer', 'active')`,
    [
      ids.orgA,
      ids.ownerA,
      ids.adminA,
      ids.agentA,
      ids.agentB,
      ids.suspendedA,
      ids.removedA,
      ids.customerA,
      ids.customerB,
      ids.suspendedCustomer,
      ids.orgB,
      ids.orgBOwner,
      ids.orgBCustomer,
    ],
  );
  await seedFixture();
});

afterEach(async () => {
  await clearTestRows();
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
  await getPool().end();
});

type NotificationRow = {
  recipient_user_id: string;
  type: string;
  payload: { ticketId?: string; eventId?: string };
  read_at: Date | null;
};

async function notificationRows(ticketId: string): Promise<NotificationRow[]> {
  const result = await postgres.query<NotificationRow>(
    `select recipient_user_id, type, payload, read_at
       from public.notifications
      where ticket_id = $1
      order by recipient_user_id asc`,
    [ticketId],
  );
  return result.rows;
}

async function notificationCount(ticketId: string): Promise<number> {
  return (await notificationRows(ticketId)).length;
}

async function ticketState(ticketId: string) {
  const result = await postgres.query<{
    assignee_user_id: string | null;
    version: number;
  }>("select assignee_user_id, version from public.tickets where id = $1", [
    ticketId,
  ]);
  return result.rows[0];
}

async function auditRowsFor(ticketId: string) {
  const result = await postgres.query<{ id: string; event_type: string }>(
    "select id, event_type from public.audit_events where ticket_id = $1 order by created_at asc, id asc",
    [ticketId],
  );
  return result.rows;
}

// Drizzle wraps driver failures, so the SQLSTATE or raised message lives on
// the cause chain rather than on the outer error.
function causeChain(error: unknown): unknown[] {
  const chain: unknown[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current; depth += 1) {
    chain.push(current);
    current = current instanceof Error ? current.cause : undefined;
  }
  return chain;
}

async function sqlStateOf(
  runStatement: () => Promise<unknown>,
): Promise<string> {
  try {
    await runStatement();
  } catch (error) {
    for (const node of causeChain(error)) {
      if (typeof node === "object" && node !== null && "code" in node) {
        const code = (node as { code?: unknown }).code;
        if (typeof code === "string") {
          return code;
        }
      }
    }
    throw error;
  }
  throw new Error("expected the statement to be rejected, but it succeeded");
}

function replyInput(
  overrides: Partial<ReplyInput> & { body: string },
): ReplyInput {
  return {
    body: overrides.body,
    visibility: overrides.visibility ?? "public",
    idempotencyKey: overrides.idempotencyKey ?? randomUUID(),
    version: overrides.version ?? 1,
  };
}

describe("fan-out from the triggering mutations", () => {
  it("notifies the new assignee when another staff member assigns the ticket", async () => {
    const result = await assignTicket(
      claimsFor(ids.adminA),
      ids.orgA,
      ids.ticketAssign,
      { assigneeUserId: ids.agentA, version: 1 },
    );
    expect(result.changed).toBe(true);

    const rows = await notificationRows(ids.ticketAssign);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient_user_id: ids.agentA,
      type: "ticket.assigned",
    });
    expect(rows[0].payload).toMatchObject({ ticketId: ids.ticketAssign });
    expect(rows[0].payload.eventId).toEqual(expect.any(String));
  });

  it("writes nothing for a self-assignment or an unassignment", async () => {
    const self = await assignTicket(
      claimsFor(ids.agentA),
      ids.orgA,
      ids.ticketSelf,
      { assigneeUserId: ids.agentA, version: 1 },
    );
    expect(self.changed).toBe(true);
    expect(await notificationCount(ids.ticketSelf)).toBe(0);

    const unassigned = await assignTicket(
      claimsFor(ids.adminA),
      ids.orgA,
      ids.ticketUnassign,
      { assigneeUserId: "unassigned", version: 1 },
    );
    expect(unassigned.changed).toBe(true);
    expect(await notificationCount(ids.ticketUnassign)).toBe(0);
  });

  it("notifies the customer and the eligible assignee on an explicit status change", async () => {
    await updateTicket(
      claimsFor(ids.ownerA),
      ids.orgA,
      ids.ticketStatusAssigned,
      { field: "status", status: "in_progress", version: 1 },
    );

    const assigned = await notificationRows(ids.ticketStatusAssigned);
    expect(assigned.map((row) => row.recipient_user_id).sort()).toEqual(
      [ids.customerA, ids.agentA].sort(),
    );
    expect(assigned.every((row) => row.type === "ticket.status_changed")).toBe(
      true,
    );

    await updateTicket(
      claimsFor(ids.ownerA),
      ids.orgA,
      ids.ticketStatusUnassigned,
      { field: "status", status: "in_progress", version: 1 },
    );

    expect(
      (await notificationRows(ids.ticketStatusUnassigned)).map(
        (row) => row.recipient_user_id,
      ),
    ).toEqual([ids.customerA]);
  });

  // Permanent: SPEC §13 has no priority row, so priority changes notify
  // nobody. This is not a temporary pre-S-09 limit.
  it("writes nothing for a priority change", async () => {
    await updateTicket(claimsFor(ids.ownerA), ids.orgA, ids.ticketPriority, {
      field: "priority",
      priority: "high",
      version: 1,
    });

    expect(await notificationCount(ids.ticketPriority)).toBe(0);
  });

  it("notifies the assignee of a customer reply on an assigned ticket", async () => {
    await createReply(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketCustomerReplyAssigned,
      replyInput({ body: "Customer asks" }),
    );

    const rows = await notificationRows(ids.ticketCustomerReplyAssigned);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient_user_id: ids.agentA,
      type: "ticket.reply_public_customer",
    });
    expect(rows[0].payload).toMatchObject({
      ticketId: ids.ticketCustomerReplyAssigned,
    });
  });

  it("notifies every active staff member of a customer reply when unassigned", async () => {
    await createReply(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketCustomerReplyUnassigned,
      replyInput({ body: "Nobody owns this" }),
    );

    const rows = await notificationRows(ids.ticketCustomerReplyUnassigned);
    expect(rows.map((row) => row.recipient_user_id).sort()).toEqual(
      [ids.ownerA, ids.adminA, ids.agentA, ids.agentB].sort(),
    );
    expect(
      rows.every((row) => row.type === "ticket.reply_public_customer"),
    ).toBe(true);
  });

  it("notifies the customer of a staff reply and skips an inactive customer", async () => {
    await createReply(
      claimsFor(ids.agentA),
      ids.orgA,
      ids.ticketStaffReply,
      replyInput({ body: "Staff answers" }),
    );
    const rows = await notificationRows(ids.ticketStaffReply);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient_user_id: ids.customerA,
      type: "ticket.reply_public_staff",
    });

    await createReply(
      claimsFor(ids.agentA),
      ids.orgA,
      ids.ticketStaffReplySuspendedCustomer,
      replyInput({ body: "Staff answers a suspended customer" }),
    );
    expect(await notificationCount(ids.ticketStaffReplySuspendedCustomer)).toBe(
      0,
    );
  });

  it("writes nothing for an internal note", async () => {
    await createReply(
      claimsFor(ids.agentA),
      ids.orgA,
      ids.ticketInternal,
      replyInput({ body: "Internal only", visibility: "internal" }),
    );

    expect(await notificationCount(ids.ticketInternal)).toBe(0);
  });

  it("writes one row per event on a replayed reply", async () => {
    const idempotencyKey = randomUUID();
    await createReply(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketReplay,
      replyInput({ body: "First", idempotencyKey }),
    );
    await createReply(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketReplay,
      replyInput({ body: "Replay", idempotencyKey }),
    );

    expect(await notificationCount(ids.ticketReplay)).toBe(1);
  });

  it("writes only the reply kind when a customer reply reopens a resolved ticket", async () => {
    const result = await createReply(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketReopen,
      replyInput({ body: "Please reopen" }),
    );
    expect(result.reopened).toBe(true);

    const rows = await notificationRows(ids.ticketReopen);
    expect(
      rows.every((row) => row.type === "ticket.reply_public_customer"),
    ).toBe(true);
    expect(rows).toHaveLength(4);
  });

  it("rolls the ticket change and audit back when the fan-out fails", async () => {
    const dialect = new PgDialect();
    let fanOutAttempted = false;

    const outcome = withUserTransaction(claimsFor(ids.adminA), async (tx) => {
      const proxy = new Proxy(tx, {
        get(target, property, receiver) {
          if (property === "execute") {
            return (query: unknown, ...args: unknown[]) => {
              const text =
                query instanceof SQL
                  ? dialect.sqlToQuery(query).sql
                  : String(query);
              if (text.toLowerCase().includes("enqueue_notifications")) {
                fanOutAttempted = true;
                return Promise.reject(new Error("forced fan-out failure"));
              }
              return (
                target.execute as unknown as (
                  ...callArgs: unknown[]
                ) => Promise<unknown>
              )(query, ...args);
            };
          }
          const value = Reflect.get(target, property, receiver);
          return typeof value === "function" ? value.bind(target) : value;
        },
      }) as DbTransaction;

      return assignTicketInTransaction(proxy, {
        organizationId: ids.orgA,
        ticketId: ids.ticketAtomic,
        input: { assigneeUserId: ids.agentA, version: 1 },
      });
    });

    await expect(outcome).rejects.toThrow("forced fan-out failure");
    expect(fanOutAttempted).toBe(true);
    expect(await ticketState(ids.ticketAtomic)).toMatchObject({
      assignee_user_id: null,
      version: 1,
    });
    expect(await auditRowsFor(ids.ticketAtomic)).toHaveLength(0);
    expect(await notificationCount(ids.ticketAtomic)).toBe(0);
  });
});

describe("P-4 rejects abuse without writing", () => {
  function enqueueAs(
    userId: string,
    ticketId: string,
    kind: string,
    eventId: string,
  ): Promise<number> {
    return withUserTransaction(claimsFor(userId), async (tx) => {
      const rows = await tx.execute<{ inserted: number }>(
        sql`select private.enqueue_notifications(
              ${ticketId}::uuid, ${kind}::text, ${eventId}::uuid
            ) as inserted`,
        "objects",
      );
      return rows[0]?.inserted ?? 0;
    });
  }

  async function rejectionText(outcome: Promise<unknown>): Promise<string> {
    try {
      await outcome;
    } catch (error) {
      return causeChain(error)
        .map((node) => (node instanceof Error ? node.message : String(node)))
        .join("\n");
    }
    throw new Error("expected the call to be rejected, but it succeeded");
  }

  it("rejects a non-member, an inactive member and a customer for a staff kind", async () => {
    expect(
      await rejectionText(
        enqueueAs(
          ids.nonMember,
          ids.ticketAbuse,
          "ticket.assigned",
          abuseEventId,
        ),
      ),
    ).toContain("actor may not enqueue notifications for this ticket");

    expect(
      await rejectionText(
        enqueueAs(
          ids.suspendedA,
          ids.ticketAbuse,
          "ticket.assigned",
          abuseEventId,
        ),
      ),
    ).toContain("actor may not enqueue notifications for this ticket");

    expect(
      await rejectionText(
        enqueueAs(
          ids.customerA,
          ids.ticketAbuse,
          "ticket.assigned",
          abuseEventId,
        ),
      ),
    ).toContain("only active staff may enqueue this notification kind");

    expect(await notificationCount(ids.ticketAbuse)).toBe(0);
  });

  it("rejects a staff actor for the customer reply kind", async () => {
    expect(
      await rejectionText(
        enqueueAs(
          ids.agentA,
          ids.ticketAbuse,
          "ticket.reply_public_customer",
          abuseEventId,
        ),
      ),
    ).toContain(
      "only the active ticket customer may enqueue a customer reply notification",
    );

    expect(await notificationCount(ids.ticketAbuse)).toBe(0);
  });

  it("rejects an unknown kind and an event from another ticket", async () => {
    expect(
      await rejectionText(
        enqueueAs(
          ids.adminA,
          ids.ticketAbuse,
          "ticket.priority_changed",
          abuseEventId,
        ),
      ),
    ).toContain("unknown notification kind");

    expect(
      await rejectionText(
        enqueueAs(ids.adminA, ids.ticketAbuse, "ticket.assigned", orgBEventId),
      ),
    ).toContain("notification event does not belong to the ticket");

    expect(
      await rejectionText(
        enqueueAs(ids.adminA, ids.ticketAbuse, "ticket.assigned", run.uuid()),
      ),
    ).toContain("notification event does not belong to the ticket");

    expect(await notificationCount(ids.ticketAbuse)).toBe(0);
  });

  it("rejects a reply kind whose event is an internal note", async () => {
    expect(
      await rejectionText(
        enqueueAs(
          ids.agentA,
          ids.ticketAbuse,
          "ticket.reply_public_staff",
          ids.abuseInternalMessage,
        ),
      ),
    ).toContain("notification event does not belong to the ticket");

    expect(await notificationCount(ids.ticketAbuse)).toBe(0);
  });

  it("rejects a reply kind whose message was written by another user", async () => {
    expect(
      await rejectionText(
        enqueueAs(
          ids.agentA,
          ids.ticketAbuse,
          "ticket.reply_public_staff",
          ids.abuseOtherAuthorMessage,
        ),
      ),
    ).toContain("notification event does not belong to the ticket");

    expect(await notificationCount(ids.ticketAbuse)).toBe(0);
  });

  it("rejects an audit event whose type does not match the kind", async () => {
    expect(
      await rejectionText(
        enqueueAs(
          ids.adminA,
          ids.ticketAbuse,
          "ticket.assigned",
          ids.abuseWrongTypeEvent,
        ),
      ),
    ).toContain("notification event does not belong to the ticket");

    expect(await notificationCount(ids.ticketAbuse)).toBe(0);
  });

  it("denies a direct tcktr_app insert into notifications", async () => {
    expect(
      await sqlStateOf(() =>
        withUserTransaction(claimsFor(ids.adminA), (tx) =>
          tx.execute(sql`
            insert into public.notifications
              (recipient_user_id, organization_id, ticket_id, type, payload)
            values (
              ${ids.adminA}, ${ids.orgA}, ${ids.ticketDirectInsert},
              'ticket.assigned', '{}'::jsonb
            )
          `),
        ),
      ),
    ).toBe("42501");
    expect(await notificationCount(ids.ticketDirectInsert)).toBe(0);
  });
});
