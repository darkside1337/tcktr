import { sql, type SQL } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  failureOf,
  claimsFor,
  insertPendingAttachment,
  PNG_BYTES,
  setClaims,
  sqlState,
} from "../../../tests/support/attachments";
import {
  createIntegrationAdminClient,
  createIntegrationRun,
} from "../../../tests/support/integration-run";
import { getPool } from "../client";
import {
  type DbTransaction,
  withUserTransaction,
} from "../with-user-transaction";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("policy-helper-rewrite");

const ids = {
  orgA: run.uuid(),
  orgB: run.uuid(),
  staffA: run.uuid(),
  adminA: run.uuid(),
  agentA: run.uuid(),
  staffB: run.uuid(),
  customerA: run.uuid(),
  customerA2: run.uuid(),
  customerB: run.uuid(),
  suspendedA: run.uuid(),
  removedA: run.uuid(),
  toggleA: run.uuid(),
  reinstatedA: run.uuid(),
  dual: run.uuid(),
  membershipStaffA: run.uuid(),
  membershipAdminA: run.uuid(),
  membershipAgentA: run.uuid(),
  membershipStaffB: run.uuid(),
  membershipCustomerA: run.uuid(),
  membershipCustomerA2: run.uuid(),
  membershipCustomerB: run.uuid(),
  membershipSuspendedA: run.uuid(),
  membershipRemovedA: run.uuid(),
  membershipToggleA: run.uuid(),
  membershipReinstatedA: run.uuid(),
  membershipDualA: run.uuid(),
  membershipDualB: run.uuid(),
  ticketA1: run.uuid(),
  ticketA2: run.uuid(),
  ticketASusp: run.uuid(),
  ticketARem: run.uuid(),
  ticketAToggle: run.uuid(),
  ticketAChanged: run.uuid(),
  ticketAReinst: run.uuid(),
  ticketB1: run.uuid(),
  ticketB2: run.uuid(),
  msgA1Public: run.uuid(),
  msgA1Internal: run.uuid(),
  msgA2Public: run.uuid(),
  msgASuspPublic: run.uuid(),
  msgARemPublic: run.uuid(),
  msgATogglePublic: run.uuid(),
  msgB1Public: run.uuid(),
  msgB1Internal: run.uuid(),
  msgB2Public: run.uuid(),
  attachmentA1Public: run.uuid(),
  attachmentA1Internal: run.uuid(),
  attachmentA2Public: run.uuid(),
  attachmentAPending: run.uuid(),
  attachmentB1Public: run.uuid(),
  attachmentB1Internal: run.uuid(),
  attachmentB2Public: run.uuid(),
  attachmentBPending: run.uuid(),
  auditA1Created: run.uuid(),
  auditA1Status: run.uuid(),
  auditA1Assigned: run.uuid(),
  auditAOrg: run.uuid(),
  auditB1Created: run.uuid(),
  invitationA: run.uuid(),
  invitationB: run.uuid(),
  notifA1Customer: run.uuid(),
  notifA2Customer: run.uuid(),
  notifA1Agent: run.uuid(),
  notifANullAgent: run.uuid(),
  notifA1Owner: run.uuid(),
  notifAAdmin: run.uuid(),
  notifAReinst: run.uuid(),
  notifASuspended: run.uuid(),
  notifARemoved: run.uuid(),
  notifACrossCustomer: run.uuid(),
  notifA1Dual: run.uuid(),
  notifB1Customer: run.uuid(),
  notifB1Dual: run.uuid(),
  notifB2Dual: run.uuid(),
} as const;

const profileIds = [
  ids.staffA,
  ids.adminA,
  ids.agentA,
  ids.staffB,
  ids.customerA,
  ids.customerA2,
  ids.customerB,
  ids.suspendedA,
  ids.removedA,
  ids.toggleA,
  ids.reinstatedA,
  ids.dual,
];

const orgAMembershipIds = [
  ids.membershipStaffA,
  ids.membershipAdminA,
  ids.membershipAgentA,
  ids.membershipCustomerA,
  ids.membershipCustomerA2,
  ids.membershipSuspendedA,
  ids.membershipRemovedA,
  ids.membershipToggleA,
  ids.membershipReinstatedA,
  ids.membershipDualA,
];

const orgBMembershipIds = [
  ids.membershipStaffB,
  ids.membershipCustomerB,
  ids.membershipDualB,
];

const ticketIds = [
  ids.ticketA1,
  ids.ticketA2,
  ids.ticketASusp,
  ids.ticketARem,
  ids.ticketAToggle,
  ids.ticketAChanged,
  ids.ticketAReinst,
  ids.ticketB1,
  ids.ticketB2,
];

const messageIds = [
  ids.msgA1Public,
  ids.msgA1Internal,
  ids.msgA2Public,
  ids.msgASuspPublic,
  ids.msgARemPublic,
  ids.msgATogglePublic,
  ids.msgB1Public,
  ids.msgB1Internal,
  ids.msgB2Public,
];

const attachmentIds = [
  ids.attachmentA1Public,
  ids.attachmentA1Internal,
  ids.attachmentA2Public,
  ids.attachmentAPending,
  ids.attachmentB1Public,
  ids.attachmentB1Internal,
  ids.attachmentB2Public,
  ids.attachmentBPending,
];

const auditIds = [
  ids.auditA1Created,
  ids.auditA1Status,
  ids.auditA1Assigned,
  ids.auditAOrg,
  ids.auditB1Created,
];

const invitationIds = [ids.invitationA, ids.invitationB];

const notificationIds = [
  ids.notifA1Customer,
  ids.notifA2Customer,
  ids.notifA1Agent,
  ids.notifANullAgent,
  ids.notifA1Owner,
  ids.notifAAdmin,
  ids.notifAReinst,
  ids.notifASuspended,
  ids.notifARemoved,
  ids.notifACrossCustomer,
  ids.notifA1Dual,
  ids.notifB1Customer,
  ids.notifB1Dual,
  ids.notifB2Dual,
];

const orgASlug = run.slug("org-a");
const orgBSlug = run.slug("org-b");

const visibleQueries = {
  profiles: sql`select id::text as id from public.profiles order by id`,
  organizations: sql`select id::text as id from public.organizations order by id`,
  organization_slugs: sql`select slug as id from public.organization_slugs order by slug`,
  memberships: sql`select id::text as id from public.memberships order by id`,
  invitations: sql`select id::text as id from public.invitations order by id`,
  tickets: sql`select id::text as id from public.tickets order by id`,
  messages: sql`select id::text as id from public.messages order by id`,
  message_attachments: sql`select id::text as id from public.message_attachments order by id`,
  audit_events: sql`select id::text as id from public.audit_events order by id`,
  notifications: sql`select id::text as id from public.notifications order by id`,
} satisfies Record<string, SQL>;

type VisibleTable = keyof typeof visibleQueries;

let postgres: pg.Client;
const admin = createIntegrationAdminClient();

function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

async function visibleIds(
  userId: string,
  table: VisibleTable,
): Promise<string[]> {
  const rows = await withUserTransaction(claimsFor(userId), (tx) =>
    tx.execute<{ id: string }>(visibleQueries[table], "objects"),
  );
  return rows.map((row) => row.id);
}

class RollbackSignal extends Error {
  constructor(readonly value: unknown) {
    super("rollback");
  }
}

// Runs as the real request role (tcktr_app + JWT claims) and always rolls back
// so write-path attempts share fixtures without order dependence.
async function asApp<T>(
  userId: string,
  fn: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  try {
    return await withUserTransaction(claimsFor(userId), async (tx) => {
      const value = await fn(tx);
      throw new RollbackSignal(value);
    });
  } catch (error) {
    if (error instanceof RollbackSignal) {
      return error.value as T;
    }
    throw error;
  }
}

async function rowsAs<T extends Record<string, unknown>>(
  userId: string,
  query: SQL,
): Promise<T[]> {
  return asApp(userId, (tx) => tx.execute<T>(query, "objects"));
}

type WriteCase = {
  label: string;
  userId: string;
  query: SQL;
};

async function expectReturnedRows(
  cases: Array<WriteCase & { expected: Record<string, unknown> }>,
): Promise<void> {
  for (const entry of cases) {
    const rows = await rowsAs<Record<string, unknown>>(
      entry.userId,
      entry.query,
    );
    expect(rows, entry.label).toHaveLength(1);
    expect(rows[0], entry.label).toMatchObject(entry.expected);
  }
}

async function expectNoRows(cases: readonly WriteCase[]): Promise<void> {
  for (const entry of cases) {
    const rows = await rowsAs<Record<string, unknown>>(
      entry.userId,
      entry.query,
    );
    expect(rows, entry.label).toEqual([]);
  }
}

async function expectRejected(
  cases: Array<WriteCase & { code?: string }>,
): Promise<void> {
  for (const entry of cases) {
    const error = await failureOf(rowsAs(entry.userId, entry.query));
    expect(sqlState(error), entry.label).toBe(entry.code ?? "42501");
  }
}

async function asAuthenticated<T>(
  userId: string,
  action: () => Promise<T>,
): Promise<T> {
  await postgres.query("begin");
  try {
    await postgres.query("set local role authenticated");
    await setClaims(postgres, userId);
    return await action();
  } finally {
    await postgres.query("rollback");
  }
}

async function insertAttachment(input: {
  id: string;
  organizationId: string;
  uploadedBy: string;
  messageId?: string;
}) {
  run.track("message_attachments", input.id);
  run.trackAttachmentPath(input.id);
  await insertPendingAttachment(postgres, {
    id: input.id,
    organizationId: input.organizationId,
    uploadedBy: input.uploadedBy,
    filename: "probe.png",
    contentType: "image/png",
    sizeBytes: 10,
  });
  if (input.messageId) {
    await postgres.query(
      "update public.message_attachments set verified_at = now() where id = $1",
      [input.id],
    );
    await postgres.query(
      "update public.message_attachments set status = 'available', message_id = $2 where id = $1",
      [input.id, input.messageId],
    );
  }
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  for (const id of profileIds) run.trackProfile(id);
  for (const id of [ids.orgA, ids.orgB]) run.trackOrganization(id);
  run.track("organization_slugs", orgASlug);
  run.track("organization_slugs", orgBSlug);
  for (const id of ticketIds) run.track("tickets", id);
  for (const id of messageIds) run.track("messages", id);
  for (const id of auditIds) run.track("audit_events", id);
  for (const id of invitationIds) run.track("invitations", id);
  for (const id of notificationIds) run.track("notifications", id);

  await postgres.query(
    `insert into public.profiles (id, display_name)
     select id, 'Rewrite ' || left(id::text, 8)
       from unnest($1::uuid[]) as id`,
    [profileIds],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug, next_ticket_number) values
       ($1, 'Rewrite Org A', $3, 10),
       ($2, 'Rewrite Org B', $4, 10)`,
    [ids.orgA, ids.orgB, orgASlug, orgBSlug],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3),
       ($2, $4)`,
    [orgASlug, orgBSlug, ids.orgA, ids.orgB],
  );

  const membershipRows = [
    [ids.membershipStaffA, ids.orgA, ids.staffA, "owner", "active"],
    [ids.membershipAdminA, ids.orgA, ids.adminA, "admin", "active"],
    [ids.membershipAgentA, ids.orgA, ids.agentA, "agent", "active"],
    [ids.membershipStaffB, ids.orgB, ids.staffB, "owner", "active"],
    [ids.membershipCustomerA, ids.orgA, ids.customerA, "customer", "active"],
    [ids.membershipCustomerA2, ids.orgA, ids.customerA2, "customer", "active"],
    [ids.membershipCustomerB, ids.orgB, ids.customerB, "customer", "active"],
    [ids.membershipSuspendedA, ids.orgA, ids.suspendedA, "customer", "active"],
    [ids.membershipRemovedA, ids.orgA, ids.removedA, "customer", "active"],
    [ids.membershipToggleA, ids.orgA, ids.toggleA, "customer", "active"],
    [
      ids.membershipReinstatedA,
      ids.orgA,
      ids.reinstatedA,
      "customer",
      "active",
    ],
    [ids.membershipDualA, ids.orgA, ids.dual, "agent", "active"],
    [ids.membershipDualB, ids.orgB, ids.dual, "customer", "active"],
  ] as const;
  for (const [id, organizationId, userId, role, status] of membershipRows) {
    run.track("memberships", id);
    await postgres.query(
      `insert into public.memberships (id, organization_id, user_id, role, status)
       values ($1, $2, $3, $4, $5)`,
      [id, organizationId, userId, role, status],
    );
  }

  const ticketRows = [
    [ids.ticketA1, ids.orgA, 1, ids.customerA, ids.agentA],
    [ids.ticketA2, ids.orgA, 2, ids.customerA2, ids.agentA],
    [ids.ticketASusp, ids.orgA, 3, ids.suspendedA, ids.agentA],
    [ids.ticketARem, ids.orgA, 4, ids.removedA, ids.agentA],
    [ids.ticketAToggle, ids.orgA, 5, ids.toggleA, ids.agentA],
    [ids.ticketAChanged, ids.orgA, 6, ids.customerA, ids.agentA],
    [ids.ticketAReinst, ids.orgA, 7, ids.reinstatedA, ids.agentA],
    [ids.ticketB1, ids.orgB, 1, ids.customerB, ids.staffB],
    [ids.ticketB2, ids.orgB, 2, ids.dual, ids.staffB],
  ] as const;
  for (const [id, organizationId, number, customer, assignee] of ticketRows) {
    await postgres.query(
      `insert into public.tickets
         (id, organization_id, number, customer_user_id, assignee_user_id, subject, status)
       values ($1, $2, $3, $4, $5, $6, 'open')`,
      [
        id,
        organizationId,
        number,
        customer,
        assignee,
        `Rewrite ticket ${number}`,
      ],
    );
  }

  await postgres.query(
    `update public.tickets set customer_user_id = $2 where id = $1`,
    [ids.ticketAChanged, ids.customerA2],
  );

  for (const userId of [ids.suspendedA, ids.removedA]) {
    await postgres.query(
      `update public.memberships set status = $2
        where organization_id = $1 and user_id = $3`,
      [ids.orgA, userId === ids.suspendedA ? "suspended" : "removed", userId],
    );
  }

  // Reinstatement is a removed -> active membership transition.
  await postgres.query(
    `update public.memberships set status = 'removed'
      where organization_id = $1 and user_id = $2`,
    [ids.orgA, ids.reinstatedA],
  );
  await postgres.query(
    `update public.memberships set status = 'active'
      where organization_id = $1 and user_id = $2`,
    [ids.orgA, ids.reinstatedA],
  );

  const messageRows = [
    [ids.msgA1Public, ids.orgA, ids.ticketA1, ids.customerA, "public"],
    [ids.msgA1Internal, ids.orgA, ids.ticketA1, ids.agentA, "internal"],
    [ids.msgA2Public, ids.orgA, ids.ticketA2, ids.customerA2, "public"],
    [ids.msgASuspPublic, ids.orgA, ids.ticketASusp, ids.suspendedA, "public"],
    [ids.msgARemPublic, ids.orgA, ids.ticketARem, ids.removedA, "public"],
    [ids.msgATogglePublic, ids.orgA, ids.ticketAToggle, ids.toggleA, "public"],
    [ids.msgB1Public, ids.orgB, ids.ticketB1, ids.customerB, "public"],
    [ids.msgB1Internal, ids.orgB, ids.ticketB1, ids.staffB, "internal"],
    [ids.msgB2Public, ids.orgB, ids.ticketB2, ids.dual, "public"],
  ] as const;
  for (const [
    id,
    organizationId,
    ticketId,
    author,
    visibility,
  ] of messageRows) {
    await postgres.query(
      `insert into public.messages
         (id, organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, $4, $5, 'message body')`,
      [id, organizationId, ticketId, author, visibility],
    );
  }

  await insertAttachment({
    id: ids.attachmentA1Public,
    organizationId: ids.orgA,
    uploadedBy: ids.customerA,
    messageId: ids.msgA1Public,
  });
  await insertAttachment({
    id: ids.attachmentA1Internal,
    organizationId: ids.orgA,
    uploadedBy: ids.agentA,
    messageId: ids.msgA1Internal,
  });
  await insertAttachment({
    id: ids.attachmentA2Public,
    organizationId: ids.orgA,
    uploadedBy: ids.customerA2,
    messageId: ids.msgA2Public,
  });
  await insertAttachment({
    id: ids.attachmentAPending,
    organizationId: ids.orgA,
    uploadedBy: ids.customerA,
  });
  await insertAttachment({
    id: ids.attachmentB1Public,
    organizationId: ids.orgB,
    uploadedBy: ids.customerB,
    messageId: ids.msgB1Public,
  });
  await insertAttachment({
    id: ids.attachmentB1Internal,
    organizationId: ids.orgB,
    uploadedBy: ids.staffB,
    messageId: ids.msgB1Internal,
  });
  await insertAttachment({
    id: ids.attachmentB2Public,
    organizationId: ids.orgB,
    uploadedBy: ids.dual,
    messageId: ids.msgB2Public,
  });
  await insertAttachment({
    id: ids.attachmentBPending,
    organizationId: ids.orgB,
    uploadedBy: ids.customerB,
  });

  for (const path of [
    ids.attachmentA1Public,
    ids.attachmentA1Internal,
    ids.attachmentB1Public,
  ]) {
    const uploaded = await admin.storage
      .from("attachments")
      .upload(path, Buffer.from(PNG_BYTES), {
        contentType: "image/png",
        upsert: false,
      });
    if (uploaded.error) {
      throw new Error(
        `Could not seed storage object ${path}: ${uploaded.error.message}`,
      );
    }
  }

  await postgres.query(
    `insert into public.audit_events
       (id, organization_id, ticket_id, actor_user_id, actor_type, entity_type, entity_id, event_type, payload)
     values
       ($1, $6, $7, $8, 'user', 'ticket', $7, 'ticket.created', '{}'::jsonb),
       ($2, $6, $7, $9, 'user', 'ticket', $7, 'ticket.status_changed', '{}'::jsonb),
       ($3, $6, $7, $9, 'user', 'ticket', $7, 'ticket.assigned', '{}'::jsonb),
       ($4, $6, null, $10, 'user', 'organization', $6, 'organization.created', '{}'::jsonb),
       ($5, $11, $12, $13, 'user', 'ticket', $12, 'ticket.created', '{}'::jsonb)`,
    [
      ids.auditA1Created,
      ids.auditA1Status,
      ids.auditA1Assigned,
      ids.auditAOrg,
      ids.auditB1Created,
      ids.orgA,
      ids.ticketA1,
      ids.customerA,
      ids.agentA,
      ids.staffA,
      ids.orgB,
      ids.ticketB1,
      ids.customerB,
    ],
  );

  await postgres.query(
    `insert into public.invitations
       (id, organization_id, email, role, token_hash, invited_by)
     values
       ($1, $3, 'invite-a@example.test', 'agent', $4, $5),
       ($2, $6, 'invite-b@example.test', 'agent', $7, $8)`,
    [
      ids.invitationA,
      ids.invitationB,
      ids.orgA,
      `token-${ids.invitationA}`,
      ids.staffA,
      ids.orgB,
      `token-${ids.invitationB}`,
      ids.staffB,
    ],
  );

  const notificationRows = [
    [ids.notifA1Customer, ids.customerA, ids.orgA, ids.ticketA1],
    [ids.notifA2Customer, ids.customerA, ids.orgA, ids.ticketA2],
    [ids.notifA1Agent, ids.agentA, ids.orgA, ids.ticketA1],
    [ids.notifANullAgent, ids.agentA, ids.orgA, null],
    [ids.notifA1Owner, ids.staffA, ids.orgA, ids.ticketA1],
    [ids.notifAAdmin, ids.adminA, ids.orgA, ids.ticketA1],
    [ids.notifAReinst, ids.reinstatedA, ids.orgA, ids.ticketAReinst],
    [ids.notifASuspended, ids.suspendedA, ids.orgA, ids.ticketASusp],
    [ids.notifARemoved, ids.removedA, ids.orgA, ids.ticketARem],
    [ids.notifACrossCustomer, ids.customerA, ids.orgB, ids.ticketB1],
    [ids.notifA1Dual, ids.dual, ids.orgA, ids.ticketA1],
    [ids.notifB1Customer, ids.customerB, ids.orgB, ids.ticketB1],
    [ids.notifB1Dual, ids.dual, ids.orgB, ids.ticketB1],
    [ids.notifB2Dual, ids.dual, ids.orgB, ids.ticketB2],
  ] as const;
  for (const [id, recipient, organizationId, ticketId] of notificationRows) {
    await postgres.query(
      `insert into public.notifications
         (id, recipient_user_id, organization_id, ticket_id, type, payload)
       values ($1, $2, $3, $4, 'ticket.assigned', '{}'::jsonb)`,
      [id, recipient, organizationId, ticketId],
    );
  }
});

afterAll(async () => {
  await run.cleanup({ db: postgres, admin });
  await postgres?.end();
  await getPool().end();
});

describe("rewritten RLS policies: tenant and visibility isolation", () => {
  it("keeps org A staff inside org A for tickets, messages, notifications and attachments", async () => {
    expect(sorted(await visibleIds(ids.agentA, "tickets"))).toEqual(
      sorted([
        ids.ticketA1,
        ids.ticketA2,
        ids.ticketASusp,
        ids.ticketARem,
        ids.ticketAToggle,
        ids.ticketAChanged,
        ids.ticketAReinst,
      ]),
    );
    expect(await visibleIds(ids.agentA, "tickets")).not.toContain(ids.ticketB1);
    expect(await visibleIds(ids.staffA, "tickets")).not.toContain(ids.ticketB2);

    const orgAStaffMemberships = sorted(orgAMembershipIds);
    for (const userId of [ids.staffA, ids.adminA, ids.agentA]) {
      expect(sorted(await visibleIds(userId, "memberships"))).toEqual(
        orgAStaffMemberships,
      );
      expect(sorted(await visibleIds(userId, "organization_slugs"))).toEqual([
        orgASlug,
      ]);
    }
    expect(sorted(await visibleIds(ids.staffB, "memberships"))).toEqual(
      sorted(orgBMembershipIds),
    );
    expect(sorted(await visibleIds(ids.staffB, "organization_slugs"))).toEqual([
      orgBSlug,
    ]);

    const agentMessages = await visibleIds(ids.agentA, "messages");
    expect(sorted(agentMessages)).toEqual(
      sorted([
        ids.msgA1Public,
        ids.msgA1Internal,
        ids.msgA2Public,
        ids.msgASuspPublic,
        ids.msgARemPublic,
        ids.msgATogglePublic,
      ]),
    );
    expect(agentMessages).not.toContain(ids.msgB1Public);

    expect(sorted(await visibleIds(ids.agentA, "notifications"))).toEqual(
      sorted([ids.notifA1Agent, ids.notifANullAgent]),
    );
    expect(sorted(await visibleIds(ids.staffA, "notifications"))).toEqual([
      ids.notifA1Owner,
    ]);

    const agentAttachments = await visibleIds(
      ids.agentA,
      "message_attachments",
    );
    expect(sorted(agentAttachments)).toEqual(
      sorted([
        ids.attachmentA1Public,
        ids.attachmentA1Internal,
        ids.attachmentA2Public,
      ]),
    );
    expect(agentAttachments).not.toContain(ids.attachmentB1Public);
    expect(agentAttachments).not.toContain(ids.attachmentAPending);
  });

  it("hides suspended and removed members' rows and revokes access immediately on status change", async () => {
    for (const [userId, membershipId] of [
      [ids.suspendedA, ids.membershipSuspendedA],
      [ids.removedA, ids.membershipRemovedA],
    ] as const) {
      expect(await visibleIds(userId, "tickets")).toEqual([]);
      expect(await visibleIds(userId, "messages")).toEqual([]);
      expect(await visibleIds(userId, "notifications")).toEqual([]);
      expect(await visibleIds(userId, "message_attachments")).toEqual([]);
      expect(await visibleIds(userId, "organizations")).toEqual([]);
      expect(await visibleIds(userId, "memberships")).toEqual([membershipId]);
      expect(await visibleIds(userId, "organization_slugs")).toEqual([]);
    }

    expect(sorted(await visibleIds(ids.toggleA, "tickets"))).toEqual([
      ids.ticketAToggle,
    ]);
    expect(await visibleIds(ids.toggleA, "messages")).toEqual([
      ids.msgATogglePublic,
    ]);
    expect(await visibleIds(ids.toggleA, "memberships")).toEqual([
      ids.membershipToggleA,
    ]);
    expect(await visibleIds(ids.toggleA, "organization_slugs")).toEqual([
      orgASlug,
    ]);

    try {
      for (const status of ["suspended", "removed"] as const) {
        await postgres.query(
          `update public.memberships set status = $1
            where organization_id = $2 and user_id = $3`,
          [status, ids.orgA, ids.toggleA],
        );
        expect(await visibleIds(ids.toggleA, "tickets")).toEqual([]);
        expect(await visibleIds(ids.toggleA, "messages")).toEqual([]);
        expect(await visibleIds(ids.toggleA, "message_attachments")).toEqual(
          [],
        );
        expect(await visibleIds(ids.toggleA, "memberships")).toEqual([
          ids.membershipToggleA,
        ]);
        expect(await visibleIds(ids.toggleA, "organization_slugs")).toEqual([]);
      }
      await postgres.query(
        `update public.memberships set status = 'active'
          where organization_id = $1 and user_id = $2`,
        [ids.orgA, ids.toggleA],
      );
      expect(await visibleIds(ids.toggleA, "tickets")).toEqual([
        ids.ticketAToggle,
      ]);
      expect(await visibleIds(ids.toggleA, "organization_slugs")).toEqual([
        orgASlug,
      ]);
    } finally {
      await postgres.query(
        `update public.memberships set status = 'active'
          where organization_id = $1 and user_id = $2`,
        [ids.orgA, ids.toggleA],
      );
    }
  });

  it("restores a reinstated customer's tickets, notifications, membership and slug visibility", async () => {
    expect(await visibleIds(ids.reinstatedA, "tickets")).toEqual([
      ids.ticketAReinst,
    ]);
    expect(await visibleIds(ids.reinstatedA, "messages")).toEqual([]);
    expect(await visibleIds(ids.reinstatedA, "notifications")).toEqual([
      ids.notifAReinst,
    ]);
    expect(await visibleIds(ids.reinstatedA, "organizations")).toEqual([
      ids.orgA,
    ]);
    expect(await visibleIds(ids.reinstatedA, "memberships")).toEqual([
      ids.membershipReinstatedA,
    ]);
    expect(await visibleIds(ids.reinstatedA, "organization_slugs")).toEqual([
      orgASlug,
    ]);
  });

  it("limits customers to their own tickets and public messages while preserving staff internal visibility", async () => {
    expect(sorted(await visibleIds(ids.customerA, "tickets"))).toEqual([
      ids.ticketA1,
    ]);
    expect(sorted(await visibleIds(ids.customerA2, "tickets"))).toEqual(
      sorted([ids.ticketA2, ids.ticketAChanged]),
    );
    expect(sorted(await visibleIds(ids.customerB, "tickets"))).toEqual([
      ids.ticketB1,
    ]);

    for (const [userId, membershipId, slug] of [
      [ids.customerA, ids.membershipCustomerA, orgASlug],
      [ids.customerA2, ids.membershipCustomerA2, orgASlug],
      [ids.customerB, ids.membershipCustomerB, orgBSlug],
    ] as const) {
      expect(await visibleIds(userId, "memberships")).toEqual([membershipId]);
      expect(await visibleIds(userId, "organization_slugs")).toEqual([slug]);
    }

    expect(sorted(await visibleIds(ids.customerA, "messages"))).toEqual([
      ids.msgA1Public,
    ]);
    expect(sorted(await visibleIds(ids.customerA2, "messages"))).toEqual([
      ids.msgA2Public,
    ]);
    expect(sorted(await visibleIds(ids.customerB, "messages"))).toEqual([
      ids.msgB1Public,
    ]);

    const agentMessages = await visibleIds(ids.agentA, "messages");
    expect(agentMessages).toContain(ids.msgA1Internal);
    expect(await visibleIds(ids.staffA, "message_attachments")).toContain(
      ids.attachmentA1Internal,
    );

    expect(
      sorted(await visibleIds(ids.customerA, "message_attachments")),
    ).toEqual(sorted([ids.attachmentA1Public, ids.attachmentAPending]));
    expect(
      await visibleIds(ids.customerA, "message_attachments"),
    ).not.toContain(ids.attachmentA1Internal);
    expect(
      await visibleIds(ids.customerA, "message_attachments"),
    ).not.toContain(ids.attachmentA2Public);
    expect(
      await visibleIds(ids.customerB, "message_attachments"),
    ).not.toContain(ids.attachmentA1Public);
  });

  it("isolates notifications and attachments across tenants and dual-role users", async () => {
    expect(sorted(await visibleIds(ids.customerA, "notifications"))).toEqual([
      ids.notifA1Customer,
    ]);
    expect(sorted(await visibleIds(ids.customerB, "notifications"))).toEqual([
      ids.notifB1Customer,
    ]);

    const dualTickets = await visibleIds(ids.dual, "tickets");
    expect(sorted(dualTickets)).toEqual(
      sorted([
        ids.ticketA1,
        ids.ticketA2,
        ids.ticketASusp,
        ids.ticketARem,
        ids.ticketAToggle,
        ids.ticketAChanged,
        ids.ticketAReinst,
        ids.ticketB2,
      ]),
    );
    expect(dualTickets).not.toContain(ids.ticketB1);
    expect(sorted(await visibleIds(ids.dual, "notifications"))).toEqual(
      sorted([ids.notifA1Dual, ids.notifB2Dual]),
    );
    expect(sorted(await visibleIds(ids.dual, "memberships"))).toEqual(
      sorted([...orgAMembershipIds, ids.membershipDualB]),
    );
    expect(sorted(await visibleIds(ids.dual, "organization_slugs"))).toEqual(
      sorted([orgASlug, orgBSlug]),
    );
    expect(sorted(await visibleIds(ids.dual, "message_attachments"))).toEqual(
      sorted([
        ids.attachmentA1Public,
        ids.attachmentA1Internal,
        ids.attachmentA2Public,
        ids.attachmentB2Public,
      ]),
    );
    expect(await visibleIds(ids.dual, "messages")).not.toContain(
      ids.msgB1Public,
    );

    expect(sorted(await visibleIds(ids.staffB, "tickets"))).toEqual(
      sorted([ids.ticketB1, ids.ticketB2]),
    );
    expect(sorted(await visibleIds(ids.staffB, "notifications"))).toEqual([]);
    expect(await visibleIds(ids.staffB, "message_attachments")).not.toContain(
      ids.attachmentA1Public,
    );
  });

  it("keeps role-scoped reads for invitations, audits and profiles", async () => {
    expect(sorted(await visibleIds(ids.staffA, "invitations"))).toEqual([
      ids.invitationA,
    ]);
    expect(await visibleIds(ids.agentA, "invitations")).toEqual([]);
    expect(await visibleIds(ids.adminA, "invitations")).toEqual([
      ids.invitationA,
    ]);
    expect(sorted(await visibleIds(ids.staffB, "invitations"))).toEqual([
      ids.invitationB,
    ]);

    expect(sorted(await visibleIds(ids.customerA, "audit_events"))).toEqual(
      sorted([ids.auditA1Created, ids.auditA1Status]),
    );
    expect(sorted(await visibleIds(ids.agentA, "audit_events"))).toEqual(
      sorted([ids.auditA1Created, ids.auditA1Status, ids.auditA1Assigned]),
    );
    expect(sorted(await visibleIds(ids.adminA, "audit_events"))).toEqual(
      sorted([
        ids.auditA1Created,
        ids.auditA1Status,
        ids.auditA1Assigned,
        ids.auditAOrg,
      ]),
    );
    expect(await visibleIds(ids.agentA, "audit_events")).not.toContain(
      ids.auditAOrg,
    );

    const customerProfiles = await visibleIds(ids.customerA, "profiles");
    expect(customerProfiles).toContain(ids.customerA);
    expect(customerProfiles).toContain(ids.agentA);
    expect(customerProfiles).not.toContain(ids.staffB);
  });
});

describe("rewritten write policies: tcktr_app WITH CHECK and row outcomes", () => {
  it("organizations_update and memberships_update enforce owner/admin scope, tenant isolation and row outcomes", async () => {
    await expectReturnedRows([
      {
        label: "owner updates org A name",
        userId: ids.staffA,
        query: sql`update public.organizations
          set name = 'Rewrite Org A owner'
          where id = ${ids.orgA}
          returning id, name`,
        expected: { id: ids.orgA, name: "Rewrite Org A owner" },
      },
      {
        label: "admin updates org A name",
        userId: ids.adminA,
        query: sql`update public.organizations
          set name = 'Rewrite Org A admin'
          where id = ${ids.orgA}
          returning id, name`,
        expected: { id: ids.orgA, name: "Rewrite Org A admin" },
      },
      {
        label: "owner B updates org B name",
        userId: ids.staffB,
        query: sql`update public.organizations
          set name = 'Rewrite Org B owner'
          where id = ${ids.orgB}
          returning id, name`,
        expected: { id: ids.orgB, name: "Rewrite Org B owner" },
      },
      {
        label: "owner updates membership role",
        userId: ids.staffA,
        query: sql`update public.memberships
          set role = 'agent'
          where id = ${ids.membershipCustomerA}
          returning id, role`,
        expected: { id: ids.membershipCustomerA, role: "agent" },
      },
      {
        label: "admin updates membership status",
        userId: ids.adminA,
        query: sql`update public.memberships
          set status = 'suspended'
          where id = ${ids.membershipCustomerA2}
          returning id, status`,
        expected: { id: ids.membershipCustomerA2, status: "suspended" },
      },
      {
        label: "admin updates reinstated member role",
        userId: ids.adminA,
        query: sql`update public.memberships
          set role = 'agent'
          where id = ${ids.membershipReinstatedA}
          returning id, role`,
        expected: { id: ids.membershipReinstatedA, role: "agent" },
      },
    ]);

    await expectNoRows([
      {
        label: "agent cannot update org A",
        userId: ids.agentA,
        query: sql`update public.organizations
          set name = 'Denied' where id = ${ids.orgA} returning id`,
      },
      {
        label: "customer cannot update org A",
        userId: ids.customerA,
        query: sql`update public.organizations
          set name = 'Denied' where id = ${ids.orgA} returning id`,
      },
      {
        label: "dual-role user has no admin/owner org",
        userId: ids.dual,
        query: sql`update public.organizations
          set name = 'Denied' where id = ${ids.orgA} returning id`,
      },
      {
        label: "suspended member cannot update org A",
        userId: ids.suspendedA,
        query: sql`update public.organizations
          set name = 'Denied' where id = ${ids.orgA} returning id`,
      },
      {
        label: "removed member cannot update org A",
        userId: ids.removedA,
        query: sql`update public.organizations
          set name = 'Denied' where id = ${ids.orgA} returning id`,
      },
      {
        label: "reinstated customer cannot update org A",
        userId: ids.reinstatedA,
        query: sql`update public.organizations
          set name = 'Denied' where id = ${ids.orgA} returning id`,
      },
      {
        label: "org B owner cannot update org A",
        userId: ids.staffB,
        query: sql`update public.organizations
          set name = 'Denied' where id = ${ids.orgA} returning id`,
      },
      {
        label: "agent cannot update org A memberships",
        userId: ids.agentA,
        query: sql`update public.memberships
          set role = 'agent'
          where id = ${ids.membershipCustomerA}
          returning id`,
      },
      {
        label: "customer cannot update own membership",
        userId: ids.customerA,
        query: sql`update public.memberships
          set role = 'agent'
          where id = ${ids.membershipCustomerA}
          returning id`,
      },
      {
        label: "suspended member cannot self-reinstate",
        userId: ids.suspendedA,
        query: sql`update public.memberships
          set status = 'active'
          where id = ${ids.membershipSuspendedA}
          returning id`,
      },
      {
        label: "removed member cannot self-reinstate",
        userId: ids.removedA,
        query: sql`update public.memberships
          set status = 'active'
          where id = ${ids.membershipRemovedA}
          returning id`,
      },
      {
        label: "reinstated customer cannot update another membership",
        userId: ids.reinstatedA,
        query: sql`update public.memberships
          set role = 'agent'
          where id = ${ids.membershipCustomerA}
          returning id`,
      },
      {
        label: "dual-role user cannot update org A membership",
        userId: ids.dual,
        query: sql`update public.memberships
          set role = 'agent'
          where id = ${ids.membershipCustomerA}
          returning id`,
      },
      {
        label: "dual-role user cannot update org B membership",
        userId: ids.dual,
        query: sql`update public.memberships
          set role = 'admin'
          where id = ${ids.membershipCustomerB}
          returning id`,
      },
      {
        label: "org B owner cannot update org A membership",
        userId: ids.staffB,
        query: sql`update public.memberships
          set role = 'agent'
          where id = ${ids.membershipCustomerA}
          returning id`,
      },
    ]);
  });

  it("invitations_insert and invitations_update enforce inviter identity, admin scope and WITH CHECK escapes", async () => {
    const inviteInsert = (
      label: string,
      userId: string,
      organizationId: string,
      invitedBy: string,
    ) => {
      const id = run.uuid();
      return {
        label,
        userId,
        id,
        query: sql`insert into public.invitations
            (id, organization_id, email, role, token_hash, invited_by)
          values (
            ${id},
            ${organizationId},
            ${`invite-${id}@example.test`},
            'agent',
            ${`token-${id}`},
            ${invitedBy}
          )
          returning id, organization_id, invited_by, role`,
      };
    };

    const ownerInvite = inviteInsert(
      "owner inserts org A invitation",
      ids.staffA,
      ids.orgA,
      ids.staffA,
    );
    const adminInvite = inviteInsert(
      "admin inserts org A invitation",
      ids.adminA,
      ids.orgA,
      ids.adminA,
    );
    await expectReturnedRows([
      {
        ...ownerInvite,
        expected: {
          id: ownerInvite.id,
          organization_id: ids.orgA,
          invited_by: ids.staffA,
          role: "agent",
        },
      },
      {
        ...adminInvite,
        expected: {
          id: adminInvite.id,
          organization_id: ids.orgA,
          invited_by: ids.adminA,
          role: "agent",
        },
      },
    ]);

    await expectRejected([
      inviteInsert(
        "agent cannot insert invitation",
        ids.agentA,
        ids.orgA,
        ids.agentA,
      ),
      inviteInsert(
        "customer cannot insert invitation",
        ids.customerA,
        ids.orgA,
        ids.customerA,
      ),
      inviteInsert(
        "suspended member cannot insert invitation",
        ids.suspendedA,
        ids.orgA,
        ids.suspendedA,
      ),
      inviteInsert(
        "removed member cannot insert invitation",
        ids.removedA,
        ids.orgA,
        ids.removedA,
      ),
      inviteInsert(
        "reinstated customer cannot insert invitation",
        ids.reinstatedA,
        ids.orgA,
        ids.reinstatedA,
      ),
      inviteInsert(
        "dual-role user cannot insert org A invitation",
        ids.dual,
        ids.orgA,
        ids.dual,
      ),
      {
        ...inviteInsert(
          "owner cannot force another inviter",
          ids.staffA,
          ids.orgA,
          ids.adminA,
        ),
        code: "42501",
      },
      {
        ...inviteInsert(
          "admin cannot insert into another tenant",
          ids.adminA,
          ids.orgB,
          ids.adminA,
        ),
        code: "42501",
      },
      {
        ...inviteInsert(
          "org B owner cannot insert org A invitation",
          ids.staffB,
          ids.orgA,
          ids.staffB,
        ),
        code: "42501",
      },
    ]);

    const invitationUpdate = (userId: string, invitationId: string) => ({
      label: "authorized update of pending invitation",
      userId,
      query: sql`update public.invitations
        set revoked_at = now()
        where id = ${invitationId}
        returning id, (revoked_at is not null) as revoked`,
    });
    const staffUpdate = invitationUpdate(ids.staffA, ids.invitationA);
    const adminUpdate = invitationUpdate(ids.adminA, ids.invitationA);
    await expectReturnedRows([
      {
        ...staffUpdate,
        label: "owner revokes org A invitation",
        expected: { id: ids.invitationA, revoked: true },
      },
      {
        ...adminUpdate,
        label: "admin revokes org A invitation",
        expected: { id: ids.invitationA, revoked: true },
      },
    ]);

    await expectNoRows([
      {
        label: "agent cannot update org A invitation",
        userId: ids.agentA,
        query: sql`update public.invitations
          set revoked_at = now() where id = ${ids.invitationA} returning id`,
      },
      {
        label: "customer cannot update org A invitation",
        userId: ids.customerA,
        query: sql`update public.invitations
          set revoked_at = now() where id = ${ids.invitationA} returning id`,
      },
      {
        label: "suspended member cannot update org A invitation",
        userId: ids.suspendedA,
        query: sql`update public.invitations
          set revoked_at = now() where id = ${ids.invitationA} returning id`,
      },
      {
        label: "removed member cannot update org A invitation",
        userId: ids.removedA,
        query: sql`update public.invitations
          set revoked_at = now() where id = ${ids.invitationA} returning id`,
      },
      {
        label: "reinstated customer cannot update org A invitation",
        userId: ids.reinstatedA,
        query: sql`update public.invitations
          set revoked_at = now() where id = ${ids.invitationA} returning id`,
      },
      {
        label: "dual-role user cannot update org A invitation",
        userId: ids.dual,
        query: sql`update public.invitations
          set revoked_at = now() where id = ${ids.invitationA} returning id`,
      },
      {
        label: "org B owner cannot update org A invitation",
        userId: ids.staffB,
        query: sql`update public.invitations
          set revoked_at = now() where id = ${ids.invitationA} returning id`,
      },
      {
        label: "org A owner cannot update org B invitation",
        userId: ids.staffA,
        query: sql`update public.invitations
          set revoked_at = now() where id = ${ids.invitationB} returning id`,
      },
    ]);

    await expectRejected([
      {
        label: "owner cannot move invitation to another tenant",
        userId: ids.staffA,
        query: sql`update public.invitations
          set organization_id = ${ids.orgB}
          where id = ${ids.invitationA}
          returning id`,
        code: "42501",
      },
      {
        label: "admin cannot move invitation to another tenant",
        userId: ids.adminA,
        query: sql`update public.invitations
          set organization_id = ${ids.orgB}
          where id = ${ids.invitationA}
          returning id`,
        code: "42501",
      },
    ]);

    const invitationAfter = await postgres.query<{ organization_id: string }>(
      "select organization_id from public.invitations where id = $1",
      [ids.invitationA],
    );
    expect(invitationAfter.rows).toEqual([{ organization_id: ids.orgA }]);
  });

  it("tickets_insert and tickets_update enforce customer ownership, active membership and changed-owner isolation", async () => {
    const ticketInsert = (
      label: string,
      userId: string,
      organizationId: string,
      customerUserId: string,
    ) => {
      const id = run.uuid();
      return {
        label,
        userId,
        id,
        organizationId,
        customerUserId,
        query: sql`insert into public.tickets
            (id, organization_id, customer_user_id, subject, status, priority, version)
          values (
            ${id},
            ${organizationId},
            ${customerUserId},
            'Write ticket',
            'open',
            'normal',
            1
          )
          returning id, organization_id, customer_user_id, status, priority, version`,
      };
    };

    const allowedTickets = [
      ticketInsert(
        "customer inserts own org A ticket",
        ids.customerA,
        ids.orgA,
        ids.customerA,
      ),
      ticketInsert(
        "second customer inserts own org A ticket",
        ids.customerA2,
        ids.orgA,
        ids.customerA2,
      ),
      ticketInsert(
        "customer inserts own org B ticket",
        ids.customerB,
        ids.orgB,
        ids.customerB,
      ),
      ticketInsert(
        "dual-role customer inserts own org B ticket",
        ids.dual,
        ids.orgB,
        ids.dual,
      ),
      ticketInsert(
        "reinstated customer inserts own org A ticket",
        ids.reinstatedA,
        ids.orgA,
        ids.reinstatedA,
      ),
    ];
    await expectReturnedRows(
      allowedTickets.map((entry) => ({
        ...entry,
        expected: {
          id: entry.id,
          organization_id: entry.organizationId,
          customer_user_id: entry.customerUserId,
          status: "open",
          priority: "normal",
          version: 1,
        },
      })),
    );

    // Every denial below is preempted before RLS WITH CHECK by the existing
    // BEFORE INSERT trigger private.assign_ticket_number()
    // (drizzle/migrations/20261212220327_ticket_creation/migration.sql:99-110,
    // trigger :136-138), which raises 42501 for the same customer/active
    // predicate. These row attempts stay as end-to-end defense-in-depth; the
    // rewritten tickets_insert WITH CHECK itself is pinned against pg_policies
    // in the catalog test at the bottom of this file.
    await expectRejected([
      ticketInsert(
        "owner cannot insert ticket for a customer",
        ids.staffA,
        ids.orgA,
        ids.customerA,
      ),
      ticketInsert(
        "admin cannot insert ticket for a customer",
        ids.adminA,
        ids.orgA,
        ids.customerA,
      ),
      ticketInsert(
        "agent cannot insert ticket for a customer",
        ids.agentA,
        ids.orgA,
        ids.customerA,
      ),
      {
        ...ticketInsert(
          "customer cannot insert ticket for another customer",
          ids.customerA,
          ids.orgA,
          ids.customerA2,
        ),
        code: "42501",
      },
      {
        ...ticketInsert(
          "customer cannot insert ticket in another tenant",
          ids.customerA,
          ids.orgB,
          ids.customerB,
        ),
        code: "42501",
      },
      {
        ...ticketInsert(
          "customer B cannot insert into org A",
          ids.customerB,
          ids.orgA,
          ids.customerA,
        ),
        code: "42501",
      },
      {
        ...ticketInsert(
          "dual-role agent cannot insert as customer in org A",
          ids.dual,
          ids.orgA,
          ids.customerA,
        ),
        code: "42501",
      },
      {
        ...ticketInsert(
          "suspended customer RLS denies insert",
          ids.suspendedA,
          ids.orgA,
          ids.customerA,
        ),
        code: "42501",
      },
      {
        ...ticketInsert(
          "removed customer RLS denies insert",
          ids.removedA,
          ids.orgA,
          ids.customerA,
        ),
        code: "42501",
      },
      {
        ...ticketInsert(
          "suspended customer cannot be ticket customer",
          ids.suspendedA,
          ids.orgA,
          ids.suspendedA,
        ),
        code: "42501",
      },
      {
        ...ticketInsert(
          "removed customer cannot be ticket customer",
          ids.removedA,
          ids.orgA,
          ids.removedA,
        ),
        code: "42501",
      },
      {
        ...ticketInsert(
          "dual-role agent cannot be ticket customer in org A",
          ids.dual,
          ids.orgA,
          ids.dual,
        ),
        code: "42501",
      },
    ]);

    const ticketUpdate = (userId: string, ticketId: string, label: string) => ({
      label,
      userId,
      query: sql`update public.tickets
        set updated_at = now()
        where id = ${ticketId}
        returning id`,
    });

    await expectReturnedRows([
      {
        ...ticketUpdate(ids.staffA, ids.ticketA1, "owner updates org A ticket"),
        expected: { id: ids.ticketA1 },
      },
      {
        ...ticketUpdate(ids.adminA, ids.ticketA1, "admin updates org A ticket"),
        expected: { id: ids.ticketA1 },
      },
      {
        ...ticketUpdate(ids.agentA, ids.ticketA1, "agent updates org A ticket"),
        expected: { id: ids.ticketA1 },
      },
      {
        ...ticketUpdate(
          ids.staffA,
          ids.ticketAChanged,
          "owner updates changed-owner ticket",
        ),
        expected: { id: ids.ticketAChanged },
      },
      {
        ...ticketUpdate(
          ids.staffA,
          ids.ticketAReinst,
          "owner updates reinstated customer's ticket",
        ),
        expected: { id: ids.ticketAReinst },
      },
      {
        ...ticketUpdate(
          ids.customerA,
          ids.ticketA1,
          "customer updates own org A ticket",
        ),
        expected: { id: ids.ticketA1 },
      },
      {
        ...ticketUpdate(
          ids.customerA2,
          ids.ticketA2,
          "customer A2 updates own ticket",
        ),
        expected: { id: ids.ticketA2 },
      },
      {
        ...ticketUpdate(
          ids.customerA2,
          ids.ticketAChanged,
          "new owner updates changed-owner ticket",
        ),
        expected: { id: ids.ticketAChanged },
      },
      {
        ...ticketUpdate(
          ids.customerB,
          ids.ticketB1,
          "customer B updates own org B ticket",
        ),
        expected: { id: ids.ticketB1 },
      },
      {
        ...ticketUpdate(
          ids.dual,
          ids.ticketB2,
          "dual-role customer updates own org B ticket",
        ),
        expected: { id: ids.ticketB2 },
      },
      {
        ...ticketUpdate(
          ids.dual,
          ids.ticketA1,
          "dual-role agent updates org A ticket",
        ),
        expected: { id: ids.ticketA1 },
      },
      {
        ...ticketUpdate(
          ids.reinstatedA,
          ids.ticketAReinst,
          "reinstated customer updates own ticket",
        ),
        expected: { id: ids.ticketAReinst },
      },
      {
        ...ticketUpdate(
          ids.toggleA,
          ids.ticketAToggle,
          "active customer updates own ticket",
        ),
        expected: { id: ids.ticketAToggle },
      },
    ]);

    await expectNoRows([
      ticketUpdate(
        ids.customerA,
        ids.ticketA2,
        "customer cannot update another customer's ticket",
      ),
      ticketUpdate(
        ids.customerA,
        ids.ticketAChanged,
        "original owner cannot update changed-owner ticket",
      ),
      ticketUpdate(
        ids.customerA,
        ids.ticketB1,
        "customer cannot update another tenant's ticket",
      ),
      ticketUpdate(
        ids.customerA2,
        ids.ticketA1,
        "customer A2 cannot update customer A's ticket",
      ),
      ticketUpdate(
        ids.customerB,
        ids.ticketB2,
        "customer B cannot update dual-role customer's ticket",
      ),
      ticketUpdate(
        ids.staffB,
        ids.ticketA1,
        "org B owner cannot update org A ticket",
      ),
      ticketUpdate(
        ids.dual,
        ids.ticketB1,
        "dual-role customer cannot update org B ticket owned by another",
      ),
      ticketUpdate(
        ids.suspendedA,
        ids.ticketASusp,
        "suspended customer cannot update their ticket",
      ),
      ticketUpdate(
        ids.removedA,
        ids.ticketARem,
        "removed customer cannot update their ticket",
      ),
      ticketUpdate(
        ids.reinstatedA,
        ids.ticketA1,
        "reinstated customer cannot update another customer's ticket",
      ),
    ]);

    // tcktr_app has no column-level UPDATE grant on customer_user_id or
    // organization_id
    // (drizzle/migrations/20261217130000_ticket_org_update_grants/migration.sql:8-9),
    // so these ownership/tenant transfers fail with 42501 at the privilege
    // check before RLS WITH CHECK. Ownership columns are immutable for the app,
    // making this WITH CHECK escape unreachable at runtime; the rewritten
    // tickets_update USING/WITH CHECK predicates are pinned against pg_policies
    // in the catalog test at the bottom of this file.
    await expectRejected([
      {
        label: "customer cannot transfer ticket ownership",
        userId: ids.customerA,
        query: sql`update public.tickets
          set customer_user_id = ${ids.customerA2}
          where id = ${ids.ticketA1}
          returning id`,
        code: "42501",
      },
      {
        label: "staff cannot move ticket across tenants",
        userId: ids.staffA,
        query: sql`update public.tickets
          set organization_id = ${ids.orgB}
          where id = ${ids.ticketA1}
          returning id`,
        code: "42501",
      },
    ]);

    const ticketAfter = await postgres.query<{
      organization_id: string;
      customer_user_id: string;
    }>(
      "select organization_id, customer_user_id from public.tickets where id = $1",
      [ids.ticketA1],
    );
    expect(ticketAfter.rows).toEqual([
      { organization_id: ids.orgA, customer_user_id: ids.customerA },
    ]);
  });

  it("messages_insert enforces author identity, visible tickets and staff-only internal notes", async () => {
    const messageInsert = (
      label: string,
      userId: string,
      organizationId: string,
      ticketId: string,
      authorUserId: string,
      visibility: "public" | "internal",
    ) => {
      const id = run.uuid();
      return {
        label,
        userId,
        id,
        organizationId,
        ticketId,
        authorUserId,
        visibility,
        query: sql`insert into public.messages
            (id, organization_id, ticket_id, author_user_id, visibility, body)
          values (
            ${id},
            ${organizationId},
            ${ticketId},
            ${authorUserId},
            ${visibility},
            'write message'
          )
          returning id, organization_id, ticket_id, author_user_id, visibility`,
      };
    };

    const allowedMessages = [
      messageInsert(
        "owner posts public message in org A",
        ids.staffA,
        ids.orgA,
        ids.ticketA1,
        ids.staffA,
        "public",
      ),
      messageInsert(
        "admin posts internal note in org A",
        ids.adminA,
        ids.orgA,
        ids.ticketA1,
        ids.adminA,
        "internal",
      ),
      messageInsert(
        "agent posts internal note on changed-owner ticket",
        ids.agentA,
        ids.orgA,
        ids.ticketAChanged,
        ids.agentA,
        "internal",
      ),
      messageInsert(
        "owner posts internal note in org B",
        ids.staffB,
        ids.orgB,
        ids.ticketB1,
        ids.staffB,
        "internal",
      ),
      messageInsert(
        "customer posts public message on own ticket",
        ids.customerA,
        ids.orgA,
        ids.ticketA1,
        ids.customerA,
        "public",
      ),
      messageInsert(
        "new owner posts public message on changed-owner ticket",
        ids.customerA2,
        ids.orgA,
        ids.ticketAChanged,
        ids.customerA2,
        "public",
      ),
      messageInsert(
        "customer B posts public message on own org B ticket",
        ids.customerB,
        ids.orgB,
        ids.ticketB1,
        ids.customerB,
        "public",
      ),
      messageInsert(
        "dual-role staff posts public message in org A",
        ids.dual,
        ids.orgA,
        ids.ticketA1,
        ids.dual,
        "public",
      ),
      messageInsert(
        "dual-role staff posts internal note in org A",
        ids.dual,
        ids.orgA,
        ids.ticketA1,
        ids.dual,
        "internal",
      ),
      messageInsert(
        "dual-role customer posts public message on own org B ticket",
        ids.dual,
        ids.orgB,
        ids.ticketB2,
        ids.dual,
        "public",
      ),
      messageInsert(
        "reinstated customer posts public message on own ticket",
        ids.reinstatedA,
        ids.orgA,
        ids.ticketAReinst,
        ids.reinstatedA,
        "public",
      ),
    ];
    await expectReturnedRows(
      allowedMessages.map((entry) => ({
        ...entry,
        expected: {
          id: entry.id,
          organization_id: entry.organizationId,
          ticket_id: entry.ticketId,
          author_user_id: entry.authorUserId,
          visibility: entry.visibility,
        },
      })),
    );

    await expectRejected([
      messageInsert(
        "customer cannot post on another customer's ticket",
        ids.customerA,
        ids.orgA,
        ids.ticketA2,
        ids.customerA,
        "public",
      ),
      messageInsert(
        "original owner cannot post on changed-owner ticket",
        ids.customerA,
        ids.orgA,
        ids.ticketAChanged,
        ids.customerA,
        "public",
      ),
      messageInsert(
        "customer cannot post internal note",
        ids.customerA,
        ids.orgA,
        ids.ticketA1,
        ids.customerA,
        "internal",
      ),
      messageInsert(
        "customer cannot post across tenants",
        ids.customerA,
        ids.orgB,
        ids.ticketB1,
        ids.customerA,
        "public",
      ),
      messageInsert(
        "customer B cannot post on another customer's ticket",
        ids.customerB,
        ids.orgB,
        ids.ticketB2,
        ids.customerB,
        "public",
      ),
      messageInsert(
        "customer B cannot post internal note",
        ids.customerB,
        ids.orgB,
        ids.ticketB1,
        ids.customerB,
        "internal",
      ),
      messageInsert(
        "staff cannot forge another author",
        ids.staffA,
        ids.orgA,
        ids.ticketA1,
        ids.agentA,
        "public",
      ),
      messageInsert(
        "staff cannot post into another tenant",
        ids.staffA,
        ids.orgB,
        ids.ticketB1,
        ids.staffA,
        "internal",
      ),
      messageInsert(
        "org A agent cannot post into org B",
        ids.agentA,
        ids.orgB,
        ids.ticketB2,
        ids.agentA,
        "public",
      ),
      messageInsert(
        "dual-role customer cannot post internal note in org B",
        ids.dual,
        ids.orgB,
        ids.ticketB2,
        ids.dual,
        "internal",
      ),
      messageInsert(
        "dual-role customer cannot post on another org B ticket",
        ids.dual,
        ids.orgB,
        ids.ticketB1,
        ids.dual,
        "public",
      ),
      messageInsert(
        "suspended customer cannot post on own ticket",
        ids.suspendedA,
        ids.orgA,
        ids.ticketASusp,
        ids.suspendedA,
        "public",
      ),
      messageInsert(
        "removed customer cannot post on own ticket",
        ids.removedA,
        ids.orgA,
        ids.ticketARem,
        ids.removedA,
        "public",
      ),
      messageInsert(
        "reinstated customer cannot post internal note",
        ids.reinstatedA,
        ids.orgA,
        ids.ticketAReinst,
        ids.reinstatedA,
        "internal",
      ),
    ]);
  });

  it("message_attachments_insert enforces active tenant membership and pending reservation shape", async () => {
    const attachmentInsert = (
      label: string,
      userId: string,
      organizationId: string,
      uploadedBy: string,
    ) => {
      const id = run.uuid();
      return {
        label,
        userId,
        id,
        organizationId,
        uploadedBy,
        query: sql`insert into public.message_attachments
            (id, organization_id, uploaded_by, storage_path,
             original_filename, content_type, size_bytes, status)
          values (
            ${id},
            ${organizationId},
            ${uploadedBy},
            ${id},
            'write-probe.png',
            'image/png',
            10,
            'pending'
          )
          returning id, organization_id, uploaded_by, status, message_id`,
      };
    };

    const allowedAttachments = [
      attachmentInsert(
        "owner inserts pending attachment org A",
        ids.staffA,
        ids.orgA,
        ids.staffA,
      ),
      attachmentInsert(
        "admin inserts pending attachment org A",
        ids.adminA,
        ids.orgA,
        ids.adminA,
      ),
      attachmentInsert(
        "agent inserts pending attachment org A",
        ids.agentA,
        ids.orgA,
        ids.agentA,
      ),
      attachmentInsert(
        "customer inserts pending attachment org A",
        ids.customerA,
        ids.orgA,
        ids.customerA,
      ),
      attachmentInsert(
        "customer B inserts pending attachment org B",
        ids.customerB,
        ids.orgB,
        ids.customerB,
      ),
      attachmentInsert(
        "dual-role staff inserts pending attachment org A",
        ids.dual,
        ids.orgA,
        ids.dual,
      ),
      attachmentInsert(
        "dual-role customer inserts pending attachment org B",
        ids.dual,
        ids.orgB,
        ids.dual,
      ),
      attachmentInsert(
        "reinstated customer inserts pending attachment org A",
        ids.reinstatedA,
        ids.orgA,
        ids.reinstatedA,
      ),
    ];
    await expectReturnedRows(
      allowedAttachments.map((entry) => ({
        ...entry,
        expected: {
          id: entry.id,
          organization_id: entry.organizationId,
          uploaded_by: entry.uploadedBy,
          status: "pending",
          message_id: null,
        },
      })),
    );

    // Membership and cross-tenant denials below are genuine RLS WITH CHECK
    // rejections. The forged-uploader case is preempted before RLS by the
    // BEFORE INSERT lifecycle trigger
    // (drizzle/migrations/20261215170538_attachment_lifecycle/migration.sql:226-229),
    // which raises 42501 first. It remains an end-to-end defense-in-depth check;
    // the rewritten message_attachments_insert WITH CHECK itself is pinned
    // against pg_policies in the catalog test at the bottom of this file.
    await expectRejected([
      attachmentInsert(
        "suspended customer cannot reserve attachment",
        ids.suspendedA,
        ids.orgA,
        ids.suspendedA,
      ),
      attachmentInsert(
        "removed customer cannot reserve attachment",
        ids.removedA,
        ids.orgA,
        ids.removedA,
      ),
      attachmentInsert(
        "customer cannot reserve attachment in another tenant",
        ids.customerA,
        ids.orgB,
        ids.customerA,
      ),
      attachmentInsert(
        "customer B cannot reserve attachment in org A",
        ids.customerB,
        ids.orgA,
        ids.customerB,
      ),
      attachmentInsert(
        "reinstated customer cannot reserve attachment in org B",
        ids.reinstatedA,
        ids.orgB,
        ids.reinstatedA,
      ),
      attachmentInsert(
        "customer cannot forge another uploader",
        ids.customerA,
        ids.orgA,
        ids.customerA2,
      ),
    ]);

    // The lifecycle trigger / pending-shape constraint
    // (drizzle/migrations/20261215170538_attachment_lifecycle/migration.sql:185-191)
    // rejects non-pending rows with 23514 before RLS WITH CHECK; this assertion
    // is end-to-end only. The policy's own status='pending' and message_id IS
    // NULL clauses are pinned against pg_policies in the catalog test below.
    const shapeId = run.uuid();
    await expectRejected([
      {
        label: "non-pending status is rejected by pending-shape guard",
        userId: ids.customerA,
        query: sql`insert into public.message_attachments
            (id, organization_id, uploaded_by, storage_path,
             original_filename, content_type, size_bytes, status)
          values (
            ${shapeId},
            ${ids.orgA},
            ${ids.customerA},
            ${shapeId},
            'write-probe.png',
            'image/png',
            10,
            'available'
          )
          returning id`,
        code: "23514",
      },
    ]);
  });

  it("notifications_update enforces recipient/ticket visibility and WITH CHECK escapes", async () => {
    const readNotification = (
      userId: string,
      notificationId: string,
      label: string,
    ) => ({
      label,
      userId,
      query: sql`update public.notifications
        set read_at = now()
        where id = ${notificationId}
        returning id, (read_at is not null) as read`,
    });

    await expectReturnedRows([
      {
        ...readNotification(
          ids.customerA,
          ids.notifA1Customer,
          "customer marks own notification read",
        ),
        expected: { id: ids.notifA1Customer, read: true },
      },
      {
        ...readNotification(
          ids.customerB,
          ids.notifB1Customer,
          "customer B marks own notification read",
        ),
        expected: { id: ids.notifB1Customer, read: true },
      },
      {
        ...readNotification(
          ids.agentA,
          ids.notifA1Agent,
          "agent marks ticket notification read",
        ),
        expected: { id: ids.notifA1Agent, read: true },
      },
      {
        ...readNotification(
          ids.agentA,
          ids.notifANullAgent,
          "agent marks null-ticket notification read",
        ),
        expected: { id: ids.notifANullAgent, read: true },
      },
      {
        ...readNotification(
          ids.staffA,
          ids.notifA1Owner,
          "owner marks notification read",
        ),
        expected: { id: ids.notifA1Owner, read: true },
      },
      {
        ...readNotification(
          ids.adminA,
          ids.notifAAdmin,
          "admin marks notification read",
        ),
        expected: { id: ids.notifAAdmin, read: true },
      },
      {
        ...readNotification(
          ids.dual,
          ids.notifA1Dual,
          "dual-role staff marks org A notification read",
        ),
        expected: { id: ids.notifA1Dual, read: true },
      },
      {
        ...readNotification(
          ids.dual,
          ids.notifB2Dual,
          "dual-role customer marks own org B notification read",
        ),
        expected: { id: ids.notifB2Dual, read: true },
      },
      {
        ...readNotification(
          ids.reinstatedA,
          ids.notifAReinst,
          "reinstated customer marks own notification read",
        ),
        expected: { id: ids.notifAReinst, read: true },
      },
    ]);

    const denyNotification = (
      label: string,
      userId: string,
      notificationId: string,
    ) => ({
      label,
      userId,
      query: sql`update public.notifications
        set read_at = now()
        where id = ${notificationId}
        returning id`,
    });

    await expectNoRows([
      denyNotification(
        "recipient cannot update notification for unviewable ticket",
        ids.customerA,
        ids.notifA2Customer,
      ),
      denyNotification(
        "customer cannot update another recipient's notification",
        ids.customerA,
        ids.notifA1Agent,
      ),
      denyNotification(
        "customer cannot update cross-tenant notification",
        ids.customerA,
        ids.notifACrossCustomer,
      ),
      denyNotification(
        "owner cannot update agent notification",
        ids.staffA,
        ids.notifA1Agent,
      ),
      denyNotification(
        "admin cannot update owner notification",
        ids.adminA,
        ids.notifA1Owner,
      ),
      denyNotification(
        "agent cannot update owner notification",
        ids.agentA,
        ids.notifA1Owner,
      ),
      denyNotification(
        "org B owner cannot update org A notification",
        ids.staffB,
        ids.notifA1Owner,
      ),
      denyNotification(
        "suspended customer cannot update own notification",
        ids.suspendedA,
        ids.notifASuspended,
      ),
      denyNotification(
        "removed customer cannot update own notification",
        ids.removedA,
        ids.notifARemoved,
      ),
      denyNotification(
        "dual-role customer cannot update unviewable org B notification",
        ids.dual,
        ids.notifB1Dual,
      ),
      denyNotification(
        "reinstated customer cannot update another recipient's notification",
        ids.reinstatedA,
        ids.notifA1Owner,
      ),
    ]);

    await expectRejected([
      {
        label: "customer cannot change notification recipient",
        userId: ids.customerA,
        query: sql`update public.notifications
          set recipient_user_id = ${ids.adminA}
          where id = ${ids.notifA1Customer}
          returning id`,
        code: "42501",
      },
      {
        label: "customer cannot move notification to unviewable ticket",
        userId: ids.customerA,
        query: sql`update public.notifications
          set ticket_id = ${ids.ticketA2}
          where id = ${ids.notifA1Customer}
          returning id`,
        code: "42501",
      },
      {
        label: "owner cannot change notification recipient",
        userId: ids.staffA,
        query: sql`update public.notifications
          set recipient_user_id = ${ids.agentA}
          where id = ${ids.notifA1Owner}
          returning id`,
        code: "42501",
      },
      {
        label:
          "dual-role customer cannot move notification to unviewable ticket",
        userId: ids.dual,
        query: sql`update public.notifications
          set ticket_id = ${ids.ticketB1}
          where id = ${ids.notifB2Dual}
          returning id`,
        code: "42501",
      },
    ]);

    const notificationAfter = await postgres.query<{
      id: string;
      recipient_user_id: string;
      ticket_id: string | null;
    }>(
      `select id, recipient_user_id, ticket_id
         from public.notifications
        where id = any($1::uuid[])
        order by id`,
      [[ids.notifA1Customer, ids.notifA1Owner, ids.notifB2Dual]],
    );
    const byId = new Map(notificationAfter.rows.map((row) => [row.id, row]));
    expect(byId.get(ids.notifA1Customer)).toMatchObject({
      recipient_user_id: ids.customerA,
      ticket_id: ids.ticketA1,
    });
    expect(byId.get(ids.notifA1Owner)).toMatchObject({
      recipient_user_id: ids.staffA,
      ticket_id: ids.ticketA1,
    });
    expect(byId.get(ids.notifB2Dual)).toMatchObject({
      recipient_user_id: ids.dual,
      ticket_id: ids.ticketB2,
    });
  });
});

describe("unrewritten authenticated paths", () => {
  it("selects notifications through notifications_select_authenticated and can_read_notification", async () => {
    const visible = await asAuthenticated(ids.customerA, () =>
      postgres.query<{ id: string }>(
        "select id from public.notifications order by id",
      ),
    );
    expect(sorted(visible.rows.map((row) => row.id))).toEqual([
      ids.notifA1Customer,
    ]);

    const agentRows = await asAuthenticated(ids.agentA, () =>
      postgres.query<{ id: string }>(
        "select id from public.notifications order by id",
      ),
    );
    expect(sorted(agentRows.rows.map((row) => row.id))).toEqual(
      sorted([ids.notifA1Agent, ids.notifANullAgent]),
    );

    for (const userId of [ids.suspendedA, ids.removedA]) {
      const rows = await asAuthenticated(userId, () =>
        postgres.query<{ id: string }>(
          "select id from public.notifications order by id",
        ),
      );
      expect(rows.rows).toEqual([]);
    }

    const verdicts = await asAuthenticated(ids.customerA, () =>
      postgres.query<{ allowed: boolean }>(
        `select
           private.can_read_notification($1::uuid) as allowed`,
        [ids.notifA1Customer],
      ),
    );
    expect(verdicts.rows[0]?.allowed).toBe(true);

    const denied = await asAuthenticated(ids.customerA, () =>
      postgres.query<{ allowed: boolean }>(
        `select private.can_read_notification($1::uuid) as own_ticket,
                private.can_read_notification($2::uuid) as other_ticket,
                private.can_read_notification($3::uuid) as cross_tenant`,
        [ids.notifA1Customer, ids.notifA2Customer, ids.notifACrossCustomer],
      ),
    );
    expect(denied.rows[0]).toEqual({
      own_ticket: true,
      other_ticket: false,
      cross_tenant: false,
    });

    const suspendedVerdict = await asAuthenticated(ids.suspendedA, () =>
      postgres.query<{ allowed: boolean }>(
        "select private.can_read_notification($1::uuid) as allowed",
        [ids.notifASuspended],
      ),
    );
    expect(suspendedVerdict.rows[0]?.allowed).toBe(false);
  });

  it("keeps attachment storage helpers and the storage.objects policy executable for authenticated", async () => {
    const customerVerdicts = await asAuthenticated(ids.customerA, () =>
      postgres.query<{
        public_a: boolean;
        internal_a: boolean;
        public_b: boolean;
        upload_own: boolean;
        upload_other: boolean;
      }>(
        `select
           private.can_access_attachment($1::text) as public_a,
           private.can_access_attachment($2::text) as internal_a,
           private.can_access_attachment($3::text) as public_b,
           private.can_upload_attachment($4::text, 10::bigint, 'image/png') as upload_own,
           private.can_upload_attachment($5::text, 10::bigint, 'image/png') as upload_other`,
        [
          ids.attachmentA1Public,
          ids.attachmentA1Internal,
          ids.attachmentB1Public,
          ids.attachmentAPending,
          ids.attachmentBPending,
        ],
      ),
    );
    expect(customerVerdicts.rows[0]).toEqual({
      public_a: true,
      internal_a: false,
      public_b: false,
      upload_own: true,
      upload_other: false,
    });

    const agentVerdicts = await asAuthenticated(ids.agentA, () =>
      postgres.query<{ public_a: boolean; internal_a: boolean }>(
        `select
           private.can_access_attachment($1::text) as public_a,
           private.can_access_attachment($2::text) as internal_a`,
        [ids.attachmentA1Public, ids.attachmentA1Internal],
      ),
    );
    expect(agentVerdicts.rows[0]).toEqual({
      public_a: true,
      internal_a: true,
    });

    const storageNames = [
      ids.attachmentA1Public,
      ids.attachmentA1Internal,
      ids.attachmentB1Public,
    ];
    const customerStorageRows = await asAuthenticated(ids.customerA, () =>
      postgres.query<{ name: string }>(
        `select name from storage.objects
          where bucket_id = 'attachments' and name = any($1::text[])`,
        [storageNames],
      ),
    );
    expect(sorted(customerStorageRows.rows.map((row) => row.name))).toEqual([
      ids.attachmentA1Public,
    ]);

    const agentStorageRows = await asAuthenticated(ids.agentA, () =>
      postgres.query<{ name: string }>(
        `select name from storage.objects
          where bucket_id = 'attachments' and name = any($1::text[])`,
        [storageNames],
      ),
    );
    expect(sorted(agentStorageRows.rows.map((row) => row.name))).toEqual(
      sorted([ids.attachmentA1Public, ids.attachmentA1Internal]),
    );
  });

  it("denies authenticated execute on the new tcktr_app-only helpers", async () => {
    await expect(
      asAuthenticated(ids.staffA, () =>
        postgres.query("select * from private.my_active_staff_org_ids()"),
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asAuthenticated(ids.staffA, () =>
        postgres.query("select * from private.my_customer_ticket_ids()"),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });
});

describe("rewritten helper and policy catalog properties", () => {
  it("keeps the four new helpers STABLE SECURITY DEFINER postgres-owned with pinned search_path, no args and tcktr_app-only EXECUTE", async () => {
    const helperNames = [
      "my_active_admin_or_owner_org_ids",
      "my_active_customer_org_ids",
      "my_active_staff_org_ids",
      "my_customer_ticket_ids",
    ];
    const functions = await postgres.query<{
      name: string;
      args: string;
      result: string;
      volatility: string;
      definer: boolean;
      config: string[] | null;
      owner: string;
    }>(
      `select p.proname as name,
              pg_get_function_identity_arguments(p.oid) as args,
              pg_get_function_result(p.oid) as result,
              p.provolatile as volatility,
              p.prosecdef as definer,
              p.proconfig as config,
              p.proowner::regrole::text as owner
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private' and p.proname = any($1::text[])
        order by p.proname`,
      [helperNames],
    );
    expect(functions.rows.map((row) => row.name)).toEqual(helperNames);
    for (const fn of functions.rows) {
      expect(fn.args).toBe("");
      expect(fn.result).toBe("SETOF uuid");
      expect(fn.volatility).toBe("s");
      expect(fn.definer).toBe(true);
      expect(fn.owner).toBe("postgres");
      expect(fn.config).toEqual(['search_path=""']);
    }

    const grants = await postgres.query<{
      name: string;
      grantee: string;
      privilege: string;
    }>(
      `select p.proname as name,
              coalesce(r.rolname, 'PUBLIC') as grantee,
              a.privilege_type as privilege
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
         cross join lateral aclexplode(p.proacl) a
         left join pg_roles r on r.oid = a.grantee
        where n.nspname = 'private' and p.proname = any($1::text[])
        order by 1, 2, 3`,
      [helperNames],
    );
    expect(grants.rows).toEqual(
      helperNames.flatMap((name) => [
        { name, grantee: "postgres", privilege: "EXECUTE" },
        { name, grantee: "tcktr_app", privilege: "EXECUTE" },
      ]),
    );

    expect(grants.rows.some((row) => row.grantee === "PUBLIC")).toBe(false);

    for (const name of helperNames) {
      for (const role of [
        "authenticated",
        "anon",
        "service_role",
        "tcktr_login",
      ]) {
        const allowed = await postgres.query<{ allowed: boolean }>(
          "select has_function_privilege($1, $2, 'EXECUTE') as allowed",
          [role, `private.${name}()`],
        );
        expect(allowed.rows[0]?.allowed, `${role} ${name}`).toBe(false);
      }
      const appAllowed = await postgres.query<{ allowed: boolean }>(
        "select has_function_privilege('tcktr_app', $1, 'EXECUTE') as allowed",
        [`private.${name}()`],
      );
      expect(appAllowed.rows[0]?.allowed).toBe(true);
    }
  });

  it("applies the 19 rewritten public policies only to tcktr_app and leaves the authenticated policy on authenticated", async () => {
    const rewrittenPolicies = [
      "profiles_select",
      "organizations_select",
      "organizations_update",
      "organization_slugs_select",
      "memberships_select",
      "memberships_update",
      "invitations_select",
      "invitations_insert",
      "invitations_update",
      "tickets_select",
      "tickets_insert",
      "tickets_update",
      "messages_select",
      "messages_insert",
      "message_attachments_select",
      "message_attachments_insert",
      "audit_events_select",
      "notifications_select",
      "notifications_update",
    ];
    const policies = await postgres.query<{
      name: string;
      roles: string;
    }>(
      `select policyname as name, roles::text as roles
         from pg_policies
        where schemaname = 'public' and policyname = any($1::text[])
        order by policyname`,
      [rewrittenPolicies],
    );
    expect(policies.rows.map((row) => row.name)).toEqual(
      sorted(rewrittenPolicies),
    );
    for (const policy of policies.rows) {
      expect(policy.roles, policy.name).toBe("{tcktr_app}");
    }

    const authenticatedPolicy = await postgres.query<{
      name: string;
      roles: string;
    }>(
      `select policyname as name, roles::text as roles
         from pg_policies
        where schemaname = 'public'
          and tablename = 'notifications'
          and policyname = 'notifications_select_authenticated'`,
    );
    expect(authenticatedPolicy.rows).toEqual([
      { name: "notifications_select_authenticated", roles: "{authenticated}" },
    ]);

    const storagePolicies = await postgres.query<{
      name: string;
      roles: string;
    }>(
      `select policyname as name, roles::text as roles
         from pg_policies
        where schemaname = 'storage' and tablename = 'objects'
        order by policyname`,
    );
    expect(storagePolicies.rows).toEqual([
      { name: "storage_attachments_insert", roles: "{authenticated}" },
      { name: "storage_attachments_select", roles: "{authenticated}" },
    ]);
  });

  it("pins every rewritten policy expression to non-trivial helper predicates and exact write-policy clauses", async () => {
    type PolicyExpectation = {
      table: string;
      cmd: "SELECT" | "INSERT" | "UPDATE";
      using: string[];
      withCheck: string[];
      sameUsingAndCheck?: boolean;
      absent?: string[];
    };
    const adminHelper = [
      "organization_id IN ( SELECT my_active_admin_or_owner_org_ids.",
      "FROM private.my_active_admin_or_owner_org_ids()",
    ];
    const policyExpectations: Record<string, PolicyExpectation> = {
      profiles_select: {
        table: "profiles",
        cmd: "SELECT",
        using: [
          "id = ( SELECT private.current_user_id()",
          "FROM private.my_active_staff_org_ids()",
          "FROM private.my_active_customer_org_ids()",
          "msg.visibility = 'public'::text",
          "ae.event_type = 'ticket.status_changed'::text",
        ],
        withCheck: [],
      },
      organizations_select: {
        table: "organizations",
        cmd: "SELECT",
        using: [
          "id IN ( SELECT my_active_staff_org_ids.",
          "FROM private.my_active_staff_org_ids()",
          "id IN ( SELECT my_active_customer_org_ids.",
          "FROM private.my_active_customer_org_ids()",
        ],
        withCheck: [],
      },
      organizations_update: {
        table: "organizations",
        cmd: "UPDATE",
        using: [
          "id IN ( SELECT my_active_admin_or_owner_org_ids.",
          "FROM private.my_active_admin_or_owner_org_ids()",
        ],
        withCheck: [
          "id IN ( SELECT my_active_admin_or_owner_org_ids.",
          "FROM private.my_active_admin_or_owner_org_ids()",
        ],
        sameUsingAndCheck: true,
      },
      organization_slugs_select: {
        table: "organization_slugs",
        cmd: "SELECT",
        using: [
          "organization_id IN ( SELECT my_active_staff_org_ids.",
          "FROM private.my_active_staff_org_ids()",
          "organization_id IN ( SELECT my_active_customer_org_ids.",
          "FROM private.my_active_customer_org_ids()",
        ],
        withCheck: [],
      },
      memberships_select: {
        table: "memberships",
        cmd: "SELECT",
        using: [
          "user_id = ( SELECT private.current_user_id()",
          "FROM private.my_active_staff_org_ids()",
        ],
        withCheck: [],
      },
      memberships_update: {
        table: "memberships",
        cmd: "UPDATE",
        using: adminHelper,
        withCheck: adminHelper,
        sameUsingAndCheck: true,
      },
      invitations_select: {
        table: "invitations",
        cmd: "SELECT",
        using: adminHelper,
        withCheck: [],
      },
      invitations_insert: {
        table: "invitations",
        cmd: "INSERT",
        using: [],
        withCheck: [
          ...adminHelper,
          "invited_by = ( SELECT private.current_user_id()",
        ],
      },
      invitations_update: {
        table: "invitations",
        cmd: "UPDATE",
        using: adminHelper,
        withCheck: adminHelper,
        sameUsingAndCheck: true,
      },
      tickets_select: {
        table: "tickets",
        cmd: "SELECT",
        using: [
          "organization_id IN ( SELECT my_active_staff_org_ids.",
          "FROM private.my_active_staff_org_ids()",
          "customer_user_id = ( SELECT private.current_user_id()",
          "organization_id IN ( SELECT my_active_customer_org_ids.",
          "FROM private.my_active_customer_org_ids()",
        ],
        withCheck: [],
      },
      tickets_insert: {
        table: "tickets",
        cmd: "INSERT",
        using: [],
        withCheck: [
          "customer_user_id = ( SELECT private.current_user_id()",
          "organization_id IN ( SELECT my_active_customer_org_ids.",
          "FROM private.my_active_customer_org_ids()",
        ],
        absent: ["my_active_staff_org_ids", "my_customer_ticket_ids"],
      },
      tickets_update: {
        table: "tickets",
        cmd: "UPDATE",
        using: [
          "organization_id IN ( SELECT my_active_staff_org_ids.",
          "FROM private.my_active_staff_org_ids()",
          "customer_user_id = ( SELECT private.current_user_id()",
          "organization_id IN ( SELECT my_active_customer_org_ids.",
          "FROM private.my_active_customer_org_ids()",
        ],
        withCheck: [
          "organization_id IN ( SELECT my_active_staff_org_ids.",
          "FROM private.my_active_staff_org_ids()",
          "customer_user_id = ( SELECT private.current_user_id()",
          "organization_id IN ( SELECT my_active_customer_org_ids.",
          "FROM private.my_active_customer_org_ids()",
        ],
        sameUsingAndCheck: true,
      },
      messages_select: {
        table: "messages",
        cmd: "SELECT",
        using: [
          "visibility = 'public'::text",
          "FROM private.my_active_staff_org_ids()",
          "FROM private.my_customer_ticket_ids()",
          "visibility = 'internal'::text",
        ],
        withCheck: [],
      },
      messages_insert: {
        table: "messages",
        cmd: "INSERT",
        using: [],
        withCheck: [
          "author_user_id = ( SELECT private.current_user_id()",
          "organization_id IN ( SELECT my_active_staff_org_ids.",
          "FROM private.my_active_staff_org_ids()",
          "ticket_id IN ( SELECT my_customer_ticket_ids.",
          "FROM private.my_customer_ticket_ids()",
          "visibility = 'public'::text",
        ],
      },
      message_attachments_select: {
        table: "message_attachments",
        cmd: "SELECT",
        using: [
          "uploaded_by = ( SELECT private.current_user_id()",
          "status = ANY (ARRAY['pending'::text, 'expired'::text, 'reclaimed'::text])",
          "status = 'available'::text",
          "m.visibility = 'internal'::text",
          "FROM private.my_active_staff_org_ids()",
          "FROM private.my_customer_ticket_ids()",
        ],
        withCheck: [],
      },
      message_attachments_insert: {
        table: "message_attachments",
        cmd: "INSERT",
        using: [],
        withCheck: [
          "uploaded_by = ( SELECT private.current_user_id()",
          "status = 'pending'::text",
          "message_id IS NULL",
          "organization_id IN ( SELECT my_active_staff_org_ids.",
          "FROM private.my_active_staff_org_ids()",
          "organization_id IN ( SELECT my_active_customer_org_ids.",
          "FROM private.my_active_customer_org_ids()",
        ],
      },
      audit_events_select: {
        table: "audit_events",
        cmd: "SELECT",
        using: [
          "ticket_id IS NOT NULL",
          "ticket_id IS NULL",
          "event_type = ANY (ARRAY['ticket.created'::text, 'ticket.status_changed'::text])",
          "FROM private.my_active_admin_or_owner_org_ids()",
          "FROM private.my_active_staff_org_ids()",
          "FROM private.my_customer_ticket_ids()",
        ],
        withCheck: [],
      },
      notifications_select: {
        table: "notifications",
        cmd: "SELECT",
        using: [
          "recipient_user_id = ( SELECT private.current_user_id()",
          "FROM private.my_active_staff_org_ids()",
          "FROM private.my_active_customer_org_ids()",
          "ticket_id IS NULL",
          "FROM private.my_customer_ticket_ids()",
        ],
        withCheck: [],
      },
      notifications_update: {
        table: "notifications",
        cmd: "UPDATE",
        using: [
          "recipient_user_id = ( SELECT private.current_user_id()",
          "FROM private.my_active_staff_org_ids()",
          "FROM private.my_active_customer_org_ids()",
          "ticket_id IS NULL",
          "FROM private.my_customer_ticket_ids()",
        ],
        withCheck: [
          "recipient_user_id = ( SELECT private.current_user_id()",
          "FROM private.my_active_staff_org_ids()",
          "FROM private.my_active_customer_org_ids()",
          "ticket_id IS NULL",
          "FROM private.my_customer_ticket_ids()",
        ],
        sameUsingAndCheck: true,
      },
    };

    const names = Object.keys(policyExpectations).sort();
    const policies = await postgres.query<{
      table: string;
      name: string;
      cmd: string;
      roles: string;
      qual: string | null;
      with_check: string | null;
    }>(
      `select tablename as table,
              policyname as name,
              cmd,
              roles::text as roles,
              qual,
              with_check
         from pg_policies
        where schemaname = 'public' and policyname = any($1::text[])
        order by policyname`,
      [names],
    );
    expect(policies.rows.map((row) => row.name)).toEqual(names);
    const normalize = (expr: string | null) =>
      (expr ?? "").replace(/\s+/g, " ").trim();

    for (const row of policies.rows) {
      const expected = policyExpectations[row.name];
      expect(expected, row.name).toBeDefined();
      if (!expected) continue;
      expect(row.table, row.name).toBe(expected.table);
      expect(row.cmd, row.name).toBe(expected.cmd);
      expect(row.roles, row.name).toBe("{tcktr_app}");

      const qual = normalize(row.qual);
      const withCheck = normalize(row.with_check);
      const assertPredicate = (
        label: string,
        expr: string,
        fragments: string[],
      ) => {
        if (fragments.length === 0) {
          expect(expr, label).toBe("");
          return;
        }
        expect(expr, label).not.toBe("");
        expect(expr, label).not.toBe("true");
        expect(expr, label).not.toBe("(true)");
        expect(expr, label).not.toBe("false");
        for (const fragment of fragments) {
          expect(expr, `${label} contains ${fragment}`).toContain(fragment);
        }
        for (const fragment of expected.absent ?? []) {
          expect(expr, `${label} omits ${fragment}`).not.toContain(fragment);
        }
      };

      assertPredicate(`${row.name}.qual`, qual, expected.using);
      assertPredicate(`${row.name}.with_check`, withCheck, expected.withCheck);
      if (expected.sameUsingAndCheck) {
        expect(withCheck, row.name).toBe(qual);
      }
    }
  });
});
