import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import { deleteRunOwnedRows } from "../../../tests/support/cleanup";
import { listPublicMessages } from "../queries";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const RUN_ID = randomUUID().replace(/-/g, "").slice(0, 10);

let postgres: pg.Client;

const ids = {
  customerA: "e1000000-0000-4000-8000-000000000001",
  staffA: "e1000000-0000-4000-8000-000000000002",
  customerB: "e1000000-0000-4000-8000-000000000003",
  orgA: "e1100000-0000-4000-8000-000000000001",
  orgB: "e1100000-0000-4000-8000-000000000002",
  ticketA: "e1200000-0000-4000-8000-000000000001",
  ticketB: "e1200000-0000-4000-8000-000000000002",
  messageEarly: "e1300000-0000-4000-8000-000000000001",
  messageTieA: "e1300000-0000-4000-8000-000000000002",
  messageTieB: "e1300000-0000-4000-8000-000000000008",
  messageLate: "e1300000-0000-4000-8000-000000000009",
  messageInternal: "e1300000-0000-4000-8000-000000000010",
  messageOtherTenant: "e1300000-0000-4000-8000-000000000011",
} as const;

const profileIds = [ids.customerA, ids.staffA, ids.customerB];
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
    `insert into public.profiles (id, display_name) values
       ($1, 'Conversation Customer A'),
       ($2, 'Conversation Staff A'),
       ($3, 'Conversation Customer B')`,
    profileIds,
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Conversation A', $3),
       ($2, 'Conversation B', $4)`,
    [
      ids.orgA,
      ids.orgB,
      `s3-conversation-${RUN_ID}-a`,
      `s3-conversation-${RUN_ID}-b`,
    ],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3),
       ($2, $4)`,
    [
      `s3-conversation-${RUN_ID}-a`,
      `s3-conversation-${RUN_ID}-b`,
      ids.orgA,
      ids.orgB,
    ],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $3, 'customer', 'active'),
       ($1, $4, 'owner', 'active'),
       ($2, $5, 'customer', 'active')`,
    [ids.orgA, ids.orgB, ids.customerA, ids.staffA, ids.customerB],
  );
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, subject, status)
     values
       ($1, $3, 1, $5, 'Conversation ticket A', 'open'),
       ($2, $4, 1, $6, 'Conversation ticket B', 'open')`,
    [
      ids.ticketA,
      ids.ticketB,
      ids.orgA,
      ids.orgB,
      ids.customerA,
      ids.customerB,
    ],
  );
  // Inserted out of order to prove the query orders, not the insertion.
  await postgres.query(
    `insert into public.messages
       (id, organization_id, ticket_id, author_user_id, visibility, body, created_at)
     values
       ($1, $6, $8, $10, 'public', 'Third', '2026-12-05T10:00:03Z'),
       ($2, $6, $8, $10, 'public', 'First', '2026-12-05T10:00:01Z'),
       ($3, $6, $8, $10, 'public', 'Second B', '2026-12-05T10:00:02Z'),
       ($4, $6, $8, $10, 'public', 'Second A', '2026-12-05T10:00:02Z'),
       ($5, $6, $8, $11, 'internal', 'Internal note', '2026-12-05T10:00:04Z'),
       ($7, $9, $12, $13, 'public', 'Other tenant', '2026-12-05T10:00:01Z')`,
    [
      ids.messageLate,
      ids.messageEarly,
      ids.messageTieB,
      ids.messageTieA,
      ids.messageInternal,
      ids.orgA,
      ids.messageOtherTenant,
      ids.ticketA,
      ids.orgB,
      ids.customerA,
      ids.staffA,
      ids.ticketB,
      ids.customerB,
    ],
  );
});

afterAll(async () => {
  await cleanFixtures();
  await postgres?.end();
  await getPool().end();
});

describe("listPublicMessages", () => {
  it("returns only public messages in created_at, id order", async () => {
    const messages = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketA,
    );

    expect(messages.map((message) => message.body)).toEqual([
      "First",
      "Second A",
      "Second B",
      "Third",
    ]);
    expect(messages.map((message) => message.id)).toEqual([
      ids.messageEarly,
      ids.messageTieA,
      ids.messageTieB,
      ids.messageLate,
    ]);
    expect(
      messages.every((message) => message.author.isDeleted === false),
    ).toBe(true);
  });

  it("never returns an internal note", async () => {
    const messages = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketA,
    );

    expect(messages.map((message) => message.body)).not.toContain(
      "Internal note",
    );
  });

  it("keeps another organisation's thread invisible", async () => {
    expect(
      await listPublicMessages(claimsFor(ids.customerA), ids.orgA, ids.ticketB),
    ).toEqual([]);
    expect(
      await listPublicMessages(claimsFor(ids.customerB), ids.orgB, ids.ticketA),
    ).toEqual([]);
  });

  it("returns nothing without a session", async () => {
    expect(await listPublicMessages(null, ids.orgA, ids.ticketA)).toEqual([]);
  });
});
