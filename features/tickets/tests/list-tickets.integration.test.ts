import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import { countTickets, listAssignableStaff, listTickets } from "../queries";
import { parseQueueSearchParams } from "../schemas";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const ids = {
  staffA: "a7000000-0000-4000-8000-000000000001",
  customerA: "a7000000-0000-4000-8000-000000000002",
  staffB: "a7000000-0000-4000-8000-000000000003",
  customerB: "a7000000-0000-4000-8000-000000000004",
  ownerC: "a7000000-0000-4000-8000-000000000005",
  ownerD: "a7000000-0000-4000-8000-000000000006",
  customerD: "a7000000-0000-4000-8000-000000000007",
  adminB: "a7000000-0000-4000-8000-000000000008",
  agentB: "a7000000-0000-4000-8000-000000000009",
  suspendedB: "a7000000-0000-4000-8000-000000000010",
  customerB2: "a7000000-0000-4000-8000-000000000011",
  orgA: "a7100000-0000-4000-8000-000000000001",
  orgB: "a7100000-0000-4000-8000-000000000002",
  orgC: "a7100000-0000-4000-8000-000000000003",
  orgD: "a7100000-0000-4000-8000-000000000004",
  ticketA1: "a7200000-0000-4000-8000-000000000001",
  ticketA2: "a7200000-0000-4000-8000-000000000002",
  ticketB1: "a7200000-0000-4000-8000-000000000003",
  ticketB2: "a7200000-0000-4000-8000-000000000004",
  ticketB3: "a7200000-0000-4000-8000-000000000005",
  ticketB4: "a7200000-0000-4000-8000-000000000006",
  ticketB5: "a7200000-0000-4000-8000-000000000007",
} as const;

const profileIds = [
  ids.staffA,
  ids.customerA,
  ids.staffB,
  ids.customerB,
  ids.ownerC,
  ids.ownerD,
  ids.customerD,
  ids.adminB,
  ids.agentB,
  ids.suspendedB,
  ids.customerB2,
];
const organizationIds = [ids.orgA, ids.orgB, ids.orgC, ids.orgD];
const slugs = ["p5b-a", "p5b-b", "p5b-c", "p5b-d"] as const;

let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

async function cleanFixtures() {
  await postgres.query(
    "delete from public.tickets where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    "delete from public.memberships where organization_id = any($1::uuid[]) or user_id = any($2::uuid[])",
    [organizationIds, profileIds],
  );
  await postgres.query(
    "delete from public.organization_slugs where organization_id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    "delete from public.organizations where id = any($1::uuid[])",
    [organizationIds],
  );
  await postgres.query(
    "delete from public.profiles where id = any($1::uuid[])",
    [profileIds],
  );
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  await cleanFixtures();

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Staff A'),
       ($2, 'Customer A'),
       ($3, 'Staff B'),
       ($4, 'Customer B'),
       ($5, 'Owner C'),
       ($6, 'Owner D'),
       ($7, 'Customer D'),
       ($8, 'Ada Admin'),
       ($9, 'Zed Agent'),
       ($10, 'Sasha Suspended'),
       ($11, 'Nia Customer')`,
    profileIds,
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Queue A', $5),
       ($2, 'Queue B', $6),
       ($3, 'Queue Empty', $7),
       ($4, 'Queue Pages', $8)`,
    [...organizationIds, ...slugs],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $5), ($2, $6), ($3, $7), ($4, $8)`,
    [...slugs, ...organizationIds],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $3, 'owner', 'active'),
       ($1, $4, 'customer', 'active'),
       ($2, $5, 'owner', 'active'),
       ($2, $6, 'customer', 'active'),
       ($2, $12, 'admin', 'active'),
       ($2, $13, 'agent', 'active'),
       ($2, $14, 'agent', 'suspended'),
       ($2, $15, 'customer', 'active'),
       ($9, $7, 'owner', 'active'),
       ($10, $8, 'owner', 'active'),
       ($10, $11, 'customer', 'active')`,
    [
      ids.orgA,
      ids.orgB,
      ids.staffA,
      ids.customerA,
      ids.staffB,
      ids.customerB,
      ids.ownerC,
      ids.ownerD,
      ids.orgC,
      ids.orgD,
      ids.customerD,
      ids.adminB,
      ids.agentB,
      ids.suspendedB,
      ids.customerB2,
    ],
  );
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, assignee_user_id, subject, status, priority, updated_at)
     values
       ($1, $3, 1, $5, $8, 'Invoice shows the wrong address', 'open', 'high', '2026-12-01T10:00:00Z'),
       ($2, $3, 2, $5, null, 'CSV import failed', 'in_progress', 'urgent', '2026-12-02T10:00:00Z'),
       ($4, $6, 1, $7, null, 'Tenant B ticket', 'open', 'normal', '2026-12-03T10:00:00Z')`,
    [
      ids.ticketA1,
      ids.ticketA2,
      ids.orgA,
      ids.ticketB1,
      ids.customerA,
      ids.orgB,
      ids.customerB,
      ids.staffA,
    ],
  );
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, assignee_user_id, subject, status, priority, updated_at)
     values
       ($1, $5, 2, $6, $7, 'Guest checkout fails', 'open', 'high', '2026-12-04T10:00:00Z'),
       ($2, $5, 3, $8, null, 'Refund not received', 'resolved', 'low', '2026-12-05T10:00:00Z'),
       ($3, $5, 4, $6, $9, 'Address change', 'in_progress', 'normal', '2026-12-06T10:00:00Z'),
       ($4, $5, 5, $8, $9, 'Duplicate charge', 'open', 'urgent', '2026-12-06T10:00:00Z')`,
    [
      ids.ticketB2,
      ids.ticketB3,
      ids.ticketB4,
      ids.ticketB5,
      ids.orgB,
      ids.customerB2,
      ids.adminB,
      ids.customerB,
      ids.agentB,
    ],
  );
  await postgres.query(
    `insert into public.tickets
       (organization_id, number, customer_user_id, subject, status, priority, updated_at)
     select $1, g, $2, 'Bulk ticket ' || g, 'open', 'normal',
            now() - (g || ' minutes')::interval
       from generate_series(1, 21) as g`,
    [ids.orgD, ids.customerD],
  );
});

afterAll(async () => {
  await cleanFixtures();
  await postgres?.end();
  await getPool().end();
});

function filters(overrides: Record<string, string> = {}) {
  return parseQueueSearchParams(overrides);
}

describe("listTickets", () => {
  it("returns the real empty result for an organisation with no tickets", async () => {
    const result = await listTickets(
      claimsFor(ids.ownerC),
      ids.orgC,
      filters(),
    );

    expect(result).toEqual({
      rows: [],
      total: 0,
      page: 1,
      pageCount: 0,
    });
  });

  it("lists the organisation's tickets newest first with the row fields", async () => {
    const result = await listTickets(
      claimsFor(ids.staffA),
      ids.orgA,
      filters(),
    );

    expect(result.total).toBe(2);
    expect(result.pageCount).toBe(1);
    expect(result.rows.map((row) => row.number)).toEqual([2, 1]);
    expect(result.rows[0]).toEqual({
      id: ids.ticketA2,
      number: 2,
      subject: "CSV import failed",
      status: "in_progress",
      priority: "urgent",
      updatedAt: "2026-12-02T10:00:00.000Z",
    });
  });

  it("applies status, priority and search filters", async () => {
    const byStatus = await listTickets(
      claimsFor(ids.staffA),
      ids.orgA,
      filters({ status: "open" }),
    );
    expect(byStatus.rows.map((row) => row.number)).toEqual([1]);

    const byPriority = await listTickets(
      claimsFor(ids.staffA),
      ids.orgA,
      filters({ priority: "urgent" }),
    );
    expect(byPriority.rows.map((row) => row.number)).toEqual([2]);

    const bySubject = await listTickets(
      claimsFor(ids.staffA),
      ids.orgA,
      filters({ q: "csv" }),
    );
    expect(bySubject.rows.map((row) => row.number)).toEqual([2]);

    const byNumber = await listTickets(
      claimsFor(ids.staffA),
      ids.orgA,
      filters({ q: "1" }),
    );
    expect(byNumber.rows.map((row) => row.number)).toEqual([1]);
  });

  it("filters by assignee, including unassigned, and searches a tck- number", async () => {
    const unassigned = await listTickets(
      claimsFor(ids.staffA),
      ids.orgA,
      filters({ assignee: "unassigned" }),
    );
    expect(unassigned.rows.map((row) => row.number)).toEqual([2]);

    const assigned = await listTickets(
      claimsFor(ids.staffA),
      ids.orgA,
      filters({ assignee: ids.staffA }),
    );
    expect(assigned.rows.map((row) => row.number)).toEqual([1]);

    const byTicketNumber = await listTickets(
      claimsFor(ids.staffA),
      ids.orgA,
      filters({ q: "tck-2" }),
    );
    expect(byTicketNumber.rows.map((row) => row.number)).toEqual([2]);
  });

  it("never returns another tenant's ticket", async () => {
    const crossTenant = await listTickets(
      claimsFor(ids.staffA),
      ids.orgB,
      filters(),
    );
    expect(crossTenant.rows).toEqual([]);
    expect(crossTenant.total).toBe(0);

    const ownTenant = await listTickets(
      claimsFor(ids.staffA),
      ids.orgA,
      filters(),
    );
    expect(ownTenant.rows.map((row) => row.id)).not.toContain(ids.ticketB1);
  });

  it("returns exactly the filtered set for every filter and excludes the complement", async () => {
    const numbers = (result: Awaited<ReturnType<typeof listTickets>>) =>
      result.rows.map((row) => row.number);

    const open = await listTickets(
      claimsFor(ids.staffB),
      ids.orgB,
      filters({ status: "open" }),
    );
    expect(numbers(open)).toEqual([5, 2, 1]);

    const high = await listTickets(
      claimsFor(ids.staffB),
      ids.orgB,
      filters({ priority: "high" }),
    );
    expect(numbers(high)).toEqual([2]);

    const unassigned = await listTickets(
      claimsFor(ids.staffB),
      ids.orgB,
      filters({ assignee: "unassigned" }),
    );
    expect(numbers(unassigned)).toEqual([3, 1]);

    const ada = await listTickets(
      claimsFor(ids.staffB),
      ids.orgB,
      filters({ assignee: ids.adminB }),
    );
    expect(numbers(ada)).toEqual([2]);

    const zed = await listTickets(
      claimsFor(ids.staffB),
      ids.orgB,
      filters({ assignee: ids.agentB }),
    );
    expect(numbers(zed)).toEqual([5, 4]);

    const guest = await listTickets(
      claimsFor(ids.staffB),
      ids.orgB,
      filters({ q: "guest" }),
    );
    expect(numbers(guest)).toEqual([2]);

    const byNumberTwo = await listTickets(
      claimsFor(ids.staffB),
      ids.orgB,
      filters({ q: "2" }),
    );
    expect(numbers(byNumberTwo)).toEqual([2]);

    const tckFive = await listTickets(
      claimsFor(ids.staffB),
      ids.orgB,
      filters({ q: "TCK-5" }),
    );
    expect(numbers(tckFive)).toEqual([5]);

    const refund = await listTickets(
      claimsFor(ids.staffB),
      ids.orgB,
      filters({ q: "refund" }),
    );
    expect(numbers(refund)).toEqual([3]);

    const combined = await listTickets(
      claimsFor(ids.staffB),
      ids.orgB,
      filters({ status: "open", priority: "urgent" }),
    );
    expect(numbers(combined)).toEqual([5]);
  });

  it("breaks the updated_at tie consistently across identical calls", async () => {
    const first = await listTickets(claimsFor(ids.staffB), ids.orgB, filters());
    const second = await listTickets(
      claimsFor(ids.staffB),
      ids.orgB,
      filters(),
    );

    expect(first.rows.map((row) => row.number)).toEqual([5, 4, 3, 2, 1]);
    expect(second.rows.map((row) => row.number)).toEqual(
      first.rows.map((row) => row.number),
    );
  });

  it("gives staff every ticket and each customer only their own", async () => {
    const staffView = await listTickets(
      claimsFor(ids.staffB),
      ids.orgB,
      filters(),
    );
    expect(staffView.rows.map((row) => row.number)).toEqual([5, 4, 3, 2, 1]);

    const customerBView = await listTickets(
      claimsFor(ids.customerB),
      ids.orgB,
      filters(),
    );
    expect(customerBView.rows.map((row) => row.number)).toEqual([5, 3, 1]);

    const customerB2View = await listTickets(
      claimsFor(ids.customerB2),
      ids.orgB,
      filters(),
    );
    expect(customerB2View.rows.map((row) => row.number)).toEqual([4, 2]);
  });

  it("returns nothing without a session", async () => {
    const result = await listTickets(null, ids.orgA, filters());
    expect(result.rows).toEqual([]);
    expect(result.total).toBe(0);
  });

  it("summarises the same filtered queue for the header and pager", async () => {
    expect(
      await countTickets(claimsFor(ids.staffA), ids.orgA, filters()),
    ).toEqual({ total: 2, page: 1, pageCount: 1 });

    expect(
      await countTickets(claimsFor(ids.ownerC), ids.orgC, filters()),
    ).toEqual({ total: 0, page: 1, pageCount: 0 });

    expect(
      await countTickets(
        claimsFor(ids.ownerD),
        ids.orgD,
        filters({ page: "2" }),
      ),
    ).toEqual({ total: 21, page: 2, pageCount: 3 });

    expect(await countTickets(null, ids.orgA, filters())).toEqual({
      total: 0,
      page: 1,
      pageCount: 0,
    });
  });

  it("paginates at the fixed page size", async () => {
    const first = await listTickets(claimsFor(ids.ownerD), ids.orgD, filters());
    expect(first.total).toBe(21);
    expect(first.pageCount).toBe(3);
    expect(first.rows).toHaveLength(10);
    expect(first.rows[0]?.number).toBe(1);

    const second = await listTickets(
      claimsFor(ids.ownerD),
      ids.orgD,
      filters({ page: "2" }),
    );
    expect(second.page).toBe(2);
    expect(second.rows).toHaveLength(10);
    expect(second.rows[0]?.number).toBe(11);

    const third = await listTickets(
      claimsFor(ids.ownerD),
      ids.orgD,
      filters({ page: "3" }),
    );
    expect(third.page).toBe(3);
    expect(third.rows).toHaveLength(1);
    expect(third.rows[0]?.number).toBe(21);
  });
});

describe("listAssignableStaff", () => {
  it("lists the active staff in display-name order, excluding suspended and customers", async () => {
    const staff = await listAssignableStaff(claimsFor(ids.staffB), ids.orgB);

    expect(staff.map((row) => row.displayName)).toEqual([
      "Ada Admin",
      "Staff B",
      "Zed Agent",
    ]);
    expect(staff.map((row) => row.userId)).toEqual([
      ids.adminB,
      ids.staffB,
      ids.agentB,
    ]);
  });

  it("returns no assignable staff for a customer or a missing session", async () => {
    expect(
      await listAssignableStaff(claimsFor(ids.customerB), ids.orgB),
    ).toEqual([]);
    expect(
      await listAssignableStaff(claimsFor(ids.customerB2), ids.orgB),
    ).toEqual([]);
    expect(await listAssignableStaff(null, ids.orgB)).toEqual([]);
  });
});
