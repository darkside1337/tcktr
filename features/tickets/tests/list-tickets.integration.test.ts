import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "@/lib/db/client";
import { createIntegrationRun } from "@/tests/support/integration-run";
import { getTicketCountsRevisionForClaims } from "@/features/dashboard/queries";
import {
  countTickets,
  getStaffQueueSummaryForClaims,
  listAssignableStaff,
  listTickets,
} from "@/features/tickets/queries";
import { parseQueueSearchParams } from "@/features/tickets/schemas";
import { claimsFor } from "@/tests/support/attachments";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("list");

const ids = {
  staffA: run.uuid(),
  customerA: run.uuid(),
  staffB: run.uuid(),
  customerB: run.uuid(),
  ownerC: run.uuid(),
  ownerD: run.uuid(),
  customerD: run.uuid(),
  adminB: run.uuid(),
  agentB: run.uuid(),
  suspendedB: run.uuid(),
  customerB2: run.uuid(),
  orgA: run.uuid(),
  orgB: run.uuid(),
  orgC: run.uuid(),
  orgD: run.uuid(),
  orgE: run.uuid(),
  ownerE: run.uuid(),
  customerE: run.uuid(),
  ticketA1: run.uuid(),
  ticketA2: run.uuid(),
  ticketB1: run.uuid(),
  ticketB2: run.uuid(),
  ticketB3: run.uuid(),
  ticketB4: run.uuid(),
  ticketB5: run.uuid(),
  ticketE1: run.uuid(),
  ticketE2: run.uuid(),
  ticketE3: run.uuid(),
  ticketE4: run.uuid(),
  ticketE5: run.uuid(),
  ticketE6: run.uuid(),
  ticketE7: run.uuid(),
  ticketE8: run.uuid(),
  ticketE9: run.uuid(),
  ticketE10: run.uuid(),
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
  ids.ownerE,
  ids.customerE,
];
const organizationIds = [ids.orgA, ids.orgB, ids.orgC, ids.orgD, ids.orgE];
const slugs = [
  run.slug("a"),
  run.slug("b"),
  run.slug("c"),
  run.slug("d"),
  run.slug("e"),
] as const;
const ticketIds = [
  ids.ticketA1,
  ids.ticketA2,
  ids.ticketB1,
  ids.ticketB2,
  ids.ticketB3,
  ids.ticketB4,
  ids.ticketB5,
  ids.ticketE1,
  ids.ticketE2,
  ids.ticketE3,
  ids.ticketE4,
  ids.ticketE5,
  ids.ticketE6,
  ids.ticketE7,
  ids.ticketE8,
  ids.ticketE9,
  ids.ticketE10,
];

for (const profileId of profileIds) {
  run.trackProfile(profileId);
}
for (const organizationId of organizationIds) {
  run.trackOrganization(organizationId);
}
for (const slug of slugs) {
  run.track("organization_slugs", slug);
}
for (const ticketId of ticketIds) {
  run.track("tickets", ticketId);
}

let postgres: pg.Client;

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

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
       ($11, 'Nia Customer'),
       ($12, 'Owner E'),
       ($13, 'Customer E')`,
    profileIds,
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Queue A', $6),
       ($2, 'Queue B', $7),
       ($3, 'Queue Empty', $8),
       ($4, 'Queue Pages', $9),
       ($5, 'Queue Search', $10)`,
    [...organizationIds, ...slugs],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $6), ($2, $7), ($3, $8), ($4, $9), ($5, $10)`,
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
       ($10, $11, 'customer', 'active'),
       ($16, $17, 'owner', 'active'),
       ($16, $18, 'customer', 'active')`,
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
      ids.orgE,
      ids.ownerE,
      ids.customerE,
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
  const bulk = await postgres.query<{ id: string }>(
    `insert into public.tickets
       (organization_id, number, customer_user_id, subject, status, priority, updated_at)
     select $1, g, $2, 'Bulk ticket ' || g, 'open', 'normal',
            now() - (g || ' minutes')::interval
       from generate_series(1, 21) as g
     returning id`,
    [ids.orgD, ids.customerD],
  );
  for (const row of bulk.rows) {
    run.track("tickets", row.id);
  }
  const searchTickets = [
    [ids.ticketE1, 1, "Literal 50% discount"],
    [ids.ticketE2, 2, "Plain subject"],
    [ids.ticketE3, 3, "Order a_b reference"],
    [ids.ticketE4, 4, "Order axb reference"],
    [ids.ticketE5, 5, "Windows C:\\temp folder"],
    [ids.ticketE6, 6, "Trailing slash C:\\"],
    [ids.ticketE7, 7, "Backslash C:temp"],
    [ids.ticketE8, 8, "Callback 2147483648 requested"],
    [ids.ticketE9, 9, "Reference 9007199254740991"],
  ] as const;
  for (const [id, number, subject] of searchTickets) {
    await postgres.query(
      `insert into public.tickets
         (id, organization_id, number, customer_user_id, subject, status, priority, updated_at)
       values ($1, $2, $3, $4, $5, 'open', 'normal', now() - ($3::int || ' minutes')::interval)`,
      [id, ids.orgE, number, ids.customerE, subject],
    );
  }
  // assign_ticket_number adds one to an explicit number, so an insert at the
  // int4 maximum overflows. The boundary row is reached by updating afterwards.
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, subject, status, priority, updated_at)
     values ($1, $2, $3, $4, 'Boundary maximum ticket', 'open', 'normal', now())`,
    [ids.ticketE10, ids.orgE, 2_147_483_646, ids.customerE],
  );
  await postgres.query("update public.tickets set number = $1 where id = $2", [
    2_147_483_647,
    ids.ticketE10,
  ]);
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
    await getPool().end();
  }
});

function filters(overrides: Record<string, string> = {}) {
  return parseQueueSearchParams(overrides);
}

const numbers = (result: Awaited<ReturnType<typeof listTickets>>) =>
  result.rows.map((row) => row.number);
const listB = (overrides: Record<string, string> = {}) =>
  listTickets(claimsFor(ids.staffB), ids.orgB, filters(overrides));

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
      assigneeDisplayName: null,
      updatedAt: "2026-12-02T10:00:00.000Z",
    });
  });

  it("returns the assignee display name and null when unassigned", async () => {
    const result = await listTickets(
      claimsFor(ids.staffA),
      ids.orgA,
      filters(),
    );

    const assigned = result.rows.find((row) => row.number === 1);
    const unassigned = result.rows.find((row) => row.number === 2);

    expect(assigned?.assigneeDisplayName).toBe("Staff A");
    expect(unassigned?.assigneeDisplayName).toBeNull();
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
    const open = await listB({ status: "open" });
    expect(numbers(open)).toEqual([5, 2, 1]);

    const high = await listB({ priority: "high" });
    expect(numbers(high)).toEqual([2]);

    const unassigned = await listB({ assignee: "unassigned" });
    expect(numbers(unassigned)).toEqual([3, 1]);

    const ada = await listB({ assignee: ids.adminB });
    expect(numbers(ada)).toEqual([2]);

    const zed = await listB({ assignee: ids.agentB });
    expect(numbers(zed)).toEqual([5, 4]);

    const guest = await listB({ q: "guest" });
    expect(numbers(guest)).toEqual([2]);

    const byNumberTwo = await listB({ q: "2" });
    expect(numbers(byNumberTwo)).toEqual([2]);

    const tckFive = await listB({ q: "TCK-5" });
    expect(numbers(tckFive)).toEqual([5]);

    const refund = await listB({ q: "refund" });
    expect(numbers(refund)).toEqual([3]);

    const combined = await listB({ status: "open", priority: "urgent" });
    expect(numbers(combined)).toEqual([5]);
  });

  it("breaks the updated_at tie consistently across identical calls", async () => {
    const first = await listB();
    const second = await listB();

    expect(numbers(first)).toEqual([5, 4, 3, 2, 1]);
    expect(numbers(second)).toEqual(numbers(first));
  });

  it("gives staff every ticket and each customer only their own", async () => {
    const staffView = await listB();
    expect(numbers(staffView)).toEqual([5, 4, 3, 2, 1]);

    const customerBView = await listTickets(
      claimsFor(ids.customerB),
      ids.orgB,
      filters(),
    );
    expect(numbers(customerBView)).toEqual([5, 3, 1]);

    const customerB2View = await listTickets(
      claimsFor(ids.customerB2),
      ids.orgB,
      filters(),
    );
    expect(numbers(customerB2View)).toEqual([4, 2]);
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

  it("returns the filtered summary with a matching freshness revision", async () => {
    const result = await getStaffQueueSummaryForClaims(
      claimsFor(ids.staffA),
      ids.orgA,
      filters(),
    );
    const probe = await getTicketCountsRevisionForClaims(
      claimsFor(ids.staffA),
      ids.orgA,
    );

    expect(result.summary).toEqual({ total: 2, page: 1, pageCount: 1 });
    expect(result.revision).toEqual({
      revision: probe?.revision,
      updatedAt: expect.any(String),
    });

    expect(
      await getStaffQueueSummaryForClaims(null, ids.orgA, filters()),
    ).toEqual({
      summary: { total: 0, page: 1, pageCount: 0 },
      revision: null,
    });
  });

  it("reuses a known summary and still reads rows through RLS", async () => {
    const summary = await countTickets(
      claimsFor(ids.ownerD),
      ids.orgD,
      filters({ page: "2" }),
    );
    const result = await listTickets(
      claimsFor(ids.ownerD),
      ids.orgD,
      filters({ page: "2" }),
      summary,
    );

    expect(result.total).toBe(21);
    expect(result.pageCount).toBe(3);
    expect(result.page).toBe(2);
    expect(result.rows.map((row) => row.number)).toEqual([
      11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
    ]);

    const supplied = await listTickets(
      claimsFor(ids.ownerD),
      ids.orgD,
      filters(),
      { total: 99, page: 1, pageCount: 9 },
    );
    expect(supplied.total).toBe(99);
    expect(supplied.pageCount).toBe(9);
    expect(supplied.rows).toHaveLength(10);
  });

  it("treats %, _ and trailing backslash as literal characters in subject search", async () => {
    const percent = await listTickets(
      claimsFor(ids.ownerE),
      ids.orgE,
      filters({ q: "%" }),
    );
    expect(percent.total).toBe(1);
    expect(percent.rows.map((row) => row.number)).toEqual([1]);

    const underscore = await listTickets(
      claimsFor(ids.ownerE),
      ids.orgE,
      filters({ q: "a_b" }),
    );
    expect(underscore.total).toBe(1);
    expect(underscore.rows.map((row) => row.number)).toEqual([3]);

    const trailingBackslash = await listTickets(
      claimsFor(ids.ownerE),
      ids.orgE,
      filters({ q: "C:\\" }),
    );
    expect(trailingBackslash.total).toBe(2);
    expect(trailingBackslash.rows.map((row) => row.number)).toEqual([5, 6]);

    const backslashOnly = await listTickets(
      claimsFor(ids.ownerE),
      ids.orgE,
      filters({ q: "\\" }),
    );
    expect(backslashOnly.rows.map((row) => row.number)).toEqual([5, 6]);
  });

  it("bounds numeric search to the int4 range without failing the queue", async () => {
    const overflow = await listTickets(
      claimsFor(ids.ownerE),
      ids.orgE,
      filters({ q: "2147483648" }),
    );
    expect(overflow.total).toBe(1);
    expect(overflow.rows.map((row) => row.number)).toEqual([8]);

    const max = await listTickets(
      claimsFor(ids.ownerE),
      ids.orgE,
      filters({ q: "2147483647" }),
    );
    expect(max.rows.map((row) => row.number)).toEqual([2_147_483_647]);

    const maxPrefixed = await listTickets(
      claimsFor(ids.ownerE),
      ids.orgE,
      filters({ q: "TCK-2147483647" }),
    );
    expect(maxPrefixed.rows.map((row) => row.number)).toEqual([2_147_483_647]);

    const unsafe = await listTickets(
      claimsFor(ids.ownerE),
      ids.orgE,
      filters({ q: "9007199254740991" }),
    );
    expect(unsafe.rows.map((row) => row.number)).toEqual([9]);

    const huge = await listTickets(
      claimsFor(ids.ownerE),
      ids.orgE,
      filters({ q: "9".repeat(200) }),
    );
    expect(huge.total).toBe(0);
    expect(huge.rows).toEqual([]);

    const summary = await countTickets(
      claimsFor(ids.ownerE),
      ids.orgE,
      filters({ q: "2147483648" }),
    );
    expect(summary).toEqual({ total: 1, page: 1, pageCount: 1 });
  });

  it("reuses a known summary for a search filter", async () => {
    const summary = await countTickets(
      claimsFor(ids.ownerE),
      ids.orgE,
      filters({ q: "a_b" }),
    );
    expect(summary).toEqual({ total: 1, page: 1, pageCount: 1 });

    const reused = await listTickets(
      claimsFor(ids.ownerE),
      ids.orgE,
      filters({ q: "a_b" }),
      summary,
    );
    expect(reused.total).toBe(1);
    expect(reused.pageCount).toBe(1);
    expect(reused.rows.map((row) => row.number)).toEqual([3]);

    const supplied = await listTickets(
      claimsFor(ids.ownerE),
      ids.orgE,
      filters({ q: "%" }),
      { total: 7, page: 1, pageCount: 1 },
    );
    expect(supplied.total).toBe(7);
    expect(supplied.rows.map((row) => row.number)).toEqual([1]);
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
