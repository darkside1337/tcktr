import { randomUUID } from "node:crypto";
import { SQL, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "../../../lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  IneligibleAssigneeError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from "../../../lib/observability/errors";
import {
  isEligibleAssignee,
  type MembershipFacts,
} from "../../../lib/permissions/matrix";
import { deleteRunOwnedRows } from "../../../tests/support/cleanup";
import { assignTicket, assignTicketInTransaction } from "../mutations";
import { listAssignableStaff } from "../queries";

const databaseUrl = process.env.DATABASE_URL;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!databaseUrl || !directDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const RUN_ID = randomUUID().replace(/-/g, "").slice(0, 10);
const SEEDED_UPDATED_AT = "2026-12-01T11:00:00.000Z";

let postgres: pg.Client;

const ids = {
  ownerA: "b6000000-0000-4000-8000-000000000001",
  adminA: "b6000000-0000-4000-8000-000000000002",
  agentA: "b6000000-0000-4000-8000-000000000003",
  agentB: "b6000000-0000-4000-8000-000000000004",
  suspendedA: "b6000000-0000-4000-8000-000000000005",
  removedA: "b6000000-0000-4000-8000-000000000006",
  deletedA: "b6000000-0000-4000-8000-000000000007",
  customerA: "b6000000-0000-4000-8000-000000000008",
  customerB: "b6000000-0000-4000-8000-000000000009",
  nonMember: "b6000000-0000-4000-8000-000000000010",
  orgBOwner: "b6000000-0000-4000-8000-000000000011",
  orgBCustomer: "b6000000-0000-4000-8000-000000000012",
  ghostAgent: "b6000000-0000-4000-8000-000000000013",
  orgA: "b6100000-0000-4000-8000-000000000001",
  orgB: "b6100000-0000-4000-8000-000000000002",
  ticketAssignOwner: "b6200000-0000-4000-8000-000000000001",
  ticketAssignAdmin: "b6200000-0000-4000-8000-000000000002",
  ticketAssignAgent: "b6200000-0000-4000-8000-000000000003",
  ticketReassign: "b6200000-0000-4000-8000-000000000004",
  ticketUnassign: "b6200000-0000-4000-8000-000000000005",
  ticketClosed: "b6200000-0000-4000-8000-000000000006",
  ticketAgentSelf: "b6200000-0000-4000-8000-000000000007",
  ticketAgentUnassignSelf: "b6200000-0000-4000-8000-000000000008",
  ticketAgentAssignB: "b6200000-0000-4000-8000-000000000009",
  ticketAgentUnassignB: "b6200000-0000-4000-8000-00000000000a",
  ticketAgentStealB: "b6200000-0000-4000-8000-00000000000b",
  ticketCustomerOwn: "b6200000-0000-4000-8000-00000000000c",
  ticketCustomerB: "b6200000-0000-4000-8000-00000000000d",
  ticketEligibility: "b6200000-0000-4000-8000-00000000000e",
  ticketStale: "b6200000-0000-4000-8000-00000000000f",
  ticketStaleAfter: "b6200000-0000-4000-8000-000000000010",
  ticketStaleSuspended: "b6200000-0000-4000-8000-000000000011",
  ticketNoop: "b6200000-0000-4000-8000-000000000012",
  ticketInactiveNoop: "b6200000-0000-4000-8000-000000000013",
  ticketRace: "b6200000-0000-4000-8000-000000000014",
  ticketAtomic: "b6200000-0000-4000-8000-000000000015",
  ticketProfileDeleted: "b6200000-0000-4000-8000-000000000016",
  ticketOrgB: "b6200000-0000-4000-8000-000000000017",
} as const;

const profileIds = [
  ids.ownerA,
  ids.adminA,
  ids.agentA,
  ids.agentB,
  ids.suspendedA,
  ids.removedA,
  ids.deletedA,
  ids.customerA,
  ids.customerB,
  ids.nonMember,
  ids.orgBOwner,
  ids.orgBCustomer,
  ids.ghostAgent,
];
const organizationIds = [ids.orgA, ids.orgB];

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

function assignmentInput(assigneeUserId: string, version: number) {
  return { assigneeUserId, version };
}

async function cleanFixtures() {
  await deleteRunOwnedRows(postgres, {
    organizationIds,
    userIds: profileIds,
  });
}

type TicketSeed = {
  id: string;
  organization_id: string;
  number: number;
  customer_user_id: string;
  subject: string;
  status: string;
  priority: string;
  assignee_user_id: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  closed_at: string | null;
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
    subject: `Assignment ${number}`,
    status: "open",
    priority: "normal",
    assignee_user_id: null,
    version: 1,
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T11:00:00Z",
    resolved_at: null,
    closed_at: null,
    ...overrides,
  };
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  await cleanFixtures();

  await postgres.query(
    `insert into public.profiles (id, display_name, is_deleted) values
       ($1, 'Nora Owner', false),
       ($2, 'Ada Admin', false),
       ($3, 'Aaron Agent', false),
       ($4, 'Bea Agent', false),
       ($5, 'Sam Suspended', false),
       ($6, 'Rita Removed', false),
       ($7, 'Dana Deleted', false),
       ($8, 'Cara Customer', false),
       ($9, 'Cody Customer', false),
       ($10, 'Nate Nonmember', false),
       ($11, 'Otto Other', false),
       ($12, 'Olive Other', false),
       ($13, 'Ghost Agent', true)`,
    profileIds,
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug, next_ticket_number) values
       ($1, 'Assignment A', $3, 50),
       ($2, 'Assignment B', $4, 10)`,
    [ids.orgA, ids.orgB, `s6-assign-${RUN_ID}-a`, `s6-assign-${RUN_ID}-b`],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3),
       ($2, $4)`,
    [`s6-assign-${RUN_ID}-a`, `s6-assign-${RUN_ID}-b`, ids.orgA, ids.orgB],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'),
       ($1, $3, 'admin', 'active'),
       ($1, $4, 'agent', 'active'),
       ($1, $5, 'agent', 'active'),
       ($1, $6, 'agent', 'active'),
       ($1, $7, 'agent', 'removed'),
       ($1, $8, 'agent', 'deleted_user'),
       ($1, $9, 'customer', 'active'),
       ($1, $10, 'customer', 'active'),
       ($1, $11, 'agent', 'active'),
       ($12, $13, 'owner', 'active'),
       ($12, $14, 'customer', 'active')`,
    [
      ids.orgA,
      ids.ownerA,
      ids.adminA,
      ids.agentA,
      ids.agentB,
      ids.suspendedA,
      ids.removedA,
      ids.deletedA,
      ids.customerA,
      ids.customerB,
      ids.ghostAgent,
      ids.orgB,
      ids.orgBOwner,
      ids.orgBCustomer,
    ],
  );

  const tickets: TicketSeed[] = [
    ticket(ids.ticketAssignOwner, 1),
    ticket(ids.ticketAssignAdmin, 2),
    ticket(ids.ticketAssignAgent, 3),
    ticket(ids.ticketReassign, 4, { assignee_user_id: ids.agentA }),
    ticket(ids.ticketUnassign, 5, { assignee_user_id: ids.agentA }),
    ticket(ids.ticketClosed, 6, {
      status: "closed",
      priority: "high",
      resolved_at: "2026-12-02T09:00:00Z",
      closed_at: "2026-12-02T11:00:00Z",
    }),
    ticket(ids.ticketAgentSelf, 7),
    ticket(ids.ticketAgentUnassignSelf, 8, {
      assignee_user_id: ids.agentA,
    }),
    ticket(ids.ticketAgentAssignB, 9),
    ticket(ids.ticketAgentUnassignB, 10, { assignee_user_id: ids.agentB }),
    ticket(ids.ticketAgentStealB, 11, { assignee_user_id: ids.agentB }),
    ticket(ids.ticketCustomerOwn, 12),
    ticket(ids.ticketCustomerB, 13, { customer_user_id: ids.customerB }),
    ticket(ids.ticketEligibility, 14),
    ticket(ids.ticketStale, 15),
    ticket(ids.ticketStaleAfter, 16),
    ticket(ids.ticketStaleSuspended, 17),
    ticket(ids.ticketNoop, 18, { assignee_user_id: ids.agentA }),
    ticket(ids.ticketInactiveNoop, 19, { assignee_user_id: ids.suspendedA }),
    ticket(ids.ticketRace, 20),
    ticket(ids.ticketAtomic, 21),
    ticket(ids.ticketProfileDeleted, 22),
    ticket(ids.ticketOrgB, 1, {
      organization_id: ids.orgB,
      customer_user_id: ids.orgBCustomer,
      subject: "Other tenant assignment",
    }),
  ];

  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, subject, status,
        priority, assignee_user_id, version, created_at, updated_at,
        resolved_at, closed_at)
     select id, organization_id, number, customer_user_id, subject, status,
            priority, assignee_user_id, version, created_at, updated_at,
            resolved_at, closed_at
       from json_to_recordset($1::json) as x(
         id uuid, organization_id uuid, number integer,
         customer_user_id uuid, subject text, status text, priority text,
         assignee_user_id uuid, version integer, created_at timestamptz,
         updated_at timestamptz, resolved_at timestamptz, closed_at timestamptz
       )`,
    [JSON.stringify(tickets)],
  );

  // Seeded while active so the ticket trigger accepts the assignee, then made
  // inactive to prove the no-op path does not run target eligibility.
  await postgres.query(
    "update public.memberships set status = 'suspended' where organization_id = $1 and user_id = $2",
    [ids.orgA, ids.suspendedA],
  );
});

afterAll(async () => {
  await cleanFixtures();
  await postgres?.end();
  await getPool().end();
});

async function ticketState(ticketId: string) {
  const result = await postgres.query<{
    assignee_user_id: string | null;
    version: number;
    status: string;
    priority: string;
    resolved_at: Date | null;
    closed_at: Date | null;
    updated_at: Date;
  }>(
    `select assignee_user_id, version, status, priority, resolved_at,
            closed_at, updated_at
       from public.tickets where id = $1`,
    [ticketId],
  );
  return result.rows[0];
}

type AuditRow = {
  organization_id: string;
  ticket_id: string | null;
  actor_user_id: string | null;
  actor_type: string;
  entity_type: string;
  entity_id: string;
  event_type: string;
  payload: Record<string, unknown>;
};

async function auditRowsFor(ticketId: string): Promise<AuditRow[]> {
  const result = await postgres.query<AuditRow>(
    `select organization_id, ticket_id, actor_user_id, actor_type,
            entity_type, entity_id, event_type, payload
       from public.audit_events
      where ticket_id = $1
      order by created_at asc, id asc`,
    [ticketId],
  );
  return result.rows;
}

async function notificationCount(ticketId: string): Promise<number> {
  const result = await postgres.query<{ total: string }>(
    "select count(*)::text as total from public.notifications where ticket_id = $1",
    [ticketId],
  );
  return Number(result.rows[0].total);
}

type FixtureMember = MembershipFacts & {
  userId: string;
  displayName: string;
};

const orgAStaffFixture: FixtureMember[] = [
  {
    userId: ids.ownerA,
    displayName: "Nora Owner",
    role: "owner",
    status: "active",
  },
  {
    userId: ids.adminA,
    displayName: "Ada Admin",
    role: "admin",
    status: "active",
  },
  {
    userId: ids.agentA,
    displayName: "Aaron Agent",
    role: "agent",
    status: "active",
  },
  {
    userId: ids.agentB,
    displayName: "Bea Agent",
    role: "agent",
    status: "active",
  },
  {
    userId: ids.suspendedA,
    displayName: "Sam Suspended",
    role: "agent",
    status: "suspended",
  },
  {
    userId: ids.removedA,
    displayName: "Rita Removed",
    role: "agent",
    status: "removed",
  },
  {
    userId: ids.deletedA,
    displayName: "Dana Deleted",
    role: "agent",
    status: "deleted_user",
  },
  {
    userId: ids.ghostAgent,
    displayName: "Ghost Agent",
    role: "agent",
    status: "active",
  },
];

describe("assignment eligibility", () => {
  it("rejects suspended, removed, deleted, customer, non-member and cross-tenant targets without writing", async () => {
    const targets = [
      ids.suspendedA,
      ids.removedA,
      ids.deletedA,
      ids.customerA,
      ids.customerB,
      ids.nonMember,
      ids.orgBOwner,
    ];

    for (const target of targets) {
      await expect(
        assignTicket(
          claimsFor(ids.adminA),
          ids.orgA,
          ids.ticketEligibility,
          assignmentInput(target, 1),
        ),
        target,
      ).rejects.toBeInstanceOf(IneligibleAssigneeError);
    }

    await expect(ticketState(ids.ticketEligibility)).resolves.toMatchObject({
      assignee_user_id: null,
      version: 1,
    });
    expect(await auditRowsFor(ids.ticketEligibility)).toHaveLength(0);
  });

  it("treats profile is_deleted as display provenance, not an eligibility switch", async () => {
    const result = await assignTicket(
      claimsFor(ids.adminA),
      ids.orgA,
      ids.ticketProfileDeleted,
      assignmentInput(ids.ghostAgent, 1),
    );

    expect(result).toEqual({
      assignee: { userId: ids.ghostAgent, displayName: "Deleted User" },
      version: 2,
      changed: true,
    });
    expect(await ticketState(ids.ticketProfileDeleted)).toMatchObject({
      assignee_user_id: ids.ghostAgent,
      version: 2,
    });
  });

  it("lists the same assignable staff as the fixture filtered through isEligibleAssignee", async () => {
    const expected = orgAStaffFixture
      .filter((member) => isEligibleAssignee(member))
      .sort((left, right) => left.displayName.localeCompare(right.displayName))
      .map((member) => ({
        userId: member.userId,
        displayName: member.displayName,
      }));

    expect(await listAssignableStaff(claimsFor(ids.adminA), ids.orgA)).toEqual(
      expected,
    );
    expect(expected.map((member) => member.displayName)).toEqual([
      "Aaron Agent",
      "Ada Admin",
      "Bea Agent",
      "Ghost Agent",
      "Nora Owner",
    ]);
  });
});

describe("assignment feature operation", () => {
  it.each([
    [ids.ticketAssignOwner, ids.ownerA, "Nora Owner"],
    [ids.ticketAssignAdmin, ids.adminA, "Ada Admin"],
    [ids.ticketAssignAgent, ids.agentA, "Aaron Agent"],
  ])(
    "lets an admin assign an active staff target to %s",
    async (ticketId, targetId, displayName) => {
      const result = await assignTicket(
        claimsFor(ids.adminA),
        ids.orgA,
        ticketId,
        assignmentInput(targetId, 1),
      );

      expect(result).toEqual({
        assignee: { userId: targetId, displayName },
        version: 2,
        changed: true,
      });
      expect(await ticketState(ticketId)).toMatchObject({
        assignee_user_id: targetId,
        version: 2,
        status: "open",
      });
      expect(await auditRowsFor(ticketId)).toEqual([
        {
          organization_id: ids.orgA,
          ticket_id: ticketId,
          actor_user_id: ids.adminA,
          actor_type: "user",
          entity_type: "ticket",
          entity_id: ticketId,
          event_type: "ticket.assigned",
          payload: {
            from_assignee_user_id: null,
            to_assignee_user_id: targetId,
          },
        },
      ]);
      // Temporary: S-09 owns notification fan-out, so assignment writes none.
      expect(await notificationCount(ticketId)).toBe(0);
    },
  );

  it("reassigns agent A to agent B with exactly one assigned event", async () => {
    const result = await assignTicket(
      claimsFor(ids.adminA),
      ids.orgA,
      ids.ticketReassign,
      assignmentInput(ids.agentB, 1),
    );

    expect(result).toEqual({
      assignee: { userId: ids.agentB, displayName: "Bea Agent" },
      version: 2,
      changed: true,
    });
    expect(await ticketState(ids.ticketReassign)).toMatchObject({
      assignee_user_id: ids.agentB,
      version: 2,
    });
    const events = await auditRowsFor(ids.ticketReassign);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      event_type: "ticket.assigned",
      payload: {
        from_assignee_user_id: ids.agentA,
        to_assignee_user_id: ids.agentB,
      },
    });
    // Temporary: S-09 owns notification fan-out, so assignment writes none.
    expect(await notificationCount(ids.ticketReassign)).toBe(0);
  });

  it("unassigns with exactly one unassigned event and a JSON null target", async () => {
    const result = await assignTicket(
      claimsFor(ids.adminA),
      ids.orgA,
      ids.ticketUnassign,
      assignmentInput("unassigned", 1),
    );

    expect(result).toEqual({ assignee: null, version: 2, changed: true });
    expect(await ticketState(ids.ticketUnassign)).toMatchObject({
      assignee_user_id: null,
      version: 2,
    });
    const events = await auditRowsFor(ids.ticketUnassign);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      event_type: "ticket.unassigned",
      payload: {
        from_assignee_user_id: ids.agentA,
        to_assignee_user_id: null,
      },
    });
    // Temporary: S-09 owns notification fan-out, so assignment writes none.
    expect(await notificationCount(ids.ticketUnassign)).toBe(0);
  });

  it("assigns a closed ticket without changing its status, resolution or priority", async () => {
    const result = await assignTicket(
      claimsFor(ids.adminA),
      ids.orgA,
      ids.ticketClosed,
      assignmentInput(ids.agentA, 1),
    );

    expect(result).toEqual({
      assignee: { userId: ids.agentA, displayName: "Aaron Agent" },
      version: 2,
      changed: true,
    });
    const state = await ticketState(ids.ticketClosed);
    expect(state).toMatchObject({
      assignee_user_id: ids.agentA,
      version: 2,
      status: "closed",
      priority: "high",
    });
    expect(new Date(state.resolved_at as Date).toISOString()).toBe(
      "2026-12-02T09:00:00.000Z",
    );
    expect(new Date(state.closed_at as Date).toISOString()).toBe(
      "2026-12-02T11:00:00.000Z",
    );
    expect(await auditRowsFor(ids.ticketClosed)).toHaveLength(1);
  });

  it("lets an agent self-assign an unassigned ticket and unassign themselves", async () => {
    const assigned = await assignTicket(
      claimsFor(ids.agentA),
      ids.orgA,
      ids.ticketAgentSelf,
      assignmentInput(ids.agentA, 1),
    );
    expect(assigned).toEqual({
      assignee: { userId: ids.agentA, displayName: "Aaron Agent" },
      version: 2,
      changed: true,
    });
    expect(await auditRowsFor(ids.ticketAgentSelf)).toEqual([
      expect.objectContaining({
        actor_user_id: ids.agentA,
        event_type: "ticket.assigned",
        payload: {
          from_assignee_user_id: null,
          to_assignee_user_id: ids.agentA,
        },
      }),
    ]);

    const unassigned = await assignTicket(
      claimsFor(ids.agentA),
      ids.orgA,
      ids.ticketAgentUnassignSelf,
      assignmentInput("unassigned", 1),
    );
    expect(unassigned).toEqual({
      assignee: null,
      version: 2,
      changed: true,
    });
    expect(await auditRowsFor(ids.ticketAgentUnassignSelf)).toEqual([
      expect.objectContaining({
        actor_user_id: ids.agentA,
        event_type: "ticket.unassigned",
        payload: {
          from_assignee_user_id: ids.agentA,
          to_assignee_user_id: null,
        },
      }),
    ]);
  });
});

describe("assignment authorization rejections", () => {
  it("forbids an agent assigning another user, unassigning another's ticket or taking it over", async () => {
    const cases = [
      [ids.ticketAgentAssignB, ids.agentB, 9],
      [ids.ticketAgentUnassignB, "unassigned", 10],
      [ids.ticketAgentStealB, ids.agentA, 11],
    ] as const;

    for (const [ticketId, target, version] of cases) {
      await expect(
        assignTicket(
          claimsFor(ids.agentA),
          ids.orgA,
          ticketId,
          assignmentInput(target, version),
        ),
        ticketId,
      ).rejects.toBeInstanceOf(ForbiddenError);
    }

    expect(await ticketState(ids.ticketAgentAssignB)).toMatchObject({
      assignee_user_id: null,
      version: 1,
    });
    expect(await ticketState(ids.ticketAgentUnassignB)).toMatchObject({
      assignee_user_id: ids.agentB,
      version: 1,
    });
    expect(await ticketState(ids.ticketAgentStealB)).toMatchObject({
      assignee_user_id: ids.agentB,
      version: 1,
    });
    expect(await auditRowsFor(ids.ticketAgentAssignB)).toHaveLength(0);
    expect(await auditRowsFor(ids.ticketAgentUnassignB)).toHaveLength(0);
    expect(await auditRowsFor(ids.ticketAgentStealB)).toHaveLength(0);
  });

  it("forbids a customer assigning their own ticket", async () => {
    await expect(
      assignTicket(
        claimsFor(ids.customerA),
        ids.orgA,
        ids.ticketCustomerOwn,
        assignmentInput(ids.agentA, 1),
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(await ticketState(ids.ticketCustomerOwn)).toMatchObject({
      assignee_user_id: null,
      version: 1,
    });
    expect(await auditRowsFor(ids.ticketCustomerOwn)).toHaveLength(0);
  });

  it("hides a non-member, another tenant's ticket and another customer's ticket", async () => {
    await expect(
      assignTicket(
        claimsFor(ids.nonMember),
        ids.orgA,
        ids.ticketEligibility,
        assignmentInput(ids.agentA, 1),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      assignTicket(
        claimsFor(ids.adminA),
        ids.orgA,
        ids.ticketOrgB,
        assignmentInput(ids.agentA, 1),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      assignTicket(
        claimsFor(ids.customerA),
        ids.orgA,
        ids.ticketCustomerB,
        assignmentInput(ids.agentA, 1),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(await auditRowsFor(ids.ticketEligibility)).toHaveLength(0);
    expect(await auditRowsFor(ids.ticketOrgB)).toHaveLength(0);
    expect(await auditRowsFor(ids.ticketCustomerB)).toHaveLength(0);
  });

  it("rejects malformed input before writing anything", async () => {
    await expect(
      assignTicket(
        claimsFor(ids.adminA),
        "not-a-uuid",
        ids.ticketEligibility,
        assignmentInput(ids.agentA, 1),
      ),
      "invalid organization id",
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      assignTicket(
        claimsFor(ids.adminA),
        ids.orgA,
        "not-a-uuid",
        assignmentInput(ids.agentA, 1),
      ),
      "invalid ticket id",
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      assignTicket(
        claimsFor(ids.adminA),
        ids.orgA,
        ids.ticketEligibility,
        assignmentInput(ids.agentA, 0),
      ),
      "invalid version",
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      assignTicket(
        claimsFor(ids.adminA),
        ids.orgA,
        ids.ticketEligibility,
        assignmentInput("not-a-uuid", 1),
      ),
      "invalid assignee id",
    ).rejects.toBeInstanceOf(ValidationError);

    expect(await ticketState(ids.ticketEligibility)).toMatchObject({
      assignee_user_id: null,
      version: 1,
    });
    expect(await auditRowsFor(ids.ticketEligibility)).toHaveLength(0);
  });

  it("forbids an inactive caller and rejects null claims", async () => {
    await expect(
      assignTicket(
        claimsFor(ids.suspendedA),
        ids.orgA,
        ids.ticketEligibility,
        assignmentInput(ids.agentA, 1),
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      assignTicket(
        null,
        ids.orgA,
        ids.ticketEligibility,
        assignmentInput(ids.agentA, 1),
      ),
    ).rejects.toBeInstanceOf(UnauthenticatedError);

    expect(await ticketState(ids.ticketEligibility)).toMatchObject({
      assignee_user_id: null,
      version: 1,
    });
  });
});

describe("assignment CAS and idempotence", () => {
  it("rejects a stale seeded version without writing", async () => {
    await expect(
      assignTicket(
        claimsFor(ids.adminA),
        ids.orgA,
        ids.ticketStale,
        assignmentInput(ids.agentA, 2),
      ),
    ).rejects.toBeInstanceOf(ConflictError);

    expect(await ticketState(ids.ticketStale)).toMatchObject({
      assignee_user_id: null,
      version: 1,
    });
    expect(await auditRowsFor(ids.ticketStale)).toHaveLength(0);
  });

  it("rejects a stale version after a previous assignment", async () => {
    const first = await assignTicket(
      claimsFor(ids.adminA),
      ids.orgA,
      ids.ticketStaleAfter,
      assignmentInput(ids.agentA, 1),
    );
    expect(first.version).toBe(2);

    await expect(
      assignTicket(
        claimsFor(ids.adminA),
        ids.orgA,
        ids.ticketStaleAfter,
        assignmentInput(ids.ownerA, 1),
      ),
    ).rejects.toBeInstanceOf(ConflictError);

    expect(await ticketState(ids.ticketStaleAfter)).toMatchObject({
      assignee_user_id: ids.agentA,
      version: 2,
    });
    expect(await auditRowsFor(ids.ticketStaleAfter)).toHaveLength(1);
  });

  it("reports a version conflict before target eligibility", async () => {
    await expect(
      assignTicket(
        claimsFor(ids.adminA),
        ids.orgA,
        ids.ticketStaleSuspended,
        assignmentInput(ids.suspendedA, 2),
      ),
    ).rejects.toBeInstanceOf(ConflictError);

    await expect(
      assignTicket(
        claimsFor(ids.adminA),
        ids.orgA,
        ids.ticketStaleSuspended,
        assignmentInput(ids.suspendedA, 1),
      ),
    ).rejects.toBeInstanceOf(IneligibleAssigneeError);

    expect(await ticketState(ids.ticketStaleSuspended)).toMatchObject({
      assignee_user_id: null,
      version: 1,
    });
    expect(await auditRowsFor(ids.ticketStaleSuspended)).toHaveLength(0);
  });

  it("returns a no-op for the same assignee without an audit event", async () => {
    const result = await assignTicket(
      claimsFor(ids.adminA),
      ids.orgA,
      ids.ticketNoop,
      assignmentInput(ids.agentA, 1),
    );

    expect(result).toEqual({
      assignee: { userId: ids.agentA, displayName: "Aaron Agent" },
      version: 1,
      changed: false,
    });
    expect(await ticketState(ids.ticketNoop)).toMatchObject({
      assignee_user_id: ids.agentA,
      version: 1,
    });
    expect(await auditRowsFor(ids.ticketNoop)).toHaveLength(0);

    await expect(
      assignTicket(
        claimsFor(ids.adminA),
        ids.orgA,
        ids.ticketNoop,
        assignmentInput(ids.agentA, 2),
      ),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("keeps the no-op path for a currently inactive assignee", async () => {
    const result = await assignTicket(
      claimsFor(ids.adminA),
      ids.orgA,
      ids.ticketInactiveNoop,
      assignmentInput(ids.suspendedA, 1),
    );

    expect(result).toEqual({
      assignee: { userId: ids.suspendedA, displayName: "Sam Suspended" },
      version: 1,
      changed: false,
    });
    expect(await auditRowsFor(ids.ticketInactiveNoop)).toHaveLength(0);
  });

  it("serializes two connections submitting the same version: one wins, one conflicts", async () => {
    const targetForWinner: Record<string, string> = {
      [ids.agentA]: "Aaron Agent",
      [ids.agentB]: "Bea Agent",
    };
    const pools = [
      new pg.Pool({ connectionString: databaseUrl, max: 1 }),
      new pg.Pool({ connectionString: databaseUrl, max: 1 }),
    ];

    const run = (pool: pg.Pool, target: string) => {
      const db = drizzle({ client: pool });
      return db.transaction(async (tx) => {
        await tx.execute(sql`set local role tcktr_app`);
        await tx.execute(
          sql`select set_config('request.jwt.claims', ${JSON.stringify(
            claimsFor(ids.adminA).claims,
          )}, true)`,
        );
        await tx.execute(
          sql`select set_config('request.jwt.claim.sub', ${ids.adminA}, true)`,
        );
        return assignTicketInTransaction(tx as DbTransaction, {
          organizationId: ids.orgA,
          ticketId: ids.ticketRace,
          input: assignmentInput(target, 1),
        });
      });
    };

    try {
      const results = await Promise.allSettled([
        run(pools[0], ids.agentA),
        run(pools[1], ids.agentB),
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
      expect(rejected[0].reason).toBeInstanceOf(ConflictError);
      if (fulfilled[0]?.status !== "fulfilled") {
        throw new Error("expected one fulfilled race participant");
      }

      const winnerId = fulfilled[0].value.assignee?.userId;
      expect(winnerId === ids.agentA || winnerId === ids.agentB).toBe(true);
      expect(fulfilled[0].value).toEqual({
        assignee: {
          userId: winnerId,
          displayName: targetForWinner[winnerId as string],
        },
        version: 2,
        changed: true,
      });

      expect(await ticketState(ids.ticketRace)).toMatchObject({
        assignee_user_id: winnerId,
        version: 2,
      });
      const events = await auditRowsFor(ids.ticketRace);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        event_type: "ticket.assigned",
        payload: {
          from_assignee_user_id: null,
          to_assignee_user_id: winnerId,
        },
      });
    } finally {
      await Promise.all(pools.map((pool) => pool.end()));
    }
  });
});

describe("assignment atomicity", () => {
  it("rolls the assignment and version back when the audit insert fails", async () => {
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

      return assignTicketInTransaction(proxy, {
        organizationId: ids.orgA,
        ticketId: ids.ticketAtomic,
        input: assignmentInput(ids.agentA, 1),
      });
    });

    await expect(run).rejects.toThrow("forced audit failure");
    expect(auditAttempted).toBe(true);

    expect(await ticketState(ids.ticketAtomic)).toMatchObject({
      assignee_user_id: null,
      version: 1,
      status: "open",
    });
    expect(
      new Date((await ticketState(ids.ticketAtomic)).updated_at).toISOString(),
    ).toBe(SEEDED_UPDATED_AT);
    expect(await auditRowsFor(ids.ticketAtomic)).toHaveLength(0);
  });
});
