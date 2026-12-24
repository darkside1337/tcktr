import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createIntegrationRun } from "@/tests/support/integration-run";

const databaseUrl = process.env.DATABASE_URL;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!databaseUrl || !directDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("ticket-status-schema");
const SEEDED_CREATED_AT = "2026-12-01T10:00:00Z";
const SEEDED_UPDATED_AT = "2026-12-01T11:00:00Z";

const ids = {
  ownerA: run.uuid(),
  adminA: run.uuid(),
  agentA: run.uuid(),
  bridgeStaff: run.uuid(),
  suspendedA: run.uuid(),
  customerA: run.uuid(),
  customerB: run.uuid(),
  suspendedCustomer: run.uuid(),
  orgBOwner: run.uuid(),
  orgBCustomer: run.uuid(),
  orgA: run.uuid(),
  orgB: run.uuid(),
  ticketOpen: run.uuid(),
  ticketInProgress: run.uuid(),
  ticketWaiting: run.uuid(),
  ticketResolved: run.uuid(),
  ticketClosed: run.uuid(),
  ticketOrgB: run.uuid(),
  insertOk: run.uuid(),
  insertBadStatus: run.uuid(),
  insertBadPriority: run.uuid(),
  insertBadVersion: run.uuid(),
  insertStaff: run.uuid(),
  insertOtherCustomer: run.uuid(),
  insertSuspendedCustomer: run.uuid(),
} as const;

const STATUSES = [
  "open",
  "in_progress",
  "waiting_for_customer",
  "resolved",
  "closed",
] as const;
type Status = (typeof STATUSES)[number];

const TICKET_BY_STATUS: Record<Status, string> = {
  open: ids.ticketOpen,
  in_progress: ids.ticketInProgress,
  waiting_for_customer: ids.ticketWaiting,
  resolved: ids.ticketResolved,
  closed: ids.ticketClosed,
};

const APPROVED_PAIRS: readonly [Status, Status][] = [
  ["open", "in_progress"],
  ["in_progress", "open"],
  ["open", "waiting_for_customer"],
  ["in_progress", "waiting_for_customer"],
  ["waiting_for_customer", "open"],
  ["open", "resolved"],
  ["in_progress", "resolved"],
  ["waiting_for_customer", "resolved"],
  ["resolved", "open"],
  ["resolved", "closed"],
  ["closed", "open"],
];

function isApproved(from: Status, to: Status): boolean {
  return APPROVED_PAIRS.some(([a, b]) => a === from && b === to);
}

const profileIds = [
  ids.ownerA,
  ids.adminA,
  ids.agentA,
  ids.bridgeStaff,
  ids.suspendedA,
  ids.customerA,
  ids.customerB,
  ids.suspendedCustomer,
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
for (const ticketId of [
  ids.ticketOpen,
  ids.ticketInProgress,
  ids.ticketWaiting,
  ids.ticketResolved,
  ids.ticketClosed,
  ids.ticketOrgB,
  ids.insertOk,
  ids.insertBadStatus,
  ids.insertBadPriority,
  ids.insertBadVersion,
  ids.insertStaff,
  ids.insertOtherCustomer,
  ids.insertSuspendedCustomer,
]) {
  run.track("tickets", ticketId);
}

let postgres: pg.Client;

function claimsJsonFor(userId: string): string {
  return JSON.stringify({ sub: userId, role: "authenticated" });
}

type Step = { sql: string; params?: unknown[] };

type TicketStateRow = {
  status: string;
  priority: string;
  version: number;
  organization_id: string;
  customer_user_id: string;
  resolved_at: Date | null;
  closed_at: Date | null;
  updated_at: Date;
};

type AuditRow = {
  organization_id: string;
  ticket_id: string | null;
  actor_user_id: string | null;
  actor_type: string;
  entity_type: string;
  entity_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  created_at: Date;
};

function sqlState(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (typeof current !== "object" || current === null) {
      return undefined;
    }
    const record = current as { code?: unknown; cause?: unknown };
    if (typeof record.code === "string") {
      return record.code;
    }
    current = record.cause;
  }
  return undefined;
}

function isCommitPhase(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { commitPhase?: unknown }).commitPhase === true
  );
}

async function setClaims(client: pg.Client, userId: string): Promise<void> {
  await client.query("select set_config('request.jwt.claims', $1, true)", [
    claimsJsonFor(userId),
  ]);
  await client.query("select set_config('request.jwt.claim.sub', $1, true)", [
    userId,
  ]);
}

// One explicit transaction as tcktr_app with the JWT claims bound, mirroring
// the request path. A deferred constraint error surfaces on COMMIT and is
// wrapped so tests can assert it happened at commit, not on a statement.
async function runAs(userId: string, steps: Step[]): Promise<void> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("begin");
    await client.query("set local role tcktr_app");
    await setClaims(client, userId);
    for (const step of steps) {
      await client.query(step.sql, step.params ?? []);
    }
    try {
      await client.query("commit");
    } catch (error) {
      const wrapped = new Error(
        "deferred constraint failure at commit",
      ) as Error & {
        commitPhase?: boolean;
        cause?: unknown;
      };
      wrapped.commitPhase = true;
      wrapped.cause = error;
      throw wrapped;
    }
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

// Runs as the table owner with the JWT claims bound, so column grants do not
// mask the transition trigger's ownership immutability branch.
async function runAsTableOwner(userId: string, steps: Step[]): Promise<void> {
  const client = new pg.Client({ connectionString: directDatabaseUrl });
  await client.connect();
  try {
    await client.query("begin");
    await setClaims(client, userId);
    for (const step of steps) {
      await client.query(step.sql, step.params ?? []);
    }
    await client.query("rollback");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

async function failureOf(promise: Promise<void>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the transaction to fail");
}

function expectFailurePhase(
  error: unknown,
  commitPhase: boolean,
  expectedSqlState: string,
): void {
  expect(isCommitPhase(error)).toBe(commitPhase);
  expect(sqlState(error)).toBe(expectedSqlState);
}

async function expectNoTicketOrAuditChange(
  ticketId: string,
  before: TicketStateRow,
): Promise<void> {
  expect(await ticketState(ticketId)).toEqual(before);
  expect(await auditRowsFor(ticketId)).toHaveLength(0);
}

function auditStep({
  organizationId = ids.orgA,
  ticketId,
  actorUserId,
  entityType = "ticket",
  entityId,
  eventType,
  payload,
  createdAt,
}: {
  organizationId?: string;
  ticketId: string;
  actorUserId: string;
  entityType?: string;
  entityId: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt?: Date | string;
}): Step {
  const columns =
    "organization_id, ticket_id, actor_user_id, actor_type, entity_type, entity_id, event_type, payload";
  const values = "($1, $2, $3, 'user', $4, $5, $6, $7::jsonb";
  const params: unknown[] = [
    organizationId,
    ticketId,
    actorUserId,
    entityType,
    entityId,
    eventType,
    JSON.stringify(payload),
  ];
  if (createdAt !== undefined) {
    params.push(createdAt);
    return {
      sql: `insert into public.audit_events (${columns}, created_at) values ${values}, $8::timestamptz)`,
      params,
    };
  }
  return {
    sql: `insert into public.audit_events (${columns}) values ${values})`,
    params,
  };
}

function statusAuditStep(
  ticketId: string,
  actorUserId: string,
  from: Status,
  to: Status,
  overrides: Partial<{
    organizationId: string;
    ticketId: string;
    entityType: string;
    entityId: string;
    eventType: string;
    payload: Record<string, unknown>;
    createdAt: Date | string;
  }> = {},
): Step {
  return auditStep({
    organizationId: overrides.organizationId ?? ids.orgA,
    ticketId: overrides.ticketId ?? ticketId,
    actorUserId,
    entityType: overrides.entityType ?? "ticket",
    entityId: overrides.entityId ?? ticketId,
    eventType: overrides.eventType ?? "ticket.status_changed",
    payload: overrides.payload ?? { from_status: from, to_status: to },
    createdAt: overrides.createdAt,
  });
}

function priorityAuditStep(
  ticketId: string,
  actorUserId: string,
  from: string,
  to: string,
  overrides: Partial<{
    ticketId: string;
    entityId: string;
    eventType: string;
    payload: Record<string, unknown>;
  }> = {},
): Step {
  return auditStep({
    ticketId: overrides.ticketId ?? ticketId,
    actorUserId,
    entityId: overrides.entityId ?? ticketId,
    eventType: overrides.eventType ?? "ticket.priority_changed",
    payload: overrides.payload ?? {
      from_priority: from,
      to_priority: to,
    },
  });
}

function publicMessageStep(
  ticketId: string,
  actorUserId: string,
  body = "Customer reply",
): Step {
  return {
    sql: `insert into public.messages
            (organization_id, ticket_id, author_user_id, visibility, body)
          values ($1, $2, $3, 'public', $4)`,
    params: [ids.orgA, ticketId, actorUserId, body],
  };
}

async function ticketState(ticketId: string): Promise<TicketStateRow> {
  const result = await postgres.query<TicketStateRow>(
    `select status, priority, version, organization_id, customer_user_id,
            resolved_at, closed_at, updated_at
       from public.tickets where id = $1`,
    [ticketId],
  );
  return result.rows[0];
}

async function auditRowsFor(ticketId: string): Promise<AuditRow[]> {
  const result = await postgres.query<AuditRow>(
    `select organization_id, ticket_id, actor_user_id, actor_type,
            entity_type, entity_id, event_type, payload, created_at
       from public.audit_events
      where ticket_id = $1
      order by created_at asc, id asc`,
    [ticketId],
  );
  return result.rows;
}

async function messageRowsFor(ticketId: string) {
  const result = await postgres.query<{
    author_user_id: string;
    visibility: string;
    body: string;
  }>(
    `select author_user_id, visibility, body
       from public.messages
      where ticket_id = $1
      order by created_at asc, id asc`,
    [ticketId],
  );
  return result.rows;
}

type BaselineTicket = {
  id: string;
  organization_id: string;
  number: number;
  customer_user_id: string;
  subject: string;
  status: Status;
  priority: string;
  version: number;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  closed_at: string | null;
};

function baselineTicket(
  id: string,
  number: number,
  status: Status,
  overrides: Partial<BaselineTicket> = {},
): BaselineTicket {
  return {
    id,
    organization_id: ids.orgA,
    number,
    customer_user_id: ids.customerA,
    subject: `Schema ${status} ${number}`,
    status,
    priority: "normal",
    version: 1,
    created_at: SEEDED_CREATED_AT,
    updated_at: SEEDED_UPDATED_AT,
    resolved_at: null,
    closed_at: null,
    ...overrides,
  };
}

const baselineTickets: BaselineTicket[] = [
  baselineTicket(ids.ticketOpen, 1, "open"),
  baselineTicket(ids.ticketInProgress, 2, "in_progress"),
  baselineTicket(ids.ticketWaiting, 3, "waiting_for_customer"),
  baselineTicket(ids.ticketResolved, 4, "resolved", {
    resolved_at: "2026-12-02T09:00:00Z",
  }),
  baselineTicket(ids.ticketClosed, 5, "closed", {
    resolved_at: "2026-12-02T09:00:00Z",
    closed_at: "2026-12-02T10:00:00Z",
  }),
  baselineTicket(ids.ticketOrgB, 1, "open", {
    organization_id: ids.orgB,
    customer_user_id: ids.orgBCustomer,
    subject: "Other org schema ticket",
  }),
];

async function resetFixture(): Promise<void> {
  await postgres.query(
    "alter table public.audit_events disable trigger audit_events_append_only",
  );
  try {
    await postgres.query(
      "delete from public.audit_events where organization_id = any($1::uuid[])",
      [organizationIds],
    );
  } finally {
    await postgres.query(
      "alter table public.audit_events enable trigger audit_events_append_only",
    );
  }
  await postgres.query(
    "delete from public.messages where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    "delete from public.tickets where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, subject, status,
        priority, version, created_at, updated_at, resolved_at, closed_at)
     select id, organization_id, number, customer_user_id, subject, status,
            priority, version, created_at, updated_at, resolved_at, closed_at
       from json_to_recordset($1::json) as x(
         id uuid, organization_id uuid, number integer,
         customer_user_id uuid, subject text, status text, priority text,
         version integer, created_at timestamptz, updated_at timestamptz,
         resolved_at timestamptz, closed_at timestamptz
       )`,
    [JSON.stringify(baselineTickets)],
  );
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  const orgASlug = run.slug("schema-a");
  const orgBSlug = run.slug("schema-b");

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Schema Owner'),
       ($2, 'Schema Admin'),
       ($3, 'Schema Agent'),
       ($4, 'Bridge Agent'),
       ($5, 'Suspended Agent'),
       ($6, 'Schema Customer A'),
       ($7, 'Schema Customer B'),
       ($8, 'Suspended Customer'),
       ($9, 'Other Org Owner'),
       ($10, 'Other Org Customer')`,
    profileIds,
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug, next_ticket_number) values
       ($1, 'Schema Org A', $3, 100),
       ($2, 'Schema Org B', $4, 100)`,
    [ids.orgA, ids.orgB, orgASlug, orgBSlug],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3),
       ($2, $4)`,
    [orgASlug, orgBSlug, ids.orgA, ids.orgB],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'),
       ($1, $3, 'admin', 'active'),
       ($1, $4, 'agent', 'active'),
       ($1, $5, 'agent', 'active'),
       ($10, $5, 'agent', 'active'),
       ($1, $6, 'agent', 'suspended'),
       ($1, $7, 'customer', 'active'),
       ($1, $8, 'customer', 'active'),
       ($1, $9, 'customer', 'suspended'),
       ($10, $11, 'owner', 'active'),
       ($10, $12, 'customer', 'active')`,
    [
      ids.orgA,
      ids.ownerA,
      ids.adminA,
      ids.agentA,
      ids.bridgeStaff,
      ids.suspendedA,
      ids.customerA,
      ids.customerB,
      ids.suspendedCustomer,
      ids.orgB,
      ids.orgBOwner,
      ids.orgBCustomer,
    ],
  );
});

beforeEach(async () => {
  await resetFixture();
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
});

describe("ticket status transition mirror: all 25 staff pairs", () => {
  it.each(
    STATUSES.flatMap((from) =>
      STATUSES.map((to) => [from, to] as [Status, Status]),
    ),
  )("staff %s -> %s", async (from, to) => {
    const ticketId = TICKET_BY_STATUS[from];
    const before = await ticketState(ticketId);

    if (from === to) {
      await runAs(ids.ownerA, [
        {
          sql: "update public.tickets set status = $1 where id = $2",
          params: [to, ticketId],
        },
      ]);

      const after = await ticketState(ticketId);
      expect(after).toMatchObject({
        status: from,
        priority: before.priority,
        version: before.version,
        organization_id: before.organization_id,
        customer_user_id: before.customer_user_id,
      });
      expect(await auditRowsFor(ticketId)).toHaveLength(0);
      return;
    }

    if (isApproved(from, to)) {
      await runAs(ids.ownerA, [
        {
          sql: "update public.tickets set status = $1, version = $2 where id = $3",
          params: [to, before.version + 1, ticketId],
        },
        statusAuditStep(ticketId, ids.ownerA, from, to),
      ]);

      const after = await ticketState(ticketId);
      expect(after).toMatchObject({
        status: to,
        priority: before.priority,
        version: before.version + 1,
        organization_id: before.organization_id,
        customer_user_id: before.customer_user_id,
      });
      const audits = await auditRowsFor(ticketId);
      expect(audits).toEqual([
        {
          organization_id: ids.orgA,
          ticket_id: ticketId,
          actor_user_id: ids.ownerA,
          actor_type: "user",
          entity_type: "ticket",
          entity_id: ticketId,
          event_type: "ticket.status_changed",
          payload: { from_status: from, to_status: to },
          created_at: expect.any(Date),
        },
      ]);
      return;
    }

    const error = await failureOf(
      runAs(ids.ownerA, [
        {
          sql: "update public.tickets set status = $1, version = $2 where id = $3",
          params: [to, before.version + 1, ticketId],
        },
      ]),
    );
    expectFailurePhase(error, false, "23514");
    await expectNoTicketOrAuditChange(ticketId, before);
  });

  it("rejects self-pair updates that change version", async () => {
    for (const status of STATUSES) {
      const ticketId = TICKET_BY_STATUS[status];
      const before = await ticketState(ticketId);
      const error = await failureOf(
        runAs(ids.ownerA, [
          {
            sql: "update public.tickets set status = $1, version = $2 where id = $3",
            params: [status, before.version + 1, ticketId],
          },
        ]),
      );
      expectFailurePhase(error, false, "23514");
      await expectNoTicketOrAuditChange(ticketId, before);
    }
  });

  it("rejects self-pair updates that change organization or customer", async () => {
    const before = await ticketState(ids.ticketOpen);

    const customerError = await failureOf(
      runAs(ids.ownerA, [
        {
          sql: "update public.tickets set status = 'open', customer_user_id = $1 where id = $2",
          params: [ids.customerB, ids.ticketOpen],
        },
      ]),
    );
    expectFailurePhase(customerError, false, "42501");
    expect(await ticketState(ids.ticketOpen)).toEqual(before);

    const orgError = await failureOf(
      runAs(ids.bridgeStaff, [
        {
          sql: `update public.tickets
                   set status = 'open', organization_id = $1, customer_user_id = $2
                 where id = $3`,
          params: [ids.orgB, ids.orgBCustomer, ids.ticketOpen],
        },
      ]),
    );
    expectFailurePhase(orgError, false, "42501");
    await expectNoTicketOrAuditChange(ids.ticketOpen, before);
  });
});

describe("ticket INSERT validation mirror", () => {
  function insertStep(
    id: string,
    customerUserId: string,
    status: string,
    priority: string,
    version: number,
  ): Step {
    return {
      sql: `insert into public.tickets
              (id, organization_id, customer_user_id, subject, status, priority, version)
            values ($1, $2, $3, 'Inserted ticket', $4, $5, $6)`,
      params: [id, ids.orgA, customerUserId, status, priority, version],
    };
  }

  it("commits an active customer's open/normal/version-1 insert", async () => {
    await runAs(ids.customerA, [
      insertStep(ids.insertOk, ids.customerA, "open", "normal", 1),
    ]);

    expect(await ticketState(ids.insertOk)).toMatchObject({
      status: "open",
      priority: "normal",
      version: 1,
      organization_id: ids.orgA,
      customer_user_id: ids.customerA,
    });
  });

  it.each([
    ["status", "in_progress", "normal", 1, ids.insertBadStatus],
    ["priority", "open", "high", 1, ids.insertBadPriority],
    ["version", "open", "normal", 2, ids.insertBadVersion],
  ] as const)(
    "rejects an insert with non-initial %s with 23514",
    async (_label, status, priority, version, ticketId) => {
      const error = await failureOf(
        runAs(ids.customerA, [
          insertStep(ticketId, ids.customerA, status, priority, version),
        ]),
      );
      expectFailurePhase(error, false, "23514");
      const rows = await postgres.query(
        "select 1 from public.tickets where id = $1",
        [ticketId],
      );
      expect(rows.rows).toHaveLength(0);
    },
  );

  it("keeps the existing 42501 barriers for staff, another customer and a suspended customer", async () => {
    const cases = [
      [ids.ownerA, ids.insertStaff],
      [ids.customerB, ids.insertOtherCustomer],
      [ids.suspendedCustomer, ids.insertSuspendedCustomer],
    ] as const;

    for (const [actor, ticketId] of cases) {
      const error = await failureOf(
        runAs(actor, [
          insertStep(ticketId, ids.customerA, "open", "normal", 1),
        ]),
      );
      expectFailurePhase(error, false, "42501");
      const rows = await postgres.query(
        "select 1 from public.tickets where id = $1",
        [ticketId],
      );
      expect(rows.rows).toHaveLength(0);
    }

    const suspendedError = await failureOf(
      runAs(ids.suspendedCustomer, [
        insertStep(
          ids.insertSuspendedCustomer,
          ids.suspendedCustomer,
          "open",
          "normal",
          1,
        ),
      ]),
    );
    expectFailurePhase(suspendedError, false, "42501");
  });
});

describe("validation mirror: combined changes, version and ownership", () => {
  it("accepts a combined status and priority change with both audits", async () => {
    const before = await ticketState(ids.ticketOpen);
    await runAs(ids.ownerA, [
      {
        sql: `update public.tickets
                 set status = 'in_progress', priority = 'high', version = $1
               where id = $2`,
        params: [before.version + 1, ids.ticketOpen],
      },
      statusAuditStep(ids.ticketOpen, ids.ownerA, "open", "in_progress"),
      priorityAuditStep(ids.ticketOpen, ids.ownerA, "normal", "high"),
    ]);

    expect(await ticketState(ids.ticketOpen)).toMatchObject({
      status: "in_progress",
      priority: "high",
      version: before.version + 1,
    });
    const audits = await auditRowsFor(ids.ticketOpen);
    expect(audits).toHaveLength(2);
    expect(
      audits.map((row) => ({ type: row.event_type, payload: row.payload })),
    ).toEqual(
      expect.arrayContaining([
        {
          type: "ticket.status_changed",
          payload: { from_status: "open", to_status: "in_progress" },
        },
        {
          type: "ticket.priority_changed",
          payload: { from_priority: "normal", to_priority: "high" },
        },
      ]),
    );
  });

  it("rejects a combined change when the new status is closed", async () => {
    const before = await ticketState(ids.ticketResolved);
    const error = await failureOf(
      runAs(ids.ownerA, [
        {
          sql: `update public.tickets
                   set status = 'closed', priority = 'high', version = $1
                 where id = $2`,
          params: [before.version + 1, ids.ticketResolved],
        },
        statusAuditStep(ids.ticketResolved, ids.ownerA, "resolved", "closed"),
        priorityAuditStep(ids.ticketResolved, ids.ownerA, "normal", "high"),
      ]),
    );
    expectFailurePhase(error, false, "23514");
    await expectNoTicketOrAuditChange(ids.ticketResolved, before);
  });

  it("rejects a combined change when the old status is closed", async () => {
    const before = await ticketState(ids.ticketClosed);
    const error = await failureOf(
      runAs(ids.ownerA, [
        {
          sql: `update public.tickets
                   set status = 'open', priority = 'high', version = $1
                 where id = $2`,
          params: [before.version + 1, ids.ticketClosed],
        },
        statusAuditStep(ids.ticketClosed, ids.ownerA, "closed", "open"),
        priorityAuditStep(ids.ticketClosed, ids.ownerA, "normal", "high"),
      ]),
    );
    expectFailurePhase(error, false, "23514");
    await expectNoTicketOrAuditChange(ids.ticketClosed, before);
  });

  it("rejects a customer combined reply pair and priority change with 42501", async () => {
    const before = await ticketState(ids.ticketWaiting);
    const error = await failureOf(
      runAs(ids.customerA, [
        {
          sql: `update public.tickets
                   set status = 'open', priority = 'high', version = $1
                 where id = $2`,
          params: [before.version + 1, ids.ticketWaiting],
        },
        statusAuditStep(
          ids.ticketWaiting,
          ids.customerA,
          "waiting_for_customer",
          "open",
        ),
        priorityAuditStep(ids.ticketWaiting, ids.customerA, "normal", "high"),
      ]),
    );
    expectFailurePhase(error, false, "42501");
    await expectNoTicketOrAuditChange(ids.ticketWaiting, before);
  });

  it("rejects a distinct update without a version bump", async () => {
    const before = await ticketState(ids.ticketOpen);
    const error = await failureOf(
      runAs(ids.ownerA, [
        {
          sql: "update public.tickets set status = 'in_progress' where id = $1",
          params: [ids.ticketOpen],
        },
        statusAuditStep(ids.ticketOpen, ids.ownerA, "open", "in_progress"),
      ]),
    );
    expectFailurePhase(error, false, "23514");
    await expectNoTicketOrAuditChange(ids.ticketOpen, before);
  });

  it("rejects distinct updates that change customer or organization", async () => {
    const before = await ticketState(ids.ticketOpen);

    const customerError = await failureOf(
      runAs(ids.ownerA, [
        {
          sql: `update public.tickets
                   set status = 'in_progress', version = $1, customer_user_id = $2
                 where id = $3`,
          params: [before.version + 1, ids.customerB, ids.ticketOpen],
        },
        statusAuditStep(ids.ticketOpen, ids.ownerA, "open", "in_progress"),
      ]),
    );
    expectFailurePhase(customerError, false, "42501");
    expect(await ticketState(ids.ticketOpen)).toEqual(before);

    const orgError = await failureOf(
      runAs(ids.bridgeStaff, [
        {
          sql: `update public.tickets
                   set status = 'in_progress', version = $1,
                       organization_id = $2, customer_user_id = $3
                 where id = $4`,
          params: [
            before.version + 1,
            ids.orgB,
            ids.orgBCustomer,
            ids.ticketOpen,
          ],
        },
        statusAuditStep(ids.ticketOpen, ids.bridgeStaff, "open", "in_progress"),
      ]),
    );
    expectFailurePhase(orgError, false, "42501");
    await expectNoTicketOrAuditChange(ids.ticketOpen, before);
  });
});

describe("trusted direct path ownership immutability guard", () => {
  it("rejects customer ownership change with a status and version update with 23514", async () => {
    const before = await ticketState(ids.ticketOpen);
    const error = await failureOf(
      runAsTableOwner(ids.ownerA, [
        {
          sql: `update public.tickets
                   set status = 'in_progress', version = $1, customer_user_id = $2
                 where id = $3`,
          params: [before.version + 1, ids.customerB, ids.ticketOpen],
        },
      ]),
    );
    expectFailurePhase(error, false, "23514");
    await expectNoTicketOrAuditChange(ids.ticketOpen, before);
  });

  it("rejects organization ownership change with a status and version update with 23514", async () => {
    const before = await ticketState(ids.ticketOpen);
    const error = await failureOf(
      runAsTableOwner(ids.ownerA, [
        {
          sql: `update public.tickets
                   set status = 'in_progress', version = $1,
                       organization_id = $2, customer_user_id = $3,
                       assignee_user_id = null
                 where id = $4`,
          params: [
            before.version + 1,
            ids.orgB,
            ids.orgBCustomer,
            ids.ticketOpen,
          ],
        },
      ]),
    );
    expectFailurePhase(error, false, "23514");
    await expectNoTicketOrAuditChange(ids.ticketOpen, before);
  });
});

describe("validation mirror: customer reply pairs and priority", () => {
  it.each([
    ["waiting_for_customer", ids.ticketWaiting],
    ["resolved", ids.ticketResolved],
  ] as const)(
    "accepts customer reply reopen from %s with audit and same-transaction public message",
    async (from, ticketId) => {
      const before = await ticketState(ticketId);
      await runAs(ids.customerA, [
        {
          sql: "update public.tickets set status = 'open', resolved_at = null, closed_at = null, version = $1 where id = $2",
          params: [before.version + 1, ticketId],
        },
        publicMessageStep(ticketId, ids.customerA),
        statusAuditStep(ticketId, ids.customerA, from, "open"),
      ]);

      expect(await ticketState(ticketId)).toMatchObject({
        status: "open",
        version: before.version + 1,
      });
      expect(await messageRowsFor(ticketId)).toEqual([
        {
          author_user_id: ids.customerA,
          visibility: "public",
          body: "Customer reply",
        },
      ]);
      const audits = await auditRowsFor(ticketId);
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        actor_user_id: ids.customerA,
        event_type: "ticket.status_changed",
        payload: { from_status: from, to_status: "open" },
        created_at: expect.any(Date),
      });
    },
  );

  it("rejects a customer reply pair without a same-transaction public message even with a forged audit", async () => {
    const before = await ticketState(ids.ticketWaiting);
    const error = await failureOf(
      runAs(ids.customerA, [
        {
          sql: "update public.tickets set status = 'open', version = $1 where id = $2",
          params: [before.version + 1, ids.ticketWaiting],
        },
        statusAuditStep(
          ids.ticketWaiting,
          ids.customerA,
          "waiting_for_customer",
          "open",
        ),
      ]),
    );
    expectFailurePhase(error, true, "23514");
    await expectNoTicketOrAuditChange(ids.ticketWaiting, before);
    expect(await messageRowsFor(ids.ticketWaiting)).toHaveLength(0);
  });

  it("rejects customer non-reply staff transitions and closed reopen with 42501", async () => {
    for (const [from, to] of APPROVED_PAIRS) {
      const isReplyPair =
        to === "open" &&
        (from === "waiting_for_customer" || from === "resolved");
      if (isReplyPair) {
        continue;
      }
      const ticketId = TICKET_BY_STATUS[from];
      const before = await ticketState(ticketId);
      const error = await failureOf(
        runAs(ids.customerA, [
          {
            sql: "update public.tickets set status = $1, version = $2 where id = $3",
            params: [to, before.version + 1, ticketId],
          },
          statusAuditStep(ticketId, ids.customerA, from, to),
        ]),
      );
      expectFailurePhase(error, false, "42501");
      await expectNoTicketOrAuditChange(ticketId, before);
    }

    const before = await ticketState(ids.ticketClosed);
    const closedError = await failureOf(
      runAs(ids.customerA, [
        {
          sql: "update public.tickets set status = 'open', version = $1 where id = $2",
          params: [before.version + 1, ids.ticketClosed],
        },
        statusAuditStep(ids.ticketClosed, ids.customerA, "closed", "open"),
      ]),
    );
    expectFailurePhase(closedError, false, "42501");
    await expectNoTicketOrAuditChange(ids.ticketClosed, before);
  });

  it("accepts a staff priority change on a non-closed ticket with one priority audit", async () => {
    const before = await ticketState(ids.ticketOpen);
    await runAs(ids.ownerA, [
      {
        sql: "update public.tickets set priority = 'high', version = $1 where id = $2",
        params: [before.version + 1, ids.ticketOpen],
      },
      priorityAuditStep(ids.ticketOpen, ids.ownerA, "normal", "high"),
    ]);

    const after = await ticketState(ids.ticketOpen);
    expect(after).toMatchObject({
      status: "open",
      priority: "high",
      version: before.version + 1,
    });
    expect(await auditRowsFor(ids.ticketOpen)).toEqual([
      {
        organization_id: ids.orgA,
        ticket_id: ids.ticketOpen,
        actor_user_id: ids.ownerA,
        actor_type: "user",
        entity_type: "ticket",
        entity_id: ids.ticketOpen,
        event_type: "ticket.priority_changed",
        payload: { from_priority: "normal", to_priority: "high" },
        created_at: expect.any(Date),
      },
    ]);
  });

  it("rejects a priority change on a closed ticket with 23514", async () => {
    const before = await ticketState(ids.ticketClosed);
    const error = await failureOf(
      runAs(ids.ownerA, [
        {
          sql: "update public.tickets set priority = 'high', version = $1 where id = $2",
          params: [before.version + 1, ids.ticketClosed],
        },
        priorityAuditStep(ids.ticketClosed, ids.ownerA, "normal", "high"),
      ]),
    );
    expectFailurePhase(error, false, "23514");
    await expectNoTicketOrAuditChange(ids.ticketClosed, before);
  });

  it("rejects a customer priority change on a non-closed ticket with 42501", async () => {
    const before = await ticketState(ids.ticketOpen);
    const error = await failureOf(
      runAs(ids.customerA, [
        {
          sql: "update public.tickets set priority = 'high', version = $1 where id = $2",
          params: [before.version + 1, ids.ticketOpen],
        },
        priorityAuditStep(ids.ticketOpen, ids.customerA, "normal", "high"),
      ]),
    );
    expectFailurePhase(error, false, "42501");
    await expectNoTicketOrAuditChange(ids.ticketOpen, before);
  });
});

describe("deferred audit constraint trigger", () => {
  const validUpdate: Step = {
    sql: "update public.tickets set status = 'in_progress', version = 2 where id = $1",
    params: [ids.ticketOpen],
  };

  it("accepts one exact same-transaction event with created_at present", async () => {
    await runAs(ids.ownerA, [
      validUpdate,
      statusAuditStep(ids.ticketOpen, ids.ownerA, "open", "in_progress"),
    ]);

    const audits = await auditRowsFor(ids.ticketOpen);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actor_user_id: ids.ownerA,
      created_at: expect.any(Date),
    });
  });

  it.each([
    ["missing", [] as Step[]],
    [
      "duplicated",
      [
        statusAuditStep(ids.ticketOpen, ids.ownerA, "open", "in_progress"),
        statusAuditStep(ids.ticketOpen, ids.ownerA, "open", "in_progress"),
      ],
    ],
    [
      "wrong from",
      [
        statusAuditStep(
          ids.ticketOpen,
          ids.ownerA,
          "in_progress",
          "in_progress",
        ),
      ],
    ],
    [
      "wrong to",
      [statusAuditStep(ids.ticketOpen, ids.ownerA, "open", "resolved")],
    ],
    [
      "wrong event type",
      [priorityAuditStep(ids.ticketOpen, ids.ownerA, "open", "in_progress")],
    ],
    [
      "extra payload keys",
      [
        statusAuditStep(ids.ticketOpen, ids.ownerA, "open", "in_progress", {
          payload: {
            from_status: "open",
            to_status: "in_progress",
            extra: true,
          },
        }),
      ],
    ],
    [
      "bound to another ticket in the same org",
      [
        statusAuditStep(ids.ticketOpen, ids.ownerA, "open", "in_progress", {
          ticketId: ids.ticketInProgress,
          entityId: ids.ticketInProgress,
        }),
      ],
    ],
  ])(
    "rejects %s at commit with 23514 and rolls back",
    async (_label, extraSteps) => {
      const before = await ticketState(ids.ticketOpen);
      const error = await failureOf(
        runAs(ids.ownerA, [validUpdate, ...extraSteps]),
      );
      expectFailurePhase(error, true, "23514");
      await expectNoTicketOrAuditChange(ids.ticketOpen, before);
    },
  );

  it("rejects a mismatched entity_id at insert with 23514 before commit", async () => {
    const before = await ticketState(ids.ticketOpen);
    const error = await failureOf(
      runAs(ids.ownerA, [
        validUpdate,
        statusAuditStep(ids.ticketOpen, ids.ownerA, "open", "in_progress", {
          entityId: ids.ticketInProgress,
        }),
      ]),
    );
    expectFailurePhase(error, false, "23514");
    await expectNoTicketOrAuditChange(ids.ticketOpen, before);
  });

  it("rejects a wrong-actor audit insert with RLS 42501 before commit", async () => {
    const before = await ticketState(ids.ticketOpen);
    const error = await failureOf(
      runAs(ids.ownerA, [
        validUpdate,
        statusAuditStep(ids.ticketOpen, ids.adminA, "open", "in_progress"),
      ]),
    );
    expectFailurePhase(error, false, "42501");
    await expectNoTicketOrAuditChange(ids.ticketOpen, before);
  });

  it("rejects a wrong-org audit insert with RLS 42501 before commit", async () => {
    const before = await ticketState(ids.ticketOpen);
    const error = await failureOf(
      runAs(ids.ownerA, [
        validUpdate,
        statusAuditStep(ids.ticketOpen, ids.ownerA, "open", "in_progress", {
          organizationId: ids.orgB,
        }),
      ]),
    );
    expectFailurePhase(error, false, "42501");
    await expectNoTicketOrAuditChange(ids.ticketOpen, before);
  });

  it("does not satisfy a later update with an identical audit from a prior transaction, even with matching created_at", async () => {
    const later = new pg.Client({ connectionString: databaseUrl });
    await later.connect();
    try {
      await later.query("begin");
      await later.query("set local role tcktr_app");
      await setClaims(later, ids.ownerA);
      const timestampResult = await later.query<{ ts: Date }>(
        "select now() as ts",
      );
      const laterTimestamp = timestampResult.rows[0].ts;

      await runAs(ids.ownerA, [
        statusAuditStep(ids.ticketOpen, ids.ownerA, "open", "in_progress", {
          createdAt: laterTimestamp,
        }),
      ]);

      await later.query(
        "update public.tickets set status = 'in_progress', version = 2 where id = $1",
        [ids.ticketOpen],
      );

      const commitError = await later.query("commit").then(
        () => null,
        (caught: unknown) => caught,
      );
      expect(commitError).not.toBeNull();
      expect(sqlState(commitError)).toBe("23514");
      await later.query("rollback").catch(() => undefined);
    } finally {
      await later.end();
    }

    const state = await ticketState(ids.ticketOpen);
    expect(state).toMatchObject({
      status: "open",
      version: 1,
    });
    expect(await auditRowsFor(ids.ticketOpen)).toHaveLength(1);
  });
});

describe("change-audit trigger definition", () => {
  // Deployed source-shape guard. It proves the total-count queries carry the
  // organization predicate; it is not proof that the planner chooses an index
  // or that runtime performance is improved.
  it("scopes both total-count queries to the ticket's organization", async () => {
    const result = await postgres.query<{ prosrc: string }>(
      `select p.prosrc
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private'
          and p.proname = 'enforce_ticket_change_audit'`,
    );
    expect(result.rows).toHaveLength(1);

    const source = result.rows[0].prosrc
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();

    // Slice out the complete statement that assigns the variable, from its
    // SELECT through the terminating semicolon, so an omitted, extra or
    // reordered predicate fails the exact comparison below.
    const totalCountStatement = (variable: string): string => {
      const marker = `into ${variable} `;
      const markerIndex = source.indexOf(marker);
      expect(markerIndex, variable).toBeGreaterThanOrEqual(0);
      const start = source.lastIndexOf("select", markerIndex);
      const end = source.indexOf(";", markerIndex);
      expect(start, variable).toBeGreaterThanOrEqual(0);
      expect(end, variable).toBeGreaterThan(markerIndex);
      return source.slice(start, end + 1).trim();
    };

    expect(totalCountStatement("v_status_total")).toBe(
      "select count(*) into v_status_total from public.audit_events a where a.xmin = (pg_current_xact_id()::text)::xid and a.organization_id = old.organization_id and a.ticket_id = old.id and a.event_type = 'ticket.status_changed';",
    );
    expect(totalCountStatement("v_priority_total")).toBe(
      "select count(*) into v_priority_total from public.audit_events a where a.xmin = (pg_current_xact_id()::text)::xid and a.organization_id = old.organization_id and a.ticket_id = old.id and a.event_type = 'ticket.priority_changed';",
    );
  });
});

describe("repeat cycles across separate transactions", () => {
  it("commits repeated status cycles by the same actor and pair", async () => {
    await runAs(ids.ownerA, [
      {
        sql: "update public.tickets set status = 'open', version = 2 where id = $1",
        params: [ids.ticketResolved],
      },
      statusAuditStep(ids.ticketResolved, ids.ownerA, "resolved", "open"),
    ]);
    await runAs(ids.ownerA, [
      {
        sql: "update public.tickets set status = 'resolved', version = 3 where id = $1",
        params: [ids.ticketResolved],
      },
      statusAuditStep(ids.ticketResolved, ids.ownerA, "open", "resolved"),
    ]);
    await runAs(ids.ownerA, [
      {
        sql: "update public.tickets set status = 'open', version = 4 where id = $1",
        params: [ids.ticketResolved],
      },
      statusAuditStep(ids.ticketResolved, ids.ownerA, "resolved", "open"),
    ]);

    expect(await ticketState(ids.ticketResolved)).toMatchObject({
      status: "open",
      version: 4,
    });
    const audits = await auditRowsFor(ids.ticketResolved);
    expect(audits).toHaveLength(3);
    expect(audits.map((row) => row.payload)).toEqual([
      { from_status: "resolved", to_status: "open" },
      { from_status: "open", to_status: "resolved" },
      { from_status: "resolved", to_status: "open" },
    ]);
  });

  it("commits repeated priority cycles by the same actor", async () => {
    const transitions: [string, string, number][] = [
      ["normal", "low", 2],
      ["low", "high", 3],
      ["high", "low", 4],
      ["low", "high", 5],
    ];
    for (const [from, to, version] of transitions) {
      await runAs(ids.ownerA, [
        {
          sql: "update public.tickets set priority = $1, version = $2 where id = $3",
          params: [to, version, ids.ticketOpen],
        },
        priorityAuditStep(ids.ticketOpen, ids.ownerA, from, to),
      ]);
    }

    expect(await ticketState(ids.ticketOpen)).toMatchObject({
      status: "open",
      priority: "high",
      version: 5,
    });
    const audits = await auditRowsFor(ids.ticketOpen);
    expect(audits).toHaveLength(4);
    expect(audits.map((row) => row.payload)).toEqual([
      { from_priority: "normal", to_priority: "low" },
      { from_priority: "low", to_priority: "high" },
      { from_priority: "high", to_priority: "low" },
      { from_priority: "low", to_priority: "high" },
    ]);
  });

  it("commits repeated customer reply reopen cycles across transactions", async () => {
    await runAs(ids.customerA, [
      {
        sql: "update public.tickets set status = 'open', version = 2 where id = $1",
        params: [ids.ticketWaiting],
      },
      publicMessageStep(ids.ticketWaiting, ids.customerA, "First reopen"),
      statusAuditStep(
        ids.ticketWaiting,
        ids.customerA,
        "waiting_for_customer",
        "open",
      ),
    ]);
    await runAs(ids.ownerA, [
      {
        sql: `update public.tickets
                 set status = 'waiting_for_customer', version = 3
               where id = $1`,
        params: [ids.ticketWaiting],
      },
      statusAuditStep(
        ids.ticketWaiting,
        ids.ownerA,
        "open",
        "waiting_for_customer",
      ),
    ]);
    await runAs(ids.customerA, [
      {
        sql: "update public.tickets set status = 'open', version = 4 where id = $1",
        params: [ids.ticketWaiting],
      },
      publicMessageStep(ids.ticketWaiting, ids.customerA, "Second reopen"),
      statusAuditStep(
        ids.ticketWaiting,
        ids.customerA,
        "waiting_for_customer",
        "open",
      ),
    ]);

    expect(await ticketState(ids.ticketWaiting)).toMatchObject({
      status: "open",
      version: 4,
    });
    expect(await messageRowsFor(ids.ticketWaiting)).toHaveLength(2);
    const audits = await auditRowsFor(ids.ticketWaiting);
    expect(audits).toHaveLength(3);
    expect(audits.map((row) => row.payload)).toEqual([
      { from_status: "waiting_for_customer", to_status: "open" },
      { from_status: "open", to_status: "waiting_for_customer" },
      { from_status: "waiting_for_customer", to_status: "open" },
    ]);
  });
});
