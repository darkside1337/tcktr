import { randomUUID } from "node:crypto";
import { SQL, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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
  ConflictError,
  ForbiddenError,
  InvalidTicketChangeError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
  VersionConflictError,
} from "@/lib/observability/errors";
import { createIntegrationRun } from "@/tests/support/integration-run";
import { createReply } from "@/features/conversations/mutations";
import type { ReplyInput } from "@/features/conversations/schemas";
import {
  assignTicket,
  updateTicket,
  updateTicketInTransaction,
} from "@/features/tickets/mutations";
import {
  claimsFor,
  sqlState,
  waitForApplicationLock,
} from "@/tests/support/attachments";

const databaseUrl = process.env.DATABASE_URL;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!databaseUrl || !directDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("ticket-status");
const APP_NAME = `ticket-status-${run.id}`;
const RESOLVED_SENTINEL = "2026-12-02T09:00:00.000Z";
const CLOSED_SENTINEL = "2026-12-02T10:00:00.000Z";
const SEEDED_CREATED_AT = "2026-12-01T10:00:00Z";
const SEEDED_UPDATED_AT = "2026-12-01T11:00:00Z";

const ids = {
  ownerA: run.uuid(),
  adminA: run.uuid(),
  agentA: run.uuid(),
  suspendedA: run.uuid(),
  removedA: run.uuid(),
  customerA: run.uuid(),
  suspendedCustomer: run.uuid(),
  customerB: run.uuid(),
  orgBOwner: run.uuid(),
  orgBCustomer: run.uuid(),
  nonMember: run.uuid(),
  orgA: run.uuid(),
  orgB: run.uuid(),
  ticketOpen: run.uuid(),
  ticketInProgress: run.uuid(),
  ticketWaiting: run.uuid(),
  ticketResolved: run.uuid(),
  ticketClosed: run.uuid(),
  ticketRace: run.uuid(),
  ticketAtomic: run.uuid(),
  ticketOrgB: run.uuid(),
} as const;

const STATUSES = [
  "open",
  "in_progress",
  "waiting_for_customer",
  "resolved",
  "closed",
] as const;
type Status = (typeof STATUSES)[number];
type Priority = "low" | "normal" | "high" | "urgent";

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

const ALL_PAIRS = STATUSES.flatMap((from) =>
  STATUSES.map((to) => [from, to] as [Status, Status]),
);

const UNAPPROVED_PAIRS = ALL_PAIRS.filter(
  ([from, to]) => !APPROVED_PAIRS.some(([a, b]) => a === from && b === to),
);

const profileIds = [
  ids.ownerA,
  ids.adminA,
  ids.agentA,
  ids.suspendedA,
  ids.removedA,
  ids.customerA,
  ids.suspendedCustomer,
  ids.customerB,
  ids.orgBOwner,
  ids.orgBCustomer,
  ids.nonMember,
];
const organizationIds = [ids.orgA, ids.orgB];

for (const profileId of profileIds) {
  run.trackProfile(profileId);
}
for (const organizationId of organizationIds) {
  run.trackOrganization(organizationId);
}

let postgres: pg.Client;

type TicketStateRow = {
  status: string;
  priority: string;
  version: number;
  organization_id: string;
  customer_user_id: string;
  assignee_user_id: string | null;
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

function iso(value: Date | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

function pgMessage(error: unknown): string {
  const messages: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current; depth += 1) {
    if (typeof current !== "object" || current === null) break;
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string") messages.push(message);
    current = (current as { cause?: unknown }).cause;
  }
  return messages.join(" | ");
}

function replyInput({
  body,
  ...overrides
}: Partial<ReplyInput> & { body: string }): ReplyInput {
  return {
    body,
    visibility: "public",
    idempotencyKey: randomUUID(),
    version: 1,
    ...overrides,
  };
}

async function clearRateLimitCounters(): Promise<void> {
  await postgres.query(
    "delete from private.rate_limit_counters where user_id = any($1::uuid[])",
    [profileIds],
  );
}

type BaselineTicket = {
  id: string;
  organization_id: string;
  number: number;
  customer_user_id: string;
  subject: string;
  status: Status;
  priority: Priority;
  version: number;
  created_at: string;
  updated_at: string;
  resolved_at: string;
  closed_at: string;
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
    subject: `Status ${status} ${number}`,
    status,
    priority: "normal",
    version: 1,
    created_at: SEEDED_CREATED_AT,
    updated_at: SEEDED_UPDATED_AT,
    resolved_at: RESOLVED_SENTINEL,
    closed_at: CLOSED_SENTINEL,
    ...overrides,
  };
}

const baselineTickets: BaselineTicket[] = [
  baselineTicket(ids.ticketOpen, 1, "open"),
  baselineTicket(ids.ticketInProgress, 2, "in_progress"),
  baselineTicket(ids.ticketWaiting, 3, "waiting_for_customer"),
  baselineTicket(ids.ticketResolved, 4, "resolved"),
  baselineTicket(ids.ticketClosed, 5, "closed"),
  baselineTicket(ids.ticketRace, 6, "open"),
  baselineTicket(ids.ticketAtomic, 7, "open"),
  baselineTicket(ids.ticketOrgB, 1, "open", {
    organization_id: ids.orgB,
    customer_user_id: ids.orgBCustomer,
    subject: "Other org status ticket",
  }),
];

for (const ticket of baselineTickets) {
  run.track("tickets", ticket.id);
}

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
    "delete from public.notifications where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    "delete from public.messages where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    "delete from public.tickets where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  await clearRateLimitCounters();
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
  configureTestPool({ max: 1, applicationName: APP_NAME });
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  const orgASlug = run.slug("status-a");
  const orgBSlug = run.slug("status-b");

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Status Owner'),
       ($2, 'Status Admin'),
       ($3, 'Status Agent'),
       ($4, 'Suspended Agent'),
       ($5, 'Removed Agent'),
       ($6, 'Status Customer A'),
       ($7, 'Suspended Customer'),
       ($8, 'Status Customer B'),
       ($9, 'Other Org Owner'),
       ($10, 'Other Org Customer'),
       ($11, 'Non Member')`,
    profileIds,
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug, next_ticket_number) values
       ($1, 'Status Org A', $3, 100),
       ($2, 'Status Org B', $4, 100)`,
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
       ($1, $5, 'agent', 'suspended'),
       ($1, $6, 'agent', 'removed'),
       ($1, $7, 'customer', 'active'),
       ($1, $8, 'customer', 'suspended'),
       ($1, $9, 'customer', 'active'),
       ($10, $11, 'owner', 'active'),
       ($10, $12, 'customer', 'active')`,
    [
      ids.orgA,
      ids.ownerA,
      ids.adminA,
      ids.agentA,
      ids.suspendedA,
      ids.removedA,
      ids.customerA,
      ids.suspendedCustomer,
      ids.customerB,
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
  try {
    await getPool().end();
  } finally {
    resetTestPoolConfig();
  }
});

async function ticketState(ticketId: string): Promise<TicketStateRow> {
  const result = await postgres.query<TicketStateRow>(
    `select status, priority, version, organization_id, customer_user_id,
            assignee_user_id, resolved_at, closed_at, updated_at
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

async function messageCount(ticketId: string): Promise<number> {
  const result = await postgres.query<{ total: string }>(
    "select count(*)::text as total from public.messages where ticket_id = $1",
    [ticketId],
  );
  return Number(result.rows[0].total);
}

// S-09 fan-out: notifications are written in the triggering transaction.
async function notificationCount(ticketId: string): Promise<number> {
  const result = await postgres.query<{ total: string }>(
    "select count(*)::text as total from public.notifications where ticket_id = $1",
    [ticketId],
  );
  return Number(result.rows[0].total);
}

async function notificationTypeCounts(
  ticketId: string,
): Promise<Record<string, number>> {
  const result = await postgres.query<{ type: string; total: string }>(
    `select type, count(*)::text as total
       from public.notifications
      where ticket_id = $1
      group by type
      order by type`,
    [ticketId],
  );
  return Object.fromEntries(
    result.rows.map((row) => [row.type, Number(row.total)]),
  );
}

function statusInput(status: Status, version: number) {
  return { field: "status" as const, status, version };
}

function priorityInput(priority: Priority, version: number) {
  return { field: "priority" as const, priority, version };
}

describe("updateTicket approved staff transitions", () => {
  it.each(APPROVED_PAIRS)(
    "%s -> %s succeeds with version + 1, exact timestamps and one audit",
    async (from, to) => {
      const ticketId = TICKET_BY_STATUS[from];
      const before = await ticketState(ticketId);

      const result = await updateTicket(
        claimsFor(ids.ownerA),
        ids.orgA,
        ticketId,
        statusInput(to, 1),
      );

      expect(result).toEqual({
        status: to,
        priority: "normal",
        version: 2,
        changed: true,
      });
      const after = await ticketState(ticketId);
      expect(after).toMatchObject({
        status: to,
        priority: "normal",
        version: 2,
      });

      if (to === "resolved") {
        expect(iso(after.resolved_at)).not.toBeNull();
        expect(iso(after.resolved_at)).not.toBe(iso(before.resolved_at));
        expect(iso(after.closed_at)).toBeNull();
      } else if (to === "closed") {
        expect(iso(after.resolved_at)).toBe(iso(before.resolved_at));
        expect(iso(after.resolved_at)).toBe(RESOLVED_SENTINEL);
        expect(iso(after.closed_at)).not.toBeNull();
        expect(iso(after.closed_at)).not.toBe(iso(before.closed_at));
      } else if (to === "open") {
        expect(iso(after.resolved_at)).toBeNull();
        expect(iso(after.closed_at)).toBeNull();
      } else {
        expect(iso(after.resolved_at)).toBe(iso(before.resolved_at));
        expect(iso(after.closed_at)).toBe(iso(before.closed_at));
      }

      expect(await auditRowsFor(ticketId)).toEqual([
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
      // S-09: the customer is the only matrix recipient of a status change on
      // this unassigned ticket (the actor is staff, not the customer).
      expect(await notificationCount(ticketId)).toBe(1);
    },
  );
});

describe("updateTicket rejected transitions", () => {
  it.each(UNAPPROVED_PAIRS)(
    "%s -> %s is rejected with InvalidTicketChangeError and writes nothing",
    async (from, to) => {
      const ticketId = TICKET_BY_STATUS[from];
      const before = await ticketState(ticketId);

      await expect(
        updateTicket(
          claimsFor(ids.ownerA),
          ids.orgA,
          ticketId,
          statusInput(to, 1),
        ),
      ).rejects.toBeInstanceOf(InvalidTicketChangeError);

      expect(await ticketState(ticketId)).toEqual(before);
      expect(await auditRowsFor(ticketId)).toHaveLength(0);
      expect(await notificationCount(ticketId)).toBe(0);
    },
  );

  it("rejects a customer's status or priority attempt on their own ticket with ForbiddenError", async () => {
    const before = await ticketState(ids.ticketOpen);

    await expect(
      updateTicket(
        claimsFor(ids.customerA),
        ids.orgA,
        ids.ticketOpen,
        statusInput("in_progress", 1),
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      updateTicket(
        claimsFor(ids.customerA),
        ids.orgA,
        ids.ticketOpen,
        priorityInput("high", 1),
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(await ticketState(ids.ticketOpen)).toEqual(before);
    expect(await auditRowsFor(ids.ticketOpen)).toHaveLength(0);
  });

  it("checks eligibility before version for suspended and customer actors", async () => {
    const before = await ticketState(ids.ticketOpen);

    const suspendedStaff = updateTicket(
      claimsFor(ids.suspendedA),
      ids.orgA,
      ids.ticketOpen,
      statusInput("in_progress", 999),
    );
    await expect(suspendedStaff).rejects.toBeInstanceOf(ForbiddenError);

    const suspendedCustomer = updateTicket(
      claimsFor(ids.suspendedCustomer),
      ids.orgA,
      ids.ticketOpen,
      statusInput("in_progress", 999),
    );
    await expect(suspendedCustomer).rejects.toBeInstanceOf(ForbiddenError);

    const customerStatus = updateTicket(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketOpen,
      statusInput("in_progress", 999),
    );
    const customerStatusError = await customerStatus.catch(
      (caught: unknown) => caught,
    );
    expect(customerStatusError).toBeInstanceOf(ForbiddenError);
    expect(customerStatusError).not.toBeInstanceOf(VersionConflictError);

    const customerPriority = updateTicket(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketOpen,
      priorityInput("high", 999),
    );
    const customerPriorityError = await customerPriority.catch(
      (caught: unknown) => caught,
    );
    expect(customerPriorityError).toBeInstanceOf(ForbiddenError);
    expect(customerPriorityError).not.toBeInstanceOf(VersionConflictError);

    expect(await ticketState(ids.ticketOpen)).toEqual(before);
    expect(await auditRowsFor(ids.ticketOpen)).toHaveLength(0);
  });

  it("rejects auth, tenant, role and malformed input errors without writing", async () => {
    const before = await ticketState(ids.ticketOpen);

    await expect(
      updateTicket(
        null,
        ids.orgA,
        ids.ticketOpen,
        statusInput("in_progress", 1),
      ),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
    await expect(
      updateTicket(
        claimsFor(ids.ownerA),
        "not-a-uuid",
        ids.ticketOpen,
        statusInput("in_progress", 1),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      updateTicket(
        claimsFor(ids.nonMember),
        ids.orgA,
        ids.ticketOpen,
        statusInput("in_progress", 1),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      updateTicket(
        claimsFor(ids.orgBOwner),
        ids.orgB,
        ids.ticketOpen,
        statusInput("in_progress", 1),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      updateTicket(
        claimsFor(ids.removedA),
        ids.orgA,
        ids.ticketOpen,
        statusInput("in_progress", 1),
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      updateTicket(
        claimsFor(ids.ownerA),
        ids.orgA,
        "not-a-uuid",
        statusInput("in_progress", 1),
      ),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      updateTicket(claimsFor(ids.ownerA), ids.orgA, ids.ticketOpen, {
        field: "status",
        status: "bogus",
        version: 1,
      } as never),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      updateTicket(
        claimsFor(ids.ownerA),
        ids.orgA,
        ids.ticketOpen,
        statusInput("in_progress", 0),
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    expect(await ticketState(ids.ticketOpen)).toEqual(before);
    expect(await auditRowsFor(ids.ticketOpen)).toHaveLength(0);
  });
});

describe("updateTicket stale versions", () => {
  it("rejects stale status, priority and invalid/closed targets with VersionConflictError first", async () => {
    const openBefore = await ticketState(ids.ticketOpen);
    const closedBefore = await ticketState(ids.ticketClosed);

    await expect(
      updateTicket(
        claimsFor(ids.ownerA),
        ids.orgA,
        ids.ticketOpen,
        statusInput("in_progress", 999),
      ),
    ).rejects.toBeInstanceOf(VersionConflictError);

    await expect(
      updateTicket(
        claimsFor(ids.ownerA),
        ids.orgA,
        ids.ticketOpen,
        statusInput("closed", 999),
      ),
    ).rejects.toBeInstanceOf(VersionConflictError);

    await expect(
      updateTicket(
        claimsFor(ids.ownerA),
        ids.orgA,
        ids.ticketOpen,
        priorityInput("normal", 999),
      ),
    ).rejects.toBeInstanceOf(VersionConflictError);

    await expect(
      updateTicket(
        claimsFor(ids.ownerA),
        ids.orgA,
        ids.ticketClosed,
        priorityInput("high", 999),
      ),
    ).rejects.toBeInstanceOf(VersionConflictError);

    expect(await ticketState(ids.ticketOpen)).toEqual(openBefore);
    expect(await ticketState(ids.ticketClosed)).toEqual(closedBefore);
    expect(await auditRowsFor(ids.ticketOpen)).toHaveLength(0);
    expect(await auditRowsFor(ids.ticketClosed)).toHaveLength(0);
  });
});

describe("updateTicket priority behavior", () => {
  it.each([
    ["owner", ids.ownerA],
    ["admin", ids.adminA],
    ["agent", ids.agentA],
  ] as const)(
    "lets %s change priority on every non-closed status",
    async (_role, actorId) => {
      for (const status of [
        "open",
        "in_progress",
        "waiting_for_customer",
        "resolved",
      ] as const) {
        const ticketId = TICKET_BY_STATUS[status];
        const result = await updateTicket(
          claimsFor(actorId),
          ids.orgA,
          ticketId,
          priorityInput("high", 1),
        );

        expect(result).toEqual({
          status,
          priority: "high",
          version: 2,
          changed: true,
        });
        expect(await ticketState(ticketId)).toMatchObject({
          status,
          priority: "high",
          version: 2,
        });
        expect(await auditRowsFor(ticketId)).toEqual([
          {
            organization_id: ids.orgA,
            ticket_id: ticketId,
            actor_user_id: actorId,
            actor_type: "user",
            entity_type: "ticket",
            entity_id: ticketId,
            event_type: "ticket.priority_changed",
            payload: { from_priority: "normal", to_priority: "high" },
            created_at: expect.any(Date),
          },
        ]);
        // Permanent: SPEC §13 has no priority row, so a priority change
        // notifies nobody (S-09 confirmed decision 1).
        expect(await notificationCount(ticketId)).toBe(0);
      }
    },
  );

  it("returns changed false with no write or audit when priority is unchanged", async () => {
    const before = await ticketState(ids.ticketOpen);
    const result = await updateTicket(
      claimsFor(ids.ownerA),
      ids.orgA,
      ids.ticketOpen,
      priorityInput("normal", 1),
    );

    expect(result).toEqual({
      status: "open",
      priority: "normal",
      version: 1,
      changed: false,
    });
    expect(await ticketState(ids.ticketOpen)).toEqual(before);
    expect(await auditRowsFor(ids.ticketOpen)).toHaveLength(0);
    // Permanent: no priority row exists in the matrix.
    expect(await notificationCount(ids.ticketOpen)).toBe(0);
  });

  it("rejects priority changes and unchanged priority on a closed ticket", async () => {
    const before = await ticketState(ids.ticketClosed);

    await expect(
      updateTicket(
        claimsFor(ids.ownerA),
        ids.orgA,
        ids.ticketClosed,
        priorityInput("high", 1),
      ),
    ).rejects.toBeInstanceOf(InvalidTicketChangeError);

    await expect(
      updateTicket(
        claimsFor(ids.ownerA),
        ids.orgA,
        ids.ticketClosed,
        priorityInput("normal", 1),
      ),
    ).rejects.toBeInstanceOf(InvalidTicketChangeError);

    expect(await ticketState(ids.ticketClosed)).toEqual(before);
    expect(await auditRowsFor(ids.ticketClosed)).toHaveLength(0);
  });
});

describe("updateTicket repeat cycles", () => {
  it("commits repeated resolve/reopen cycles by the same actor in separate transactions", async () => {
    const resolve = await updateTicket(
      claimsFor(ids.agentA),
      ids.orgA,
      ids.ticketOpen,
      statusInput("resolved", 1),
    );
    expect(resolve.version).toBe(2);
    const reopen = await updateTicket(
      claimsFor(ids.agentA),
      ids.orgA,
      ids.ticketOpen,
      statusInput("open", 2),
    );
    expect(reopen.version).toBe(3);
    const resolveAgain = await updateTicket(
      claimsFor(ids.agentA),
      ids.orgA,
      ids.ticketOpen,
      statusInput("resolved", 3),
    );
    expect(resolveAgain.version).toBe(4);

    const audits = await auditRowsFor(ids.ticketOpen);
    expect(audits.map((row) => row.payload)).toEqual([
      { from_status: "open", to_status: "resolved" },
      { from_status: "resolved", to_status: "open" },
      { from_status: "open", to_status: "resolved" },
    ]);
    expect(audits.every((row) => row.actor_user_id === ids.agentA)).toBe(true);
  });

  it("commits repeated priority cycles low/high/low/high in separate transactions", async () => {
    for (const [priority, version] of [
      ["low", 1],
      ["high", 2],
      ["low", 3],
      ["high", 4],
    ] as const) {
      const result = await updateTicket(
        claimsFor(ids.adminA),
        ids.orgA,
        ids.ticketOpen,
        priorityInput(priority, version),
      );
      expect(result.version).toBe(version + 1);
    }

    expect(await ticketState(ids.ticketOpen)).toMatchObject({
      priority: "high",
      version: 5,
    });
    const audits = await auditRowsFor(ids.ticketOpen);
    expect(audits.map((row) => row.payload)).toEqual([
      { from_priority: "normal", to_priority: "low" },
      { from_priority: "low", to_priority: "high" },
      { from_priority: "high", to_priority: "low" },
      { from_priority: "low", to_priority: "high" },
    ]);
  });
});

describe("reply-driven customer reopen guard", () => {
  it.each([
    ["waiting_for_customer", ids.ticketWaiting],
    ["resolved", ids.ticketResolved],
  ] as const)(
    "reopens %s on a public customer reply with version, audit and cleared timestamps",
    async (from, ticketId) => {
      const result = await createReply(
        claimsFor(ids.customerA),
        ids.orgA,
        ticketId,
        replyInput({ body: "Customer reopened" }),
      );

      expect(result.reopened).toBe(true);
      const state = await ticketState(ticketId);
      expect(state).toMatchObject({ status: "open", version: 2 });
      expect(iso(state.resolved_at)).toBeNull();
      expect(iso(state.closed_at)).toBeNull();
      expect(await auditRowsFor(ticketId)).toEqual([
        {
          organization_id: ids.orgA,
          ticket_id: ticketId,
          actor_user_id: ids.customerA,
          actor_type: "user",
          entity_type: "ticket",
          entity_id: ticketId,
          event_type: "ticket.status_changed",
          payload: { from_status: from, to_status: "open" },
          created_at: expect.any(Date),
        },
      ]);
      // S-09: the reply notifies staff (the ticket is unassigned, so every
      // active staff member), and the reopen's status side effect adds no
      // second, status-kind notification.
      expect(await notificationTypeCounts(ticketId)).toEqual({
        "ticket.reply_public_customer": 3,
      });
    },
  );

  it("refuses a customer reply on a closed ticket", async () => {
    const before = await ticketState(ids.ticketClosed);
    await expect(
      createReply(
        claimsFor(ids.customerA),
        ids.orgA,
        ids.ticketClosed,
        replyInput({ body: "Should not send" }),
      ),
    ).rejects.toBeInstanceOf(ConflictError);

    expect(await ticketState(ids.ticketClosed)).toEqual(before);
    expect(await messageCount(ids.ticketClosed)).toBe(0);
    expect(await auditRowsFor(ids.ticketClosed)).toHaveLength(0);
  });
});

describe("reply version conflict and precedence", () => {
  it("returns VersionConflictError for stale replies with nothing written", async () => {
    const openBefore = await ticketState(ids.ticketOpen);
    const waitingBefore = await ticketState(ids.ticketWaiting);

    await expect(
      createReply(
        claimsFor(ids.customerA),
        ids.orgA,
        ids.ticketOpen,
        replyInput({ body: "Stale open reply", version: 999 }),
      ),
    ).rejects.toBeInstanceOf(VersionConflictError);

    await expect(
      createReply(
        claimsFor(ids.customerA),
        ids.orgA,
        ids.ticketWaiting,
        replyInput({ body: "Stale waiting reply", version: 999 }),
      ),
    ).rejects.toBeInstanceOf(VersionConflictError);

    await expect(
      createReply(
        claimsFor(ids.ownerA),
        ids.orgA,
        ids.ticketOpen,
        replyInput({ body: "Stale staff reply", version: 999 }),
      ),
    ).rejects.toBeInstanceOf(VersionConflictError);

    expect(await ticketState(ids.ticketOpen)).toEqual(openBefore);
    expect(await ticketState(ids.ticketWaiting)).toEqual(waitingBefore);
    expect(await messageCount(ids.ticketOpen)).toBe(0);
    expect(await messageCount(ids.ticketWaiting)).toBe(0);
    expect(await auditRowsFor(ids.ticketOpen)).toHaveLength(0);
    expect(await auditRowsFor(ids.ticketWaiting)).toHaveLength(0);
  });

  it("checks closed before stale version and authorization before closed", async () => {
    const staffInternal = await createReply(
      claimsFor(ids.ownerA),
      ids.orgA,
      ids.ticketClosed,
      replyInput({
        body: "Staff internal",
        visibility: "internal",
        version: 999,
      }),
    ).catch((caught: unknown) => caught);
    expect(staffInternal).toBeInstanceOf(ConflictError);
    expect(staffInternal).not.toBeInstanceOf(VersionConflictError);

    const customerPublic = await createReply(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketClosed,
      replyInput({ body: "Customer public", version: 999 }),
    ).catch((caught: unknown) => caught);
    expect(customerPublic).toBeInstanceOf(ConflictError);
    expect(customerPublic).not.toBeInstanceOf(VersionConflictError);

    const customerInternal = await createReply(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketClosed,
      replyInput({
        body: "Customer internal",
        visibility: "internal",
        version: 999,
      }),
    ).catch((caught: unknown) => caught);
    expect(customerInternal).toBeInstanceOf(ForbiddenError);

    const staleOpen = await createReply(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketOpen,
      replyInput({ body: "Stale open", version: 999 }),
    ).catch((caught: unknown) => caught);
    expect(staleOpen).toBeInstanceOf(VersionConflictError);
  });

  it("replays an original reply before the closed and version checks", async () => {
    const idempotencyKey = randomUUID();
    const first = await createReply(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketWaiting,
      replyInput({ body: "Original reply", idempotencyKey }),
    );
    expect(first.reopened).toBe(true);

    await postgres.query(
      "update public.tickets set status = 'closed' where id = $1",
      [ids.ticketWaiting],
    );

    const replay = await createReply(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketWaiting,
      replyInput({ body: "Changed body", idempotencyKey, version: 999 }),
    );

    expect(replay.message).toEqual(first.message);
    expect(replay.reopened).toBe(false);
    expect(await messageCount(ids.ticketWaiting)).toBe(1);
    expect(await auditRowsFor(ids.ticketWaiting)).toHaveLength(1);
  });

  it("replays with an old version after the first reply advanced the ticket", async () => {
    const idempotencyKey = randomUUID();
    const first = await createReply(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketWaiting,
      replyInput({ body: "Original reply", idempotencyKey }),
    );
    expect((await ticketState(ids.ticketWaiting)).version).toBe(2);

    const replay = await createReply(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketWaiting,
      replyInput({ body: "Different body", idempotencyKey }),
    );
    expect(replay.message).toEqual(first.message);
    expect(replay.reopened).toBe(false);
    expect(await messageCount(ids.ticketWaiting)).toBe(1);
  });

  it("returns VersionConflictError before the rate limiter at the 30-message limit", async () => {
    for (let index = 0; index < 30; index += 1) {
      await createReply(
        claimsFor(ids.ownerA),
        ids.orgA,
        ids.ticketOpen,
        replyInput({
          body: `Message ${index + 1}`,
          visibility: index % 2 === 0 ? "public" : "internal",
        }),
      );
    }
    expect(await messageCount(ids.ticketOpen)).toBe(30);

    await expect(
      createReply(
        claimsFor(ids.ownerA),
        ids.orgA,
        ids.ticketOpen,
        replyInput({ body: "Message 31 stale", version: 999 }),
      ),
    ).rejects.toBeInstanceOf(VersionConflictError);

    expect(await messageCount(ids.ticketOpen)).toBe(30);
  });
});

describe("updateTicket concurrency and atomicity", () => {
  it("serializes two connections submitting the same version: one wins, one conflicts", async () => {
    const pools = [
      new pg.Pool({ connectionString: databaseUrl, max: 1 }),
      new pg.Pool({ connectionString: databaseUrl, max: 1 }),
    ];
    const targets = ["in_progress", "waiting_for_customer"] as const;

    const run = (pool: pg.Pool, status: (typeof targets)[number]) => {
      const db = drizzle({ client: pool });
      return db.transaction(async (tx) => {
        await tx.execute(sql`set local role tcktr_app`);
        await tx.execute(
          sql`select set_config('request.jwt.claims', ${JSON.stringify(
            claimsFor(ids.ownerA).claims,
          )}, true)`,
        );
        await tx.execute(
          sql`select set_config('request.jwt.claim.sub', ${ids.ownerA}, true)`,
        );
        return updateTicketInTransaction(tx as DbTransaction, {
          organizationId: ids.orgA,
          ticketId: ids.ticketRace,
          input: statusInput(status, 1),
        });
      });
    };

    try {
      const results = await Promise.allSettled([
        run(pools[0], targets[0]),
        run(pools[1], targets[1]),
      ]);

      const fulfilled = results.filter(
        (result) => result.status === "fulfilled",
      );
      const rejected = results.filter((result) => result.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      if (rejected[0]?.status !== "rejected") {
        throw new Error("expected one rejected race participant");
      }
      expect(rejected[0].reason).toBeInstanceOf(VersionConflictError);
      if (fulfilled[0]?.status !== "fulfilled") {
        throw new Error("expected one fulfilled race participant");
      }

      const winner = fulfilled[0].value;
      expect(winner.version).toBe(2);
      expect(winner.changed).toBe(true);
      expect(winner.status === targets[0] || winner.status === targets[1]).toBe(
        true,
      );

      expect(await ticketState(ids.ticketRace)).toMatchObject({
        status: winner.status,
        version: 2,
      });
      const audits = await auditRowsFor(ids.ticketRace);
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        actor_user_id: ids.ownerA,
        event_type: "ticket.status_changed",
        payload: { from_status: "open", to_status: winner.status },
      });
      // S-09: the winning status change notifies the customer (the ticket is
      // unassigned in this fixture).
      expect(await notificationCount(ids.ticketRace)).toBe(1);
    } finally {
      await Promise.all(pools.map((pool) => pool.end()));
    }
  });

  it("rolls the status and priority update and version back when the audit insert fails", async () => {
    for (const input of [
      statusInput("in_progress", 1),
      priorityInput("high", 1),
    ]) {
      const before = await ticketState(ids.ticketAtomic);
      const dialect = new PgDialect();
      let auditAttempted = false;

      const run = withUserTransaction(claimsFor(ids.adminA), async (tx) => {
        const proxy = new Proxy(tx, {
          get(target, property, receiver) {
            if (property === "execute") {
              return (query: unknown, ...args: unknown[]) => {
                const text =
                  query instanceof SQL
                    ? dialect.sqlToQuery(query).sql
                    : String(query);
                if (
                  text.toLowerCase().includes("insert into public.audit_events")
                ) {
                  auditAttempted = true;
                  return Promise.reject(new Error("forced audit failure"));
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

        return updateTicketInTransaction(proxy, {
          organizationId: ids.orgA,
          ticketId: ids.ticketAtomic,
          input,
        });
      });

      await expect(run).rejects.toThrow("forced audit failure");
      expect(auditAttempted).toBe(true);
      expect(await ticketState(ids.ticketAtomic)).toEqual(before);
      expect(await auditRowsFor(ids.ticketAtomic)).toHaveLength(0);
    }
  });
});

async function seedTicketWithAssignee(input: {
  id: string;
  number: number;
  status: "resolved" | "closed";
  assigneeUserId: string | null;
  trusted?: boolean;
}): Promise<void> {
  run.track("tickets", input.id);
  if (input.trusted) {
    await postgres.query("begin");
    try {
      await postgres.query("set local session_replication_role = replica");
      await postgres.query(
        `insert into public.tickets
           (id, organization_id, number, customer_user_id, subject, status,
            priority, version, assignee_user_id, created_at, updated_at,
            resolved_at, closed_at)
         values ($1, $2, $3, $4, 'Assignee lifecycle ticket', $5, 'normal', 1,
                 $6, '2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z',
                 '2026-12-02T09:00:00Z',
                 case when $5 = 'closed' then '2026-12-02T10:00:00Z'::timestamptz else null end)`,
        [
          input.id,
          ids.orgA,
          input.number,
          ids.customerA,
          input.status,
          input.assigneeUserId,
        ],
      );
      await postgres.query("commit");
    } catch (error) {
      await postgres.query("rollback").catch(() => undefined);
      throw error;
    }
    return;
  }
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, subject, status,
        priority, version, assignee_user_id, created_at, updated_at,
        resolved_at, closed_at)
     values ($1, $2, $3, $4, 'Assignee lifecycle ticket', $5, 'normal', 1,
             $6, '2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z',
             '2026-12-02T09:00:00Z',
             case when $5 = 'closed' then '2026-12-02T10:00:00Z'::timestamptz else null end)`,
    [
      input.id,
      ids.orgA,
      input.number,
      ids.customerA,
      input.status,
      input.assigneeUserId,
    ],
  );
}

describe("closed ticket reopen assignee validation", () => {
  it("rejects reopening a closed ticket assigned to a suspended or removed member", async () => {
    const assignees = [
      [ids.suspendedA, "suspended"],
      [ids.removedA, "removed"],
    ] as const;

    for (const [index, [assigneeId, status]] of assignees.entries()) {
      const ticketId = run.uuid();
      await seedTicketWithAssignee({
        id: ticketId,
        number: 50 + index,
        status: "closed",
        assigneeUserId: assigneeId,
        trusted: true,
      });

      const error = await updateTicket(
        claimsFor(ids.adminA),
        ids.orgA,
        ticketId,
        statusInput("open", 1),
      ).catch((caught: unknown) => caught);

      expect(sqlState(error), status).toBe("23514");
      expect(pgMessage(error), status).toContain(
        "ticket assignee must be an active staff member",
      );
      expect(await ticketState(ticketId)).toMatchObject({
        status: "closed",
        assignee_user_id: assigneeId,
        version: 1,
      });
      expect(await auditRowsFor(ticketId)).toHaveLength(0);
    }
  });

  it("allows closing and reopening a ticket whose assignee is active staff", async () => {
    const ticketId = run.uuid();
    await seedTicketWithAssignee({
      id: ticketId,
      number: 60,
      status: "resolved",
      assigneeUserId: ids.agentA,
    });

    const closed = await updateTicket(
      claimsFor(ids.adminA),
      ids.orgA,
      ticketId,
      statusInput("closed", 1),
    );
    expect(closed.version).toBe(2);

    const reopened = await updateTicket(
      claimsFor(ids.adminA),
      ids.orgA,
      ticketId,
      statusInput("open", 2),
    );
    expect(reopened.version).toBe(3);

    const state = await ticketState(ticketId);
    expect(state).toMatchObject({
      status: "open",
      assignee_user_id: ids.agentA,
      version: 3,
      resolved_at: null,
      closed_at: null,
    });
  });

  it("unassigns a removed member from a closed ticket and then reopens it", async () => {
    const ticketId = run.uuid();
    await seedTicketWithAssignee({
      id: ticketId,
      number: 61,
      status: "closed",
      assigneeUserId: ids.removedA,
      trusted: true,
    });

    const unassigned = await assignTicket(
      claimsFor(ids.adminA),
      ids.orgA,
      ticketId,
      { assigneeUserId: "unassigned", version: 1 },
    );
    expect(unassigned).toEqual({ assignee: null, version: 2, changed: true });

    const reopened = await updateTicket(
      claimsFor(ids.adminA),
      ids.orgA,
      ticketId,
      statusInput("open", 2),
    );
    expect(reopened).toEqual({
      status: "open",
      priority: "normal",
      version: 3,
      changed: true,
    });
    expect(await ticketState(ticketId)).toMatchObject({
      status: "open",
      assignee_user_id: null,
      version: 3,
      resolved_at: null,
      closed_at: null,
    });
  });
});

describe("customer lifecycle timestamp guard", () => {
  it("rejects a customer setting resolved_at or closed_at while reopening", async () => {
    const cases = [
      { resolvedAt: "2026-12-03T09:00:00Z", closedAt: null },
      { resolvedAt: null, closedAt: "2026-12-03T10:00:00Z" },
      {
        resolvedAt: "2026-12-03T09:00:00Z",
        closedAt: "2026-12-03T10:00:00Z",
      },
    ];

    for (const lifecycle of cases) {
      const before = await ticketState(ids.ticketResolved);
      const error = await withUserTransaction(
        claimsFor(ids.customerA),
        async (tx) => {
          await tx.execute(sql`
            update public.tickets
               set status = 'open',
                   resolved_at = ${lifecycle.resolvedAt}::timestamptz,
                   closed_at = ${lifecycle.closedAt}::timestamptz,
                   version = version + 1
             where id = ${ids.ticketResolved}
          `);
          await tx.execute(sql`
            insert into public.messages
              (organization_id, ticket_id, author_user_id, visibility, body)
            values (
              ${ids.orgA}, ${ids.ticketResolved}, ${ids.customerA},
              'public', 'Customer reopen attempt'
            )
          `);
          await tx.execute(sql`
            insert into public.audit_events
              (organization_id, ticket_id, actor_user_id, actor_type,
               entity_type, entity_id, event_type, payload)
            values (
              ${ids.orgA}, ${ids.ticketResolved}, ${ids.customerA}, 'user',
              'ticket', ${ids.ticketResolved}, 'ticket.status_changed',
              jsonb_build_object(
                'from_status', 'resolved',
                'to_status', 'open'
              )
            )
          `);
        },
      ).catch((caught: unknown) => caught);

      expect(sqlState(error)).toBe("42501");
      expect(pgMessage(error)).toContain(
        "only active staff may set resolution or closure timestamps",
      );
      expect(await ticketState(ids.ticketResolved)).toEqual(before);
      expect(await messageCount(ids.ticketResolved)).toBe(0);
      expect(await auditRowsFor(ids.ticketResolved)).toHaveLength(0);
    }
  });

  it("rejects a customer reopen that leaves stale lifecycle timestamps", async () => {
    const before = await ticketState(ids.ticketResolved);
    expect(iso(before.resolved_at)).not.toBeNull();

    const error = await withUserTransaction(
      claimsFor(ids.customerA),
      async (tx) => {
        await tx.execute(sql`
          update public.tickets
             set status = 'open',
                 version = version + 1
           where id = ${ids.ticketResolved}
        `);
        await tx.execute(sql`
          insert into public.messages
            (organization_id, ticket_id, author_user_id, visibility, body)
          values (
            ${ids.orgA}, ${ids.ticketResolved}, ${ids.customerA},
            'public', 'Customer reopen leaving stale resolution'
          )
        `);
        await tx.execute(sql`
          insert into public.audit_events
            (organization_id, ticket_id, actor_user_id, actor_type,
             entity_type, entity_id, event_type, payload)
          values (
            ${ids.orgA}, ${ids.ticketResolved}, ${ids.customerA}, 'user',
            'ticket', ${ids.ticketResolved}, 'ticket.status_changed',
            jsonb_build_object(
              'from_status', 'resolved',
              'to_status', 'open'
            )
          )
        `);
      },
    ).catch((caught: unknown) => caught);

    expect(sqlState(error)).toBe("42501");
    expect(pgMessage(error)).toContain(
      "only active staff may set resolution or closure timestamps",
    );
    expect(await ticketState(ids.ticketResolved)).toEqual(before);
    expect(await messageCount(ids.ticketResolved)).toBe(0);
    expect(await auditRowsFor(ids.ticketResolved)).toHaveLength(0);
  });
});

describe("updateTicket actor profile lock order", () => {
  it("waits on the caller profile row before locking the ticket", async () => {
    const lock = new pg.Client({ connectionString: directDatabaseUrl });
    await lock.connect();
    let settled = false;
    let mutation:
      | Promise<
          | {
              status: "resolved";
              value: Awaited<ReturnType<typeof updateTicket>>;
            }
          | { status: "rejected"; error: unknown }
        >
      | undefined;

    try {
      await lock.query("begin");
      await lock.query(
        "select id from public.profiles where id = $1 for update",
        [ids.ownerA],
      );
      mutation = updateTicket(
        claimsFor(ids.ownerA),
        ids.orgA,
        ids.ticketOpen,
        statusInput("in_progress", 1),
      ).then(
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
    expect(outcome).toEqual({
      status: "resolved",
      value: {
        status: "in_progress",
        priority: "normal",
        version: 2,
        changed: true,
      },
    });
  });
});
