import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../../lib/db/with-user-transaction";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import type { TicketPriority, TicketStatus } from "../../tickets/schemas";
import type { DashboardCounts } from "../domain";
import {
  getDashboardSnapshotForClaims,
  getTicketCountsRevisionForClaims,
} from "../queries";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("dashboard-rls");

let postgres: pg.Client;

const ids = {
  orgA: run.uuid(),
  orgB: run.uuid(),
  ownerA: run.uuid(),
  adminA: run.uuid(),
  agentShared: run.uuid(),
  customerA: run.uuid(),
  customerC: run.uuid(),
  suspendedA: run.uuid(),
  removedA: run.uuid(),
  deletedA: run.uuid(),
  outsider: run.uuid(),
  ownerB: run.uuid(),
  customerB: run.uuid(),
} as const;

const slugA = run.slug("dashboard-rls-a");
const slugB = run.slug("dashboard-rls-b");

type TicketSpec = {
  status: TicketStatus;
  priority: TicketPriority;
  assignee: string | null;
  customer: string;
  updatedAt: string;
};

type SeededTicket = TicketSpec & { id: string; number: number };

function makeTickets(specs: TicketSpec[]): SeededTicket[] {
  return specs.map((spec, index) => ({
    ...spec,
    id: run.uuid(),
    number: index + 1,
  }));
}

// Every A ticket belongs to customer C except A6, which belongs to customer A,
// so the raw policy assertion proves a customer sees only their own rows.
const orgATickets = makeTickets([
  {
    status: "open",
    priority: "low",
    assignee: ids.agentShared,
    customer: ids.customerC,
    updatedAt: "2026-12-03T10:00:00.000Z",
  },
  {
    status: "in_progress",
    priority: "normal",
    assignee: ids.ownerA,
    customer: ids.customerC,
    updatedAt: "2026-12-03T10:01:00.000Z",
  },
  {
    status: "waiting_for_customer",
    priority: "high",
    assignee: null,
    customer: ids.customerC,
    updatedAt: "2026-12-03T10:02:00.000Z",
  },
  {
    status: "resolved",
    priority: "urgent",
    assignee: ids.agentShared,
    customer: ids.customerC,
    updatedAt: "2026-12-03T10:03:00.000Z",
  },
  {
    status: "closed",
    priority: "low",
    assignee: null,
    customer: ids.customerC,
    updatedAt: "2026-12-03T10:04:00.000Z",
  },
  {
    status: "open",
    priority: "normal",
    assignee: ids.agentShared,
    customer: ids.customerA,
    updatedAt: "2026-12-03T10:05:00.000Z",
  },
]);

// One B ticket per status and priority bucket, one assigned to the shared
// viewer and two unassigned, so a missing organisation predicate cannot pass
// vacuously.
const orgBTickets = makeTickets([
  {
    status: "open",
    priority: "low",
    assignee: ids.agentShared,
    customer: ids.customerB,
    updatedAt: "2026-12-04T10:00:00.000Z",
  },
  {
    status: "in_progress",
    priority: "normal",
    assignee: ids.ownerB,
    customer: ids.customerB,
    updatedAt: "2026-12-04T10:01:00.000Z",
  },
  {
    status: "waiting_for_customer",
    priority: "high",
    assignee: null,
    customer: ids.customerB,
    updatedAt: "2026-12-04T10:02:00.000Z",
  },
  {
    status: "resolved",
    priority: "urgent",
    assignee: ids.ownerB,
    customer: ids.customerB,
    updatedAt: "2026-12-04T10:03:00.000Z",
  },
  {
    status: "closed",
    priority: "normal",
    assignee: null,
    customer: ids.customerB,
    updatedAt: "2026-12-04T10:04:00.000Z",
  },
]);

const expectedOrgACounts: DashboardCounts = {
  total: 6,
  byStatus: {
    open: 2,
    in_progress: 1,
    waiting_for_customer: 1,
    resolved: 1,
    closed: 1,
  },
  byPriority: { low: 2, normal: 2, high: 1, urgent: 1 },
  assignedToViewer: 0,
  unassigned: 2,
};

const expectedOrgBCounts: DashboardCounts = {
  total: 5,
  byStatus: {
    open: 1,
    in_progress: 1,
    waiting_for_customer: 1,
    resolved: 1,
    closed: 1,
  },
  byPriority: { low: 1, normal: 2, high: 1, urgent: 1 },
  assignedToViewer: 0,
  unassigned: 2,
};

const orgATicketIds = orgATickets.map((ticket) => ticket.id);
const orgBTicketIds = orgBTickets.map((ticket) => ticket.id);
const orgBSubjects = orgBTickets.map((ticket) => `B ticket ${ticket.number}`);

for (const ticket of [...orgATickets, ...orgBTickets]) {
  run.track("tickets", ticket.id);
}
for (const profileId of [
  ids.ownerA,
  ids.adminA,
  ids.agentShared,
  ids.customerA,
  ids.customerC,
  ids.suspendedA,
  ids.removedA,
  ids.deletedA,
  ids.outsider,
  ids.ownerB,
  ids.customerB,
]) {
  run.trackProfile(profileId);
}
run.trackOrganization(ids.orgA);
run.trackOrganization(ids.orgB);
run.track("organization_slugs", slugA);
run.track("organization_slugs", slugB);

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

async function insertTickets(
  organizationId: string,
  prefix: string,
  tickets: SeededTicket[],
): Promise<void> {
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, assignee_user_id,
        subject, status, priority, created_at, updated_at)
     select * from unnest(
       $1::uuid[], $2::uuid[], $3::int[], $4::uuid[], $5::uuid[],
       $6::text[], $7::text[], $8::text[], $9::timestamptz[], $10::timestamptz[]
     )`,
    [
      tickets.map((ticket) => ticket.id),
      tickets.map(() => organizationId),
      tickets.map((ticket) => ticket.number),
      tickets.map((ticket) => ticket.customer),
      tickets.map((ticket) => ticket.assignee),
      tickets.map((ticket) => `${prefix}${ticket.number}`),
      tickets.map((ticket) => ticket.status),
      tickets.map((ticket) => ticket.priority),
      tickets.map((ticket) => ticket.updatedAt),
      tickets.map((ticket) => ticket.updatedAt),
    ],
  );
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Owner A'),
       ($2, 'Admin A'),
       ($3, 'Shared Agent'),
       ($4, 'Customer A'),
       ($5, 'Customer C'),
       ($6, 'Suspended A'),
       ($7, 'Removed A'),
       ($8, 'Deleted A'),
       ($9, 'Outsider'),
       ($10, 'Owner B'),
       ($11, 'Customer B')`,
    [
      ids.ownerA,
      ids.adminA,
      ids.agentShared,
      ids.customerA,
      ids.customerC,
      ids.suspendedA,
      ids.removedA,
      ids.deletedA,
      ids.outsider,
      ids.ownerB,
      ids.customerB,
    ],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Dashboard RLS A', $3),
       ($2, 'Dashboard RLS B', $4)`,
    [ids.orgA, ids.orgB, slugA, slugB],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3), ($2, $4)`,
    [slugA, slugB, ids.orgA, ids.orgB],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $3, 'owner', 'active'),
       ($1, $4, 'admin', 'active'),
       ($1, $5, 'agent', 'active'),
       ($1, $6, 'customer', 'active'),
       ($1, $7, 'customer', 'active'),
       ($1, $8, 'admin', 'suspended'),
       ($1, $9, 'agent', 'removed'),
       ($1, $10, 'agent', 'deleted_user'),
       ($2, $11, 'owner', 'active'),
       ($2, $5, 'agent', 'active'),
       ($2, $12, 'customer', 'active')`,
    [
      ids.orgA,
      ids.orgB,
      ids.ownerA,
      ids.adminA,
      ids.agentShared,
      ids.customerA,
      ids.customerC,
      ids.suspendedA,
      ids.removedA,
      ids.deletedA,
      ids.ownerB,
      ids.customerB,
    ],
  );

  await insertTickets(ids.orgA, "A ticket ", orgATickets);
  await insertTickets(ids.orgB, "B ticket ", orgBTickets);
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
    await getPool().end();
  }
});

async function ticketIdsAs(userId: string): Promise<string[]> {
  const rows = await withUserTransaction(claimsFor(userId), (tx) =>
    tx.execute<{ id: string }>(sql`select id from public.tickets`, "objects"),
  );
  return rows.map((row) => row.id).sort();
}

describe("tickets_select policy (raw SQL guard, unchanged by this slice)", () => {
  it("scopes rows by the caller's active staff organisations and customer ownership", async () => {
    const cases: Array<[string, string[]]> = [
      [ids.ownerA, orgATicketIds],
      [ids.adminA, orgATicketIds],
      [ids.agentShared, [...orgATicketIds, ...orgBTicketIds]],
      [ids.ownerB, orgBTicketIds],
      [ids.customerA, [orgATickets[5]!.id]],
      [ids.customerC, orgATickets.slice(0, 5).map((ticket) => ticket.id)],
      [ids.suspendedA, []],
      [ids.removedA, []],
      [ids.deletedA, []],
      [ids.outsider, []],
    ];

    for (const [userId, expected] of cases) {
      expect(await ticketIdsAs(userId), userId).toEqual([...expected].sort());
    }
  });
});

describe("dashboard queries under RLS", () => {
  const staffCases = [
    {
      role: "owner",
      userId: ids.ownerA,
      assignedToViewer: 1,
      assignedNumbers: [2],
    },
    {
      role: "admin",
      userId: ids.adminA,
      assignedToViewer: 0,
      assignedNumbers: [] as number[],
    },
    {
      role: "agent",
      userId: ids.agentShared,
      assignedToViewer: 3,
      assignedNumbers: [6, 4, 1],
    },
  ];

  it.each(staffCases)(
    "lets an active $role see only the requested organisation's counts and queues",
    async ({ userId, assignedToViewer, assignedNumbers }) => {
      const snapshot = await getDashboardSnapshotForClaims(
        claimsFor(userId),
        ids.orgA,
      );

      expect(snapshot).not.toBeNull();
      expect(snapshot!.counts).toEqual({
        ...expectedOrgACounts,
        assignedToViewer,
      });
      expect(snapshot!.queues.assigned.map((ticket) => ticket.number)).toEqual(
        assignedNumbers,
      );
      expect(
        snapshot!.queues.unassigned.map((ticket) => ticket.number),
      ).toEqual([5, 3]);

      const revision = await getTicketCountsRevisionForClaims(
        claimsFor(userId),
        ids.orgA,
      );
      expect(revision).not.toBeNull();
      expect(revision!.revision).toBe(snapshot!.revision);

      for (const ticket of [
        ...snapshot!.queues.assigned,
        ...snapshot!.queues.unassigned,
      ]) {
        expect(orgBTicketIds).not.toContain(ticket.id);
        expect(orgBSubjects).not.toContain(ticket.subject);
      }
    },
  );

  it("scopes a staff member who belongs to both organisations to the requested one", async () => {
    const inA = await getDashboardSnapshotForClaims(
      claimsFor(ids.agentShared),
      ids.orgA,
    );
    const inB = await getDashboardSnapshotForClaims(
      claimsFor(ids.agentShared),
      ids.orgB,
    );

    expect(inA!.counts).toEqual({
      ...expectedOrgACounts,
      assignedToViewer: 3,
    });
    expect(inB!.counts).toEqual({
      ...expectedOrgBCounts,
      assignedToViewer: 1,
    });
    expect(inB!.queues.assigned.map((ticket) => ticket.number)).toEqual([1]);
    expect(inB!.queues.unassigned.map((ticket) => ticket.number)).toEqual([
      5, 3,
    ]);
    for (const ticket of inB!.queues.assigned) {
      expect(orgATicketIds).not.toContain(ticket.id);
    }
  });

  it.each([
    ["customer", ids.customerA],
    ["outsider", ids.outsider],
    ["suspended", ids.suspendedA],
    ["removed", ids.removedA],
    ["deleted_user", ids.deletedA],
  ])("returns null for a %s", async (_role, userId) => {
    await expect(
      getDashboardSnapshotForClaims(claimsFor(userId), ids.orgA),
    ).resolves.toBeNull();
    await expect(
      getTicketCountsRevisionForClaims(claimsFor(userId), ids.orgA),
    ).resolves.toBeNull();
  });

  it("returns null for staff of another organisation requesting organisation B", async () => {
    await expect(
      getDashboardSnapshotForClaims(claimsFor(ids.ownerA), ids.orgB),
    ).resolves.toBeNull();
    await expect(
      getTicketCountsRevisionForClaims(claimsFor(ids.ownerA), ids.orgB),
    ).resolves.toBeNull();
  });

  it("returns null for both functions without verified claims", async () => {
    await expect(
      getDashboardSnapshotForClaims(null, ids.orgA),
    ).resolves.toBeNull();
    await expect(
      getTicketCountsRevisionForClaims(null, ids.orgA),
    ).resolves.toBeNull();
  });
});
