import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.DATABASE_URL;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!databaseUrl || !directDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

// Deterministic fixtures seeded directly by the migration role. The second
// organisation proves cross-tenant invisibility, and the empty organisation
// proves that a deny-all policy cannot pass the empty-list assertion.
const ids = {
  profileOwnerA: "11111111-1111-4111-8111-111111111111",
  profileStaffA: "22222222-2222-4222-8222-222222222222",
  profileCustomerA: "33333333-3333-4333-8333-333333333333",
  profileOwnerB: "44444444-4444-4444-8444-444444444444",
  profileCustomerB: "55555555-5555-4555-8555-555555555555",
  profileOwnerC: "66666666-6666-4666-8666-666666666666",
  profileNonmember: "77777777-7777-4777-8777-777777777777",
  orgA: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  orgB: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  orgC: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  membershipOwnerA: "a0000000-0000-4000-8000-000000000001",
  membershipStaffA: "a0000000-0000-4000-8000-000000000002",
  membershipCustomerA: "a0000000-0000-4000-8000-000000000003",
  membershipOwnerB: "b0000000-0000-4000-8000-000000000001",
  membershipCustomerB: "b0000000-0000-4000-8000-000000000002",
  membershipOwnerC: "c0000000-0000-4000-8000-000000000001",
  invitationA: "a5000000-0000-4000-8000-000000000001",
  invitationB: "b5000000-0000-4000-8000-000000000001",
  ticketA: "a1000000-0000-4000-8000-000000000001",
  ticketB: "b1000000-0000-4000-8000-000000000001",
  messageAPublic: "a2000000-0000-4000-8000-000000000001",
  messageAInternal: "a2000000-0000-4000-8000-000000000002",
  messageBPublic: "b2000000-0000-4000-8000-000000000001",
  attachmentAPending: "a3000000-0000-4000-8000-000000000001",
  attachmentAPublic: "a3000000-0000-4000-8000-000000000002",
  attachmentAInternal: "a3000000-0000-4000-8000-000000000003",
  attachmentB: "b3000000-0000-4000-8000-000000000001",
  auditAOrganization: "a4000000-0000-4000-8000-000000000001",
  auditAStatus: "a4000000-0000-4000-8000-000000000002",
  auditAAssigned: "a4000000-0000-4000-8000-000000000003",
  auditBOrganization: "b4000000-0000-4000-8000-000000000001",
  auditBStatus: "b4000000-0000-4000-8000-000000000002",
  notificationAOwner: "a6000000-0000-4000-8000-000000000001",
  notificationAStaff: "a6000000-0000-4000-8000-000000000002",
  notificationACustomer: "a6000000-0000-4000-8000-000000000003",
  notificationAOrg: "a6000000-0000-4000-8000-000000000004",
  notificationBOwner: "b6000000-0000-4000-8000-000000000001",
} as const;

const tables = [
  { table: "profiles", key: "id" },
  { table: "organizations", key: "id" },
  { table: "organization_slugs", key: "slug" },
  { table: "memberships", key: "id" },
  { table: "invitations", key: "id" },
  { table: "tickets", key: "id" },
  { table: "messages", key: "id" },
  { table: "message_attachments", key: "id" },
  { table: "audit_events", key: "id" },
  { table: "notifications", key: "id" },
] as const;

type TableName = (typeof tables)[number]["table"];

const expectedByRole: Record<
  string,
  { userId: string | null; expected: Record<TableName, string[]> }
> = {
  owner: {
    userId: ids.profileOwnerA,
    expected: {
      profiles: [ids.profileOwnerA, ids.profileStaffA, ids.profileCustomerA],
      organizations: [ids.orgA],
      organization_slugs: ["org-a"],
      memberships: [
        ids.membershipOwnerA,
        ids.membershipStaffA,
        ids.membershipCustomerA,
      ],
      invitations: [ids.invitationA],
      tickets: [ids.ticketA],
      messages: [ids.messageAPublic, ids.messageAInternal],
      message_attachments: [ids.attachmentAPublic, ids.attachmentAInternal],
      audit_events: [
        ids.auditAOrganization,
        ids.auditAStatus,
        ids.auditAAssigned,
      ],
      notifications: [ids.notificationAOwner, ids.notificationAOrg],
    },
  },
  staff: {
    userId: ids.profileStaffA,
    expected: {
      profiles: [ids.profileOwnerA, ids.profileStaffA, ids.profileCustomerA],
      organizations: [ids.orgA],
      organization_slugs: ["org-a"],
      memberships: [
        ids.membershipOwnerA,
        ids.membershipStaffA,
        ids.membershipCustomerA,
      ],
      invitations: [],
      tickets: [ids.ticketA],
      messages: [ids.messageAPublic, ids.messageAInternal],
      message_attachments: [ids.attachmentAPublic, ids.attachmentAInternal],
      audit_events: [ids.auditAStatus, ids.auditAAssigned],
      notifications: [ids.notificationAStaff],
    },
  },
  customer: {
    userId: ids.profileCustomerA,
    expected: {
      profiles: [ids.profileCustomerA, ids.profileStaffA, ids.profileOwnerA],
      organizations: [ids.orgA],
      organization_slugs: ["org-a"],
      memberships: [ids.membershipCustomerA],
      invitations: [],
      tickets: [ids.ticketA],
      messages: [ids.messageAPublic],
      message_attachments: [ids.attachmentAPublic, ids.attachmentAPending],
      audit_events: [ids.auditAStatus],
      notifications: [ids.notificationACustomer],
    },
  },
  "non-member": {
    userId: ids.profileNonmember,
    expected: {
      // A user may always read their own profile (SPEC §8.1); everything
      // tenant-scoped is denied by default.
      profiles: [ids.profileNonmember],
      organizations: [],
      organization_slugs: [],
      memberships: [],
      invitations: [],
      tickets: [],
      messages: [],
      message_attachments: [],
      audit_events: [],
      notifications: [],
    },
  },
  anonymous: {
    // No verified subject at all: every table, including profiles, is empty.
    userId: null,
    expected: {
      profiles: [],
      organizations: [],
      organization_slugs: [],
      memberships: [],
      invitations: [],
      tickets: [],
      messages: [],
      message_attachments: [],
      audit_events: [],
      notifications: [],
    },
  },
};

const ownerBKeys: Record<TableName, string[]> = {
  profiles: [ids.profileOwnerB, ids.profileCustomerB],
  organizations: [ids.orgB],
  organization_slugs: ["org-b"],
  memberships: [ids.membershipOwnerB, ids.membershipCustomerB],
  invitations: [ids.invitationB],
  tickets: [ids.ticketB],
  messages: [ids.messageBPublic],
  message_attachments: [ids.attachmentB],
  audit_events: [ids.auditBOrganization, ids.auditBStatus],
  notifications: [ids.notificationBOwner],
};

let postgres: pg.Client;

const fixtureOrganizationIds = [ids.orgA, ids.orgB, ids.orgC];
const fixtureProfileIds = [
  ids.profileOwnerA,
  ids.profileStaffA,
  ids.profileCustomerA,
  ids.profileOwnerB,
  ids.profileCustomerB,
  ids.profileOwnerC,
  ids.profileNonmember,
];

// This file owns only its fixture rows. Every assertion is scoped to them, so
// a parallel run or a developer's unrelated data cannot change the result,
// and nothing outside these ids is ever deleted.
function scopeFor(table: TableName): { where: string; values: unknown[] } {
  if (table === "profiles") {
    return { where: "id = any($1::uuid[])", values: [fixtureProfileIds] };
  }
  if (table === "organizations") {
    return { where: "id = any($1::uuid[])", values: [fixtureOrganizationIds] };
  }
  return {
    where: "organization_id = any($1::uuid[])",
    values: [fixtureOrganizationIds],
  };
}

// Audit rows are append-only and the trigger fires for the migration role too.
async function cleanFixtures() {
  await postgres.query(
    "alter table public.audit_events disable trigger audit_events_append_only",
  );
  try {
    await postgres.query(
      "delete from public.audit_events where organization_id = any($1::uuid[])",
      [fixtureOrganizationIds],
    );
  } finally {
    await postgres.query(
      "alter table public.audit_events enable trigger audit_events_append_only",
    );
  }

  await postgres.query(
    `delete from public.notifications
      where organization_id = any($1::uuid[]) or recipient_user_id = any($2::uuid[])`,
    [fixtureOrganizationIds, fixtureProfileIds],
  );
  await postgres.query(
    `delete from public.message_attachments
      where organization_id = any($1::uuid[]) or uploaded_by = any($2::uuid[])`,
    [fixtureOrganizationIds, fixtureProfileIds],
  );
  await postgres.query(
    "delete from public.messages where organization_id = any($1::uuid[])",
    [fixtureOrganizationIds],
  );
  await postgres.query(
    `delete from public.tickets
      where organization_id = any($1::uuid[]) or customer_user_id = any($2::uuid[])`,
    [fixtureOrganizationIds, fixtureProfileIds],
  );
  await postgres.query(
    "delete from public.invitations where organization_id = any($1::uuid[])",
    [fixtureOrganizationIds],
  );
  await postgres.query(
    `delete from public.memberships
      where organization_id = any($1::uuid[]) or user_id = any($2::uuid[])`,
    [fixtureOrganizationIds, fixtureProfileIds],
  );
  await postgres.query(
    "delete from public.organization_slugs where organization_id = any($1::uuid[])",
    [fixtureOrganizationIds],
  );
  await postgres.query(
    "delete from public.organizations where id = any($1::uuid[])",
    [fixtureOrganizationIds],
  );
  await postgres.query(
    "delete from public.profiles where id = any($1::uuid[])",
    [fixtureProfileIds],
  );
}

async function queryAs(
  userId: string | null,
  text: string,
  values: unknown[] = [],
) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("begin");
    await client.query("set local role tcktr_app");
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [
      userId ?? "",
    ]);
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(userId === null ? {} : { sub: userId }),
    ]);
    const result = await client.query(text, values);
    await client.query("commit");
    return result.rows;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

async function keysAs(userId: string | null, table: TableName, key: string) {
  const scope = scopeFor(table);
  const rows = await queryAs(
    userId,
    `select ${key}::text as key from public.${table} where ${scope.where} order by 1`,
    scope.values,
  );
  return rows.map((row) => row.key as string);
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  await cleanFixtures();

  await postgres.query(`
    insert into public.profiles (id, display_name) values
      ('${ids.profileOwnerA}', 'Owner A'),
      ('${ids.profileStaffA}', 'Staff A'),
      ('${ids.profileCustomerA}', 'Customer A'),
      ('${ids.profileOwnerB}', 'Owner B'),
      ('${ids.profileCustomerB}', 'Customer B'),
      ('${ids.profileOwnerC}', 'Owner C'),
      ('${ids.profileNonmember}', 'Nonmember');

    insert into public.organizations (id, name, slug) values
      ('${ids.orgA}', 'Organisation A', 'org-a'),
      ('${ids.orgB}', 'Organisation B', 'org-b'),
      ('${ids.orgC}', 'Empty Organisation', 'org-c');

    insert into public.organization_slugs (slug, organization_id) values
      ('org-a', '${ids.orgA}'),
      ('org-b', '${ids.orgB}'),
      ('org-c', '${ids.orgC}');

    insert into public.memberships (id, organization_id, user_id, role, status) values
      ('${ids.membershipOwnerA}', '${ids.orgA}', '${ids.profileOwnerA}', 'owner', 'active'),
      ('${ids.membershipStaffA}', '${ids.orgA}', '${ids.profileStaffA}', 'agent', 'active'),
      ('${ids.membershipCustomerA}', '${ids.orgA}', '${ids.profileCustomerA}', 'customer', 'active'),
      ('${ids.membershipOwnerB}', '${ids.orgB}', '${ids.profileOwnerB}', 'owner', 'active'),
      ('${ids.membershipCustomerB}', '${ids.orgB}', '${ids.profileCustomerB}', 'customer', 'active'),
      ('${ids.membershipOwnerC}', '${ids.orgC}', '${ids.profileOwnerC}', 'owner', 'active');

    insert into public.invitations (id, organization_id, email, role, token_hash, invited_by) values
      ('${ids.invitationA}', '${ids.orgA}', 'invited-a@example.test', 'agent', 'token-hash-a', '${ids.profileOwnerA}'),
      ('${ids.invitationB}', '${ids.orgB}', 'invited-b@example.test', 'agent', 'token-hash-b', '${ids.profileOwnerB}');

    insert into public.tickets (
      id, organization_id, number, customer_user_id, assignee_user_id, subject, status
    ) values
      ('${ids.ticketA}', '${ids.orgA}', 1, '${ids.profileCustomerA}', '${ids.profileStaffA}', 'Ticket A', 'open'),
      ('${ids.ticketB}', '${ids.orgB}', 1, '${ids.profileCustomerB}', null, 'Ticket B', 'open');

    insert into public.messages (
      id, organization_id, ticket_id, author_user_id, visibility, body
    ) values
      ('${ids.messageAPublic}', '${ids.orgA}', '${ids.ticketA}', '${ids.profileStaffA}', 'public', 'Public reply'),
      ('${ids.messageAInternal}', '${ids.orgA}', '${ids.ticketA}', '${ids.profileStaffA}', 'internal', 'Internal note'),
      ('${ids.messageBPublic}', '${ids.orgB}', '${ids.ticketB}', '${ids.profileCustomerB}', 'public', 'Ticket B body');

    insert into public.message_attachments (
      id, organization_id, uploaded_by, storage_path, original_filename,
      content_type, size_bytes, status
    ) values
      ('${ids.attachmentAPending}', '${ids.orgA}', '${ids.profileCustomerA}', '${ids.attachmentAPending}', 'pending.txt', 'text/plain', 10, 'pending'),
      ('${ids.attachmentAPublic}', '${ids.orgA}', '${ids.profileStaffA}', '${ids.attachmentAPublic}', 'public.txt', 'text/plain', 20, 'pending'),
      ('${ids.attachmentAInternal}', '${ids.orgA}', '${ids.profileStaffA}', '${ids.attachmentAInternal}', 'internal.txt', 'text/plain', 30, 'pending'),
      ('${ids.attachmentB}', '${ids.orgB}', '${ids.profileCustomerB}', '${ids.attachmentB}', 'b.txt', 'text/plain', 40, 'pending');

    update public.message_attachments
       set verified_at = now()
     where id in ('${ids.attachmentAPublic}', '${ids.attachmentAInternal}', '${ids.attachmentB}');

    update public.message_attachments
       set status = 'available', message_id = '${ids.messageAPublic}'
     where id = '${ids.attachmentAPublic}';
    update public.message_attachments
       set status = 'available', message_id = '${ids.messageAInternal}'
     where id = '${ids.attachmentAInternal}';
    update public.message_attachments
       set status = 'available', message_id = '${ids.messageBPublic}'
     where id = '${ids.attachmentB}';

    insert into public.audit_events (
      id, organization_id, ticket_id, actor_user_id, actor_type, entity_type, entity_id,
      event_type, payload
    ) values
      ('${ids.auditAOrganization}', '${ids.orgA}', null, '${ids.profileOwnerA}', 'user', 'membership', '${ids.membershipOwnerA}', 'membership.created', '{}'::jsonb),
      ('${ids.auditAStatus}', '${ids.orgA}', '${ids.ticketA}', '${ids.profileOwnerA}', 'user', 'ticket', '${ids.ticketA}', 'ticket.status_changed', '{"from_status":"open","to_status":"in_progress"}'::jsonb),
      ('${ids.auditAAssigned}', '${ids.orgA}', '${ids.ticketA}', '${ids.profileOwnerA}', 'user', 'ticket', '${ids.ticketA}', 'ticket.assigned', '{}'::jsonb),
      ('${ids.auditBOrganization}', '${ids.orgB}', null, '${ids.profileOwnerB}', 'user', 'membership', '${ids.membershipOwnerB}', 'membership.created', '{}'::jsonb),
      ('${ids.auditBStatus}', '${ids.orgB}', '${ids.ticketB}', '${ids.profileOwnerB}', 'user', 'ticket', '${ids.ticketB}', 'ticket.status_changed', '{}'::jsonb);

    insert into public.notifications (
      id, recipient_user_id, organization_id, ticket_id, type, payload
    ) values
      ('${ids.notificationAOwner}', '${ids.profileOwnerA}', '${ids.orgA}', '${ids.ticketA}', 'ticket.created', '{}'::jsonb),
      ('${ids.notificationAStaff}', '${ids.profileStaffA}', '${ids.orgA}', '${ids.ticketA}', 'ticket.assigned', '{}'::jsonb),
      ('${ids.notificationACustomer}', '${ids.profileCustomerA}', '${ids.orgA}', '${ids.ticketA}', 'ticket.created', '{}'::jsonb),
      ('${ids.notificationAOrg}', '${ids.profileOwnerA}', '${ids.orgA}', null, 'membership.created', '{}'::jsonb),
      ('${ids.notificationBOwner}', '${ids.profileOwnerB}', '${ids.orgB}', '${ids.ticketB}', 'ticket.created', '{}'::jsonb);
  `);
});

afterAll(async () => {
  if (postgres) {
    await cleanFixtures();
  }
  await postgres?.end();
});

describe("RLS policy", () => {
  it.each(Object.entries(expectedByRole))(
    "%s sees exactly the rows its role and tenant allow",
    async (_name, { userId, expected }) => {
      for (const { table, key } of tables) {
        const actual = await keysAs(userId, table, key);
        expect(actual, `${table} rows`).toEqual([...expected[table]].sort());
      }
    },
  );

  it("owner A's ticket claim sees only organisation A and not the seeded second organisation", async () => {
    const visible = await keysAs(ids.profileOwnerA, "tickets", "id");
    expect(visible).toEqual([ids.ticketA]);
    expect(visible).not.toContain(ids.ticketB);
  });

  it("an empty organisation returns zero ticket rows", async () => {
    expect(await keysAs(ids.profileOwnerC, "tickets", "id")).toEqual([]);
    expect(await keysAs(ids.profileOwnerC, "messages", "id")).toEqual([]);
  });

  it("every organisation B row is invisible to owner A", async () => {
    for (const { table, key } of tables) {
      const visible = await keysAs(ids.profileOwnerA, table, key);
      for (const hidden of ownerBKeys[table]) {
        expect(
          visible,
          `${table} must not expose organisation B`,
        ).not.toContain(hidden);
      }
    }
  });

  it("current_user_id resolves the injected claim under tcktr_app", async () => {
    const rows = await queryAs(
      ids.profileOwnerA,
      "select private.current_user_id()::text as id",
    );
    expect(rows[0]?.id).toBe(ids.profileOwnerA);
  });

  it("an unwrapped query as tcktr_login fails closed with 42501", async () => {
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      await expect(
        client.query("select count(*) from public.tickets"),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await client.end();
    }
  });

  it("tcktr_login holds no direct SELECT privilege on tickets", async () => {
    const result = await postgres.query(
      "select has_table_privilege('tcktr_login', 'public.tickets', 'select') as allowed",
    );
    expect(result.rows[0]?.allowed).toBe(false);
  });
});
