import pg from "pg";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../../lib/db/with-user-transaction";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import { createReply } from "../../conversations/mutations";
import {
  assignTicket,
  createTicket,
  updateTicket,
} from "../../tickets/mutations";
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketPriority,
  type TicketStatus,
} from "../../tickets/schemas";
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

const run = createIntegrationRun("dashboard-queries");

let postgres: pg.Client;

const ids = {
  orgA: run.uuid(),
  orgB: run.uuid(),
  ownerA: run.uuid(),
  adminA: run.uuid(),
  agentA: run.uuid(),
  customerA: run.uuid(),
  ownerB: run.uuid(),
  customerB: run.uuid(),
} as const;

const slugA = run.slug("dashboard-a");
const slugB = run.slug("dashboard-b");

type TicketSpec = {
  status: TicketStatus;
  priority: TicketPriority;
  assignee: string | null;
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

// Thirteen organisation A tickets exercise every status and priority bucket,
// a closed assigned ticket, two unassigned tickets and more assigned-to-viewer
// rows than the six-row preview limit.
const orgATickets = makeTickets([
  {
    status: "open",
    priority: "low",
    assignee: ids.agentA,
    updatedAt: "2026-12-01T10:00:00.000Z",
  },
  {
    status: "open",
    priority: "normal",
    assignee: ids.agentA,
    updatedAt: "2026-12-01T10:01:00.000Z",
  },
  {
    status: "in_progress",
    priority: "high",
    assignee: ids.agentA,
    updatedAt: "2026-12-01T10:02:00.000Z",
  },
  {
    status: "waiting_for_customer",
    priority: "urgent",
    assignee: ids.agentA,
    updatedAt: "2026-12-01T10:03:00.000Z",
  },
  {
    status: "resolved",
    priority: "normal",
    assignee: ids.agentA,
    updatedAt: "2026-12-01T10:04:00.000Z",
  },
  {
    status: "closed",
    priority: "low",
    assignee: ids.agentA,
    updatedAt: "2026-12-01T10:05:00.000Z",
  },
  {
    status: "open",
    priority: "normal",
    assignee: ids.agentA,
    updatedAt: "2026-12-01T10:06:00.000Z",
  },
  {
    status: "in_progress",
    priority: "low",
    assignee: ids.agentA,
    updatedAt: "2026-12-01T10:07:00.000Z",
  },
  {
    status: "resolved",
    priority: "high",
    assignee: ids.agentA,
    updatedAt: "2026-12-01T10:08:00.000Z",
  },
  // Same timestamp as the ticket above: the preview orders number desc.
  {
    status: "waiting_for_customer",
    priority: "normal",
    assignee: ids.agentA,
    updatedAt: "2026-12-01T10:08:00.000Z",
  },
  {
    status: "open",
    priority: "high",
    assignee: null,
    updatedAt: "2026-12-01T10:09:00.000Z",
  },
  {
    status: "closed",
    priority: "urgent",
    assignee: null,
    updatedAt: "2026-12-01T10:10:00.000Z",
  },
  {
    status: "open",
    priority: "normal",
    assignee: ids.adminA,
    updatedAt: "2026-12-01T10:11:00.000Z",
  },
]);

const orgBTickets = makeTickets([
  {
    status: "open",
    priority: "normal",
    assignee: ids.ownerB,
    updatedAt: "2026-12-02T10:00:00.000Z",
  },
  {
    status: "closed",
    priority: "urgent",
    assignee: null,
    updatedAt: "2026-12-02T10:01:00.000Z",
  },
]);

const expectedOrgACounts: DashboardCounts = {
  total: 13,
  byStatus: {
    open: 5,
    in_progress: 2,
    waiting_for_customer: 2,
    resolved: 2,
    closed: 2,
  },
  byPriority: { low: 3, normal: 5, high: 3, urgent: 2 },
  assignedToViewer: 10,
  unassigned: 2,
};

for (const ticket of [...orgATickets, ...orgBTickets]) {
  run.track("tickets", ticket.id);
}
run.trackProfile(ids.ownerA);
run.trackProfile(ids.adminA);
run.trackProfile(ids.agentA);
run.trackProfile(ids.customerA);
run.trackProfile(ids.ownerB);
run.trackProfile(ids.customerB);
run.trackOrganization(ids.orgA);
run.trackOrganization(ids.orgB);
run.track("organization_slugs", slugA);
run.track("organization_slugs", slugB);

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

async function insertTickets(
  organizationId: string,
  customerUserId: string,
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
      tickets.map(() => customerUserId),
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
       ($3, 'Agent A'),
       ($4, 'Customer A'),
       ($5, 'Owner B'),
       ($6, 'Customer B')`,
    [
      ids.ownerA,
      ids.adminA,
      ids.agentA,
      ids.customerA,
      ids.ownerB,
      ids.customerB,
    ],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Dashboard A', $3),
       ($2, 'Dashboard B', $4)`,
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
       ($2, $7, 'owner', 'active'),
       ($2, $8, 'customer', 'active')`,
    [
      ids.orgA,
      ids.orgB,
      ids.ownerA,
      ids.adminA,
      ids.agentA,
      ids.customerA,
      ids.ownerB,
      ids.customerB,
    ],
  );

  await insertTickets(ids.orgA, ids.customerA, "A ticket ", orgATickets);
  await insertTickets(ids.orgB, ids.customerB, "B ticket ", orgBTickets);
});

beforeEach(async () => {
  // A rerun starts with an empty creation window for this run's users.
  await postgres.query(
    "delete from private.rate_limit_counters where user_id = any($1::uuid[])",
    [run.ownedIds().userIds],
  );
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
    await getPool().end();
  }
});

describe("getDashboardSnapshotForClaims", () => {
  it("returns the organisation counts, queues and revision", async () => {
    const snapshot = await getDashboardSnapshotForClaims(
      claimsFor(ids.agentA),
      ids.orgA,
    );

    expect(snapshot).not.toBeNull();
    expect(snapshot?.counts).toEqual(expectedOrgACounts);
    expect(Object.keys(snapshot!.counts.byStatus)).toEqual([
      ...TICKET_STATUSES,
    ]);
    expect(Object.keys(snapshot!.counts.byPriority)).toEqual([
      ...TICKET_PRIORITIES,
    ]);
    for (const value of [
      snapshot!.counts.total,
      ...Object.values(snapshot!.counts.byStatus),
      ...Object.values(snapshot!.counts.byPriority),
      snapshot!.counts.assignedToViewer,
      snapshot!.counts.unassigned,
    ]) {
      expect(typeof value).toBe("number");
    }

    // Six newest assigned rows; the equal-timestamp pair orders number desc.
    expect(snapshot!.queues.assigned.map((ticket) => ticket.number)).toEqual([
      10, 9, 8, 7, 6, 5,
    ]);
    expect(
      snapshot!.queues.assigned.every(
        (ticket) => ticket.assigneeDisplayName === "Agent A",
      ),
    ).toBe(true);
    expect(snapshot!.queues.assigned[0]?.updatedAt).toBe(
      "2026-12-01T10:08:00.000Z",
    );
    expect(snapshot!.queues.unassigned.map((ticket) => ticket.number)).toEqual([
      12, 11,
    ]);
    expect(
      snapshot!.queues.unassigned.every(
        (ticket) => ticket.assigneeDisplayName === null,
      ),
    ).toBe(true);
    expect(Number.isNaN(Date.parse(snapshot!.updatedAt))).toBe(false);
  });

  it("counts closed tickets in the totals and in the assigned preview", async () => {
    const snapshot = await getDashboardSnapshotForClaims(
      claimsFor(ids.agentA),
      ids.orgA,
    );

    expect(snapshot!.counts.byStatus.closed).toBe(2);
    expect(snapshot!.counts.total).toBe(13);
    expect(
      snapshot!.queues.assigned.find((ticket) => ticket.number === 6)?.status,
    ).toBe("closed");
  });

  it("returns null without verified claims", async () => {
    await expect(
      getDashboardSnapshotForClaims(null, ids.orgA),
    ).resolves.toBeNull();
  });
});

describe("getTicketCountsRevisionForClaims", () => {
  it("matches the snapshot revision for the same data", async () => {
    const snapshot = await getDashboardSnapshotForClaims(
      claimsFor(ids.ownerA),
      ids.orgA,
    );
    const revision = await getTicketCountsRevisionForClaims(
      claimsFor(ids.ownerA),
      ids.orgA,
    );

    expect(revision).not.toBeNull();
    expect(revision!.revision).toBe(snapshot!.revision);
    expect(Number.isNaN(Date.parse(revision!.updatedAt))).toBe(false);
  });

  it("changes after another staff member creates, assigns, unassigns, or updates status and priority", async () => {
    const viewer = claimsFor(ids.agentA);
    let previous = (await getTicketCountsRevisionForClaims(viewer, ids.orgA))!
      .revision;

    async function expectChanged(label: string): Promise<void> {
      const current = (await getTicketCountsRevisionForClaims(
        viewer,
        ids.orgA,
      ))!.revision;
      expect(current, label).not.toBe(previous);
      previous = current;
    }

    await assignTicket(claimsFor(ids.ownerA), ids.orgA, orgATickets[12]!.id, {
      assigneeUserId: ids.agentA,
      version: 1,
    });
    await expectChanged("assignment");

    await assignTicket(claimsFor(ids.ownerA), ids.orgA, orgATickets[2]!.id, {
      assigneeUserId: "unassigned",
      version: 1,
    });
    await expectChanged("unassignment");

    await updateTicket(claimsFor(ids.adminA), ids.orgA, orgATickets[0]!.id, {
      field: "status",
      status: "in_progress",
      version: 1,
    });
    await expectChanged("status");

    await updateTicket(claimsFor(ids.adminA), ids.orgA, orgATickets[1]!.id, {
      field: "priority",
      priority: "urgent",
      version: 1,
    });
    await expectChanged("priority");

    const created = await createTicket(claimsFor(ids.customerA), ids.orgA, {
      subject: "A new request",
      description: "Something new came in.",
      idempotencyKey: run.uuid(),
    });
    run.track("tickets", created.id);
    await expectChanged("create");
  });

  it("ignores another organisation's update", async () => {
    const before = (await getTicketCountsRevisionForClaims(
      claimsFor(ids.ownerA),
      ids.orgA,
    ))!.revision;

    await updateTicket(claimsFor(ids.ownerB), ids.orgB, orgBTickets[0]!.id, {
      field: "status",
      status: "in_progress",
      version: 1,
    });

    const after = (await getTicketCountsRevisionForClaims(
      claimsFor(ids.ownerA),
      ids.orgA,
    ))!.revision;
    expect(after).toBe(before);
  });

  it("returns null without verified claims", async () => {
    await expect(
      getTicketCountsRevisionForClaims(null, ids.orgA),
    ).resolves.toBeNull();
  });
});

describe("ticket revision counter", () => {
  async function revisionValue(
    userId: string,
    organizationId: string,
  ): Promise<number> {
    const rows = await withUserTransaction(claimsFor(userId), (tx) =>
      tx.execute<{ revision: string | null }>(
        sql`select private.ticket_revision(${organizationId}) as revision`,
        "objects",
      ),
    );
    expect(rows[0]?.revision).not.toBeNull();
    return Number(rows[0]!.revision);
  }

  async function storedRevision(organizationId: string): Promise<string> {
    const result = await postgres.query<{ revision: string }>(
      "select revision::text from private.ticket_revisions where organization_id = $1",
      [organizationId],
    );
    return result.rows[0]?.revision ?? "0";
  }

  async function ticketVersion(ticketId: string): Promise<number> {
    const result = await postgres.query<{ version: number }>(
      "select version from public.tickets where id = $1",
      [ticketId],
    );
    return result.rows[0]!.version;
  }

  it("bumps exactly once for a multi-row statement in one organisation", async () => {
    const before = await revisionValue(ids.ownerA, ids.orgA);

    await postgres.query(
      "update public.tickets set priority = 'high' where organization_id = $1",
      [ids.orgA],
    );

    expect(await revisionValue(ids.ownerA, ids.orgA)).toBe(before + 1);
  });

  it("bumps each organisation once when one statement touches two organisations", async () => {
    const beforeA = await revisionValue(ids.ownerA, ids.orgA);
    const beforeB = await revisionValue(ids.ownerB, ids.orgB);

    await postgres.query(
      "update public.tickets set priority = 'urgent' where organization_id in ($1, $2)",
      [ids.orgA, ids.orgB],
    );

    expect(await revisionValue(ids.ownerA, ids.orgA)).toBe(beforeA + 1);
    expect(await revisionValue(ids.ownerB, ids.orgB)).toBe(beforeB + 1);
  });

  it("does not bump for a rolled-back write", async () => {
    const before = await revisionValue(ids.ownerA, ids.orgA);

    await postgres.query("begin");
    await postgres.query(
      "update public.tickets set priority = 'low' where organization_id = $1",
      [ids.orgA],
    );
    await postgres.query("rollback");

    expect(await revisionValue(ids.ownerA, ids.orgA)).toBe(before);
  });

  it("bumps on ticket delete", async () => {
    const ticketId = run.uuid();
    const number = await postgres.query<{ number: number }>(
      "select coalesce(max(number), 0) + 1000 as number from public.tickets where organization_id = $1",
      [ids.orgA],
    );
    await postgres.query(
      `insert into public.tickets
         (id, organization_id, number, customer_user_id, subject, status, priority)
       values ($1, $2, $3, $4, 'Delete me', 'open', 'normal')`,
      [ticketId, ids.orgA, number.rows[0]!.number, ids.customerA],
    );

    const before = await revisionValue(ids.ownerA, ids.orgA);
    await postgres.query("delete from public.tickets where id = $1", [
      ticketId,
    ]);

    expect(await revisionValue(ids.ownerA, ids.orgA)).toBe(before + 1);
  });

  it("advances twice for two concurrent committed writes", async () => {
    const first = orgATickets[10]!;
    const second = orgATickets[11]!;
    const before = await revisionValue(ids.ownerA, ids.orgA);
    const [firstVersion, secondVersion] = await Promise.all([
      ticketVersion(first.id),
      ticketVersion(second.id),
    ]);

    await Promise.all([
      assignTicket(claimsFor(ids.ownerA), ids.orgA, first.id, {
        assigneeUserId: ids.agentA,
        version: firstVersion,
      }),
      assignTicket(claimsFor(ids.ownerA), ids.orgA, second.id, {
        assigneeUserId: ids.agentA,
        version: secondVersion,
      }),
    ]);

    expect(await revisionValue(ids.ownerA, ids.orgA)).toBe(before + 2);
  });

  it("bumps on a public reply and on a customer reopen, and the probe then differs from the page snapshot", async () => {
    const snapshot = await getDashboardSnapshotForClaims(
      claimsFor(ids.ownerA),
      ids.orgA,
    );

    await createReply(claimsFor(ids.customerA), ids.orgA, orgATickets[0]!.id, {
      body: "A public reply",
      visibility: "public",
      idempotencyKey: run.uuid(),
      version: await ticketVersion(orgATickets[0]!.id),
    });

    const reopened = await createReply(
      claimsFor(ids.customerA),
      ids.orgA,
      orgATickets[8]!.id,
      {
        body: "This resolved request is still open",
        visibility: "public",
        idempotencyKey: run.uuid(),
        version: await ticketVersion(orgATickets[8]!.id),
      },
    );
    expect(reopened.reopened).toBe(true);

    const probe = await getTicketCountsRevisionForClaims(
      claimsFor(ids.ownerA),
      ids.orgA,
    );
    expect(probe!.revision).not.toBe(snapshot!.revision);
  });

  it("bumps when a membership change unassigns tickets", async () => {
    const before = await revisionValue(ids.ownerA, ids.orgA);

    await postgres.query(
      "update public.memberships set status = 'suspended' where organization_id = $1 and user_id = $2",
      [ids.orgA, ids.agentA],
    );

    expect(await revisionValue(ids.ownerA, ids.orgA)).toBeGreaterThan(before);

    await postgres.query(
      "update public.memberships set status = 'active' where organization_id = $1 and user_id = $2",
      [ids.orgA, ids.agentA],
    );
  });

  it("denies direct counter reads to the app role", async () => {
    let failure: unknown;
    try {
      await withUserTransaction(claimsFor(ids.agentA), (tx) =>
        tx.execute(sql`select revision from private.ticket_revisions`),
      );
    } catch (error) {
      failure = error;
    }

    expect(failure).toBeDefined();
    const cause = (failure as { cause?: unknown }).cause;
    expect(String(cause)).toMatch(/permission denied/i);
  });

  it("returns the counter to active staff through the helper", async () => {
    const expected = await storedRevision(ids.orgA);

    const rows = await withUserTransaction(claimsFor(ids.agentA), (tx) =>
      tx.execute<{ revision: string | null }>(
        sql`select private.ticket_revision(${ids.orgA}) as revision`,
        "objects",
      ),
    );

    expect(rows[0]?.revision).toBe(expected);
  });

  it("reads a missing counter row as 0 and creates it on the first write", async () => {
    const organizationId = run.uuid();
    const staffId = run.uuid();
    const slug = run.slug("revision-new-org");
    run.trackOrganization(organizationId);
    run.trackProfile(staffId);
    run.track("organization_slugs", slug);

    await postgres.query(
      "insert into public.profiles (id, display_name) values ($1, 'Fresh Staff')",
      [staffId],
    );
    await postgres.query(
      "insert into public.organizations (id, name, slug) values ($1, 'Fresh Org', $2)",
      [organizationId, slug],
    );
    await postgres.query(
      "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
      [slug, organizationId],
    );
    await postgres.query(
      `insert into public.memberships (organization_id, user_id, role, status) values
         ($1, $2, 'owner', 'active'), ($1, $3, 'customer', 'active')`,
      [organizationId, staffId, ids.customerA],
    );

    const readRevision = async () => {
      const rows = await withUserTransaction(claimsFor(staffId), (tx) =>
        tx.execute<{ revision: string | null }>(
          sql`select private.ticket_revision(${organizationId}) as revision`,
          "objects",
        ),
      );
      return rows[0]?.revision;
    };

    expect(await readRevision()).toBe("0");

    await postgres.query(
      `insert into public.tickets
         (organization_id, number, customer_user_id, subject, status, priority)
       values ($1, 1, $2, 'First ticket', 'open', 'normal')`,
      [organizationId, ids.customerA],
    );

    expect(await readRevision()).toBe("1");
  });

  it("returns no counter to customers and non-members through the helper", async () => {
    for (const userId of [ids.customerA, run.uuid()]) {
      const rows = await withUserTransaction(claimsFor(userId), (tx) =>
        tx.execute<{ revision: string | null }>(
          sql`select private.ticket_revision(${ids.orgA}) as revision`,
          "objects",
        ),
      );

      expect(rows[0]?.revision, userId).toBeNull();
    }
  });
});
