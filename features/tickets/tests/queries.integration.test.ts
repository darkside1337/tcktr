import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIntegrationRun } from "../../../tests/support/integration-run";

const databaseUrl = process.env.DATABASE_URL;
const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!databaseUrl || !directDatabaseUrl) {
  throw new Error(
    "integration tests need DATABASE_URL and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

// Run-scoped fixtures seeded directly by the migration role. The second
// organisation proves cross-tenant invisibility, and the empty organisation
// proves that a deny-all policy cannot pass the empty-list assertion.
const run = createIntegrationRun("queries");

const ids = {
  profileOwnerA: run.uuid(),
  profileStaffA: run.uuid(),
  profileCustomerA: run.uuid(),
  profileOwnerB: run.uuid(),
  profileCustomerB: run.uuid(),
  profileOwnerC: run.uuid(),
  profileNonmember: run.uuid(),
  orgA: run.uuid(),
  orgB: run.uuid(),
  orgC: run.uuid(),
  membershipOwnerA: run.uuid(),
  membershipStaffA: run.uuid(),
  membershipCustomerA: run.uuid(),
  membershipOwnerB: run.uuid(),
  membershipCustomerB: run.uuid(),
  membershipOwnerC: run.uuid(),
  invitationA: run.uuid(),
  invitationB: run.uuid(),
  ticketA: run.uuid(),
  ticketB: run.uuid(),
  messageAPublic: run.uuid(),
  messageAInternal: run.uuid(),
  messageBPublic: run.uuid(),
  attachmentAPending: run.uuid(),
  attachmentAPublic: run.uuid(),
  attachmentAInternal: run.uuid(),
  attachmentB: run.uuid(),
  auditAOrganization: run.uuid(),
  auditAStatus: run.uuid(),
  auditAAssigned: run.uuid(),
  auditBOrganization: run.uuid(),
  auditBStatus: run.uuid(),
  notificationAOwner: run.uuid(),
  notificationAStaff: run.uuid(),
  notificationACustomer: run.uuid(),
  notificationAOrg: run.uuid(),
  notificationBOwner: run.uuid(),
} as const;

const slugA = run.slug("org-a");
const slugB = run.slug("org-b");
const slugC = run.slug("org-c");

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
      organization_slugs: [slugA],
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
      organization_slugs: [slugA],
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
      organization_slugs: [slugA],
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
  organization_slugs: [slugB],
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

for (const profileId of fixtureProfileIds) {
  run.trackProfile(profileId);
}
for (const organizationId of fixtureOrganizationIds) {
  run.trackOrganization(organizationId);
}
for (const slug of [slugA, slugB, slugC]) {
  run.track("organization_slugs", slug);
}
for (const membershipId of [
  ids.membershipOwnerA,
  ids.membershipStaffA,
  ids.membershipCustomerA,
  ids.membershipOwnerB,
  ids.membershipCustomerB,
  ids.membershipOwnerC,
]) {
  run.track("memberships", membershipId);
}
for (const invitationId of [ids.invitationA, ids.invitationB]) {
  run.track("invitations", invitationId);
}
for (const ticketId of [ids.ticketA, ids.ticketB]) {
  run.track("tickets", ticketId);
}
for (const messageId of [
  ids.messageAPublic,
  ids.messageAInternal,
  ids.messageBPublic,
]) {
  run.track("messages", messageId);
}
for (const attachmentId of [
  ids.attachmentAPending,
  ids.attachmentAPublic,
  ids.attachmentAInternal,
  ids.attachmentB,
]) {
  run.track("message_attachments", attachmentId);
  // Seeded storage_path equals the attachment id.
  run.trackAttachmentPath(attachmentId);
}
for (const auditId of [
  ids.auditAOrganization,
  ids.auditAStatus,
  ids.auditAAssigned,
  ids.auditBOrganization,
  ids.auditBStatus,
]) {
  run.track("audit_events", auditId);
}
for (const notificationId of [
  ids.notificationAOwner,
  ids.notificationAStaff,
  ids.notificationACustomer,
  ids.notificationAOrg,
  ids.notificationBOwner,
]) {
  run.track("notifications", notificationId);
}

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
      ('${ids.orgA}', 'Organisation A', '${slugA}'),
      ('${ids.orgB}', 'Organisation B', '${slugB}'),
      ('${ids.orgC}', 'Empty Organisation', '${slugC}');

    insert into public.organization_slugs (slug, organization_id) values
      ('${slugA}', '${ids.orgA}'),
      ('${slugB}', '${ids.orgB}'),
      ('${slugC}', '${ids.orgC}');

    insert into public.memberships (id, organization_id, user_id, role, status) values
      ('${ids.membershipOwnerA}', '${ids.orgA}', '${ids.profileOwnerA}', 'owner', 'active'),
      ('${ids.membershipStaffA}', '${ids.orgA}', '${ids.profileStaffA}', 'agent', 'active'),
      ('${ids.membershipCustomerA}', '${ids.orgA}', '${ids.profileCustomerA}', 'customer', 'active'),
      ('${ids.membershipOwnerB}', '${ids.orgB}', '${ids.profileOwnerB}', 'owner', 'active'),
      ('${ids.membershipCustomerB}', '${ids.orgB}', '${ids.profileCustomerB}', 'customer', 'active'),
      ('${ids.membershipOwnerC}', '${ids.orgC}', '${ids.profileOwnerC}', 'owner', 'active');

    insert into public.invitations (id, organization_id, email, role, token_hash, invited_by) values
      ('${ids.invitationA}', '${ids.orgA}', '${run.id}-invited-a@example.test', 'agent', '${run.id}-token-hash-a', '${ids.profileOwnerA}'),
      ('${ids.invitationB}', '${ids.orgB}', '${run.id}-invited-b@example.test', 'agent', '${run.id}-token-hash-b', '${ids.profileOwnerB}');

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
    try {
      await run.cleanup({ db: postgres });
    } finally {
      await postgres.end();
    }
  }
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
