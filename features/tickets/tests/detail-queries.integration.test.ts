import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import { deleteRunOwnedRows } from "../../../tests/support/cleanup";
import { listPublicMessages } from "../../conversations/queries";
import { getStaffTicketDetail, getTicketDetail } from "../queries";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const RUN_ID = randomUUID().replace(/-/g, "").slice(0, 10);

let postgres: pg.Client;

const ids = {
  customerA: "d1000000-0000-4000-8000-000000000001",
  otherCustomerA: "d1000000-0000-4000-8000-000000000002",
  staffA: "d1000000-0000-4000-8000-000000000003",
  customerB: "d1000000-0000-4000-8000-000000000004",
  deletedAuthor: "d1000000-0000-4000-8000-000000000005",
  orgA: "d1100000-0000-4000-8000-000000000001",
  orgB: "d1100000-0000-4000-8000-000000000002",
  ticketOwn: "d1200000-0000-4000-8000-000000000001",
  ticketOtherCustomer: "d1200000-0000-4000-8000-000000000002",
  ticketOtherOrganization: "d1200000-0000-4000-8000-000000000003",
  messagePublic: "d1300000-0000-4000-8000-000000000001",
  messageInternal: "d1300000-0000-4000-8000-000000000002",
  messageDeletedAuthor: "d1300000-0000-4000-8000-000000000003",
  messageOtherOrganization: "d1300000-0000-4000-8000-000000000004",
} as const;

const profileIds = [
  ids.customerA,
  ids.otherCustomerA,
  ids.staffA,
  ids.customerB,
  ids.deletedAuthor,
];
const organizationIds = [ids.orgA, ids.orgB];

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

async function cleanFixtures() {
  await deleteRunOwnedRows(postgres, { organizationIds, userIds: profileIds });
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  await cleanFixtures();

  await postgres.query(
    `insert into public.profiles (id, display_name, is_deleted) values
       ($1, 'Customer A', false),
       ($2, 'Other Customer A', true),
       ($3, 'Staff A', false),
       ($4, 'Customer B', false),
       ($5, 'Gone Author', true)`,
    profileIds,
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Detail A', $3),
       ($2, 'Detail B', $4)`,
    [ids.orgA, ids.orgB, `s3-detail-${RUN_ID}-a`, `s3-detail-${RUN_ID}-b`],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3),
       ($2, $4)`,
    [`s3-detail-${RUN_ID}-a`, `s3-detail-${RUN_ID}-b`, ids.orgA, ids.orgB],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $3, 'customer', 'active'),
       ($1, $4, 'customer', 'active'),
       ($1, $5, 'owner', 'active'),
       ($2, $6, 'customer', 'active')`,
    [
      ids.orgA,
      ids.orgB,
      ids.customerA,
      ids.otherCustomerA,
      ids.staffA,
      ids.customerB,
    ],
  );
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, subject, status, priority,
        assignee_user_id, created_at, updated_at)
     values
       ($1, $4, 1, $6, 'My request', 'open', 'high', $9,
        '2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z'),
       ($2, $4, 2, $7, 'Other customer request', 'open', 'normal', null,
        '2026-12-02T10:00:00Z', '2026-12-02T11:00:00Z'),
       ($3, $5, 1, $8, 'Other organisation request', 'open', 'normal', null,
        '2026-12-03T10:00:00Z', '2026-12-03T11:00:00Z')`,
    [
      ids.ticketOwn,
      ids.ticketOtherCustomer,
      ids.ticketOtherOrganization,
      ids.orgA,
      ids.orgB,
      ids.customerA,
      ids.otherCustomerA,
      ids.customerB,
      ids.staffA,
    ],
  );
  await postgres.query(
    `insert into public.messages
       (id, organization_id, ticket_id, author_user_id, visibility, body, created_at)
     values
       ($1, $5, $6, $9, 'public', 'Initial public body', '2026-12-01T10:00:05Z'),
       ($2, $5, $6, $10, 'internal', 'Internal note', '2026-12-01T10:00:06Z'),
       ($3, $5, $6, $11, 'public', 'Deleted author body', '2026-12-01T10:00:07Z'),
       ($4, $7, $8, $12, 'public', 'Other tenant body', '2026-12-01T10:00:08Z')`,
    [
      ids.messagePublic,
      ids.messageInternal,
      ids.messageDeletedAuthor,
      ids.messageOtherOrganization,
      ids.orgA,
      ids.ticketOwn,
      ids.orgB,
      ids.ticketOtherOrganization,
      ids.customerA,
      ids.staffA,
      ids.deletedAuthor,
      ids.customerB,
    ],
  );
});

afterAll(async () => {
  await cleanFixtures();
  await postgres?.end();
  await getPool().end();
});

describe("getTicketDetail", () => {
  it("returns the customer's own ticket with its timestamps", async () => {
    const detail = await getTicketDetail(claimsFor(ids.customerA), ids.orgA, 1);

    expect(detail).toEqual({
      id: ids.ticketOwn,
      number: 1,
      subject: "My request",
      status: "open",
      version: 1,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T11:00:00.000Z",
    });
  });

  it("returns null for another customer's ticket and another organisation's ticket", async () => {
    expect(
      await getTicketDetail(claimsFor(ids.customerA), ids.orgA, 2),
    ).toBeNull();
    expect(
      await getTicketDetail(claimsFor(ids.customerA), ids.orgB, 1),
    ).toBeNull();
  });

  it("returns null for an unknown number and without a session", async () => {
    expect(
      await getTicketDetail(claimsFor(ids.customerA), ids.orgA, 999),
    ).toBeNull();
    expect(await getTicketDetail(null, ids.orgA, 1)).toBeNull();
  });

  it("returns only public messages, in order, with a deleted author mapped", async () => {
    const messages = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketOwn,
    );

    expect(messages).toEqual([
      {
        id: ids.messagePublic,
        body: "Initial public body",
        createdAt: "2026-12-01T10:00:05.000Z",
        author: { displayName: "Customer A", isDeleted: false },
        attachments: [],
      },
      {
        id: ids.messageDeletedAuthor,
        body: "Deleted author body",
        createdAt: "2026-12-01T10:00:07.000Z",
        author: { displayName: "Deleted User", isDeleted: true },
        attachments: [],
      },
    ]);
    expect(messages.map((message) => message.body)).not.toContain(
      "Internal note",
    );
  });

  it("returns no messages for another customer's ticket, another organisation or without a session", async () => {
    expect(
      await listPublicMessages(
        claimsFor(ids.customerA),
        ids.orgA,
        ids.ticketOtherCustomer,
      ),
    ).toEqual([]);
    expect(
      await listPublicMessages(
        claimsFor(ids.customerA),
        ids.orgA,
        ids.ticketOtherOrganization,
      ),
    ).toEqual([]);
    expect(await listPublicMessages(null, ids.orgA, ids.ticketOwn)).toEqual([]);
  });
});

describe("getStaffTicketDetail", () => {
  it("returns the requester, assignee, priority, status and timestamps to staff", async () => {
    const detail = await getStaffTicketDetail(
      claimsFor(ids.staffA),
      ids.orgA,
      1,
    );

    expect(detail).toEqual({
      id: ids.ticketOwn,
      number: 1,
      subject: "My request",
      status: "open",
      priority: "high",
      version: 1,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T11:00:00.000Z",
      requester: { displayName: "Customer A", isDeleted: false },
      assignee: { userId: ids.staffA, displayName: "Staff A" },
    });
  });

  it("maps a deleted requester and returns a null assignee when unassigned", async () => {
    const detail = await getStaffTicketDetail(
      claimsFor(ids.staffA),
      ids.orgA,
      2,
    );

    expect(detail).toMatchObject({
      requester: { displayName: "Deleted User", isDeleted: true },
      assignee: null,
    });
  });

  it("returns null for a customer, another organisation, an unknown number and no session", async () => {
    expect(
      await getStaffTicketDetail(claimsFor(ids.customerA), ids.orgA, 1),
    ).toBeNull();
    expect(
      await getStaffTicketDetail(claimsFor(ids.staffA), ids.orgB, 1),
    ).toBeNull();
    expect(
      await getStaffTicketDetail(claimsFor(ids.staffA), ids.orgA, 999),
    ).toBeNull();
    expect(await getStaffTicketDetail(null, ids.orgA, 1)).toBeNull();
  });
});
