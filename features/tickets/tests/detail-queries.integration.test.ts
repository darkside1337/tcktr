import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import { listPublicMessages } from "../../conversations/queries";
import { getStaffTicketDetail, getTicketDetail } from "../queries";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("detail");

let postgres: pg.Client;

const ids = {
  customerA: run.uuid(),
  otherCustomerA: run.uuid(),
  staffA: run.uuid(),
  customerB: run.uuid(),
  deletedAuthor: run.uuid(),
  orgA: run.uuid(),
  orgB: run.uuid(),
  ticketOwn: run.uuid(),
  ticketOtherCustomer: run.uuid(),
  ticketOtherOrganization: run.uuid(),
  messagePublic: run.uuid(),
  messageInternal: run.uuid(),
  messageDeletedAuthor: run.uuid(),
  messageOtherOrganization: run.uuid(),
} as const;

const slugA = run.slug("a");
const slugB = run.slug("b");

const profileIds = [
  ids.customerA,
  ids.otherCustomerA,
  ids.staffA,
  ids.customerB,
  ids.deletedAuthor,
];
const organizationIds = [ids.orgA, ids.orgB];

for (const profileId of profileIds) {
  run.trackProfile(profileId);
}
for (const organizationId of organizationIds) {
  run.trackOrganization(organizationId);
}
run.track("organization_slugs", slugA);
run.track("organization_slugs", slugB);
run.track("tickets", ids.ticketOwn);
run.track("tickets", ids.ticketOtherCustomer);
run.track("tickets", ids.ticketOtherOrganization);
run.track("messages", ids.messagePublic);
run.track("messages", ids.messageInternal);
run.track("messages", ids.messageDeletedAuthor);
run.track("messages", ids.messageOtherOrganization);

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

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
    [ids.orgA, ids.orgB, slugA, slugB],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3),
       ($2, $4)`,
    [slugA, slugB, ids.orgA, ids.orgB],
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
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
    await getPool().end();
  }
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
    const page = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketOwn,
    );
    const messages = page.messages;

    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBeNull();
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
    const empty = { messages: [], hasMore: false, nextCursor: null };
    expect(
      await listPublicMessages(
        claimsFor(ids.customerA),
        ids.orgA,
        ids.ticketOtherCustomer,
      ),
    ).toEqual(empty);
    expect(
      await listPublicMessages(
        claimsFor(ids.customerA),
        ids.orgA,
        ids.ticketOtherOrganization,
      ),
    ).toEqual(empty);
    expect(await listPublicMessages(null, ids.orgA, ids.ticketOwn)).toEqual(
      empty,
    );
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
      requester: {
        displayName: "Customer A",
        isDeleted: false,
        requestCount: 1,
      },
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
      requester: {
        displayName: "Deleted User",
        isDeleted: true,
        requestCount: 1,
      },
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
