import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../../lib/db/with-user-transaction";
import { requiredEnv } from "../../../tests/support/env";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import { CUSTOMER_VISIBLE_TICKET_EVENTS } from "../domain";

// S-10 adds no policy: this file is an honest coverage guard over the existing
// audit_events_select, messages_select and profiles_select policies, plus the
// authenticated role's lack of a table grant.

const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
const run = createIntegrationRun("audit-rls");
let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

const ids = {
  owner: run.uuid(),
  admin: run.uuid(),
  agent: run.uuid(),
  customerA: run.uuid(),
  customerB: run.uuid(),
  suspendedAdmin: run.uuid(),
  removedAgent: run.uuid(),
  outsider: run.uuid(),
  deletedAgent: run.uuid(),
  ownerB: run.uuid(),
  customerOther: run.uuid(),
  orgA: run.uuid(),
  orgB: run.uuid(),
  ticketA: run.uuid(),
  ticketB: run.uuid(),
  ticketOther: run.uuid(),
  messagePublicA: run.uuid(),
  messageInternalA: run.uuid(),
  messagePublicB: run.uuid(),
  messagePublicOther: run.uuid(),
  auditTicketCreatedA: run.uuid(),
  auditStatusA: run.uuid(),
  auditAssignedA: run.uuid(),
  auditUnassignedA: run.uuid(),
  auditPriorityA: run.uuid(),
  auditTicketCreatedB: run.uuid(),
  auditOrgA: run.uuid(),
  auditTicketOther: run.uuid(),
  auditOrgB: run.uuid(),
};

const slugA = run.slug("audit-rls-a");
const slugB = run.slug("audit-rls-b");

const ticketAEvents = [
  ids.auditTicketCreatedA,
  ids.auditStatusA,
  ids.auditAssignedA,
  ids.auditUnassignedA,
  ids.auditPriorityA,
];

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  for (const profileId of [
    ids.owner,
    ids.admin,
    ids.agent,
    ids.customerA,
    ids.customerB,
    ids.suspendedAdmin,
    ids.removedAgent,
    ids.outsider,
    ids.deletedAgent,
    ids.ownerB,
    ids.customerOther,
  ]) {
    run.trackProfile(profileId);
  }
  for (const organizationId of [ids.orgA, ids.orgB]) {
    run.trackOrganization(organizationId);
  }
  for (const ticketId of [ids.ticketA, ids.ticketB, ids.ticketOther]) {
    run.track("tickets", ticketId);
  }
  for (const messageId of [
    ids.messagePublicA,
    ids.messageInternalA,
    ids.messagePublicB,
    ids.messagePublicOther,
  ]) {
    run.track("messages", messageId);
  }
  for (const auditId of [
    ...ticketAEvents,
    ids.auditTicketCreatedB,
    ids.auditOrgA,
    ids.auditTicketOther,
    ids.auditOrgB,
  ]) {
    run.track("audit_events", auditId);
  }
  run.track("organization_slugs", slugA);
  run.track("organization_slugs", slugB);

  await postgres.query(
    `insert into public.profiles (id, display_name, is_deleted) values
       ($1, 'RLS Audit Owner', false),
       ($2, 'RLS Audit Admin', false),
       ($3, 'RLS Audit Agent', false),
       ($4, 'RLS Audit Customer A', false),
       ($5, 'RLS Audit Customer B', false),
       ($6, 'RLS Audit Suspended Admin', false),
       ($7, 'RLS Audit Removed Agent', false),
       ($8, 'RLS Audit Outsider', false),
       ($9, 'Deleted User', true),
       ($10, 'RLS Audit Owner B', false),
       ($11, 'RLS Audit Customer Other', false)`,
    [
      ids.owner,
      ids.admin,
      ids.agent,
      ids.customerA,
      ids.customerB,
      ids.suspendedAdmin,
      ids.removedAgent,
      ids.outsider,
      ids.deletedAgent,
      ids.ownerB,
      ids.customerOther,
    ],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'RLS Audit Org A', $3),
       ($2, 'RLS Audit Org B', $4)`,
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
       ($1, $10, 'agent', 'active'),
       ($2, $11, 'owner', 'active'),
       ($2, $12, 'customer', 'active')`,
    [
      ids.orgA,
      ids.orgB,
      ids.owner,
      ids.admin,
      ids.agent,
      ids.customerA,
      ids.customerB,
      ids.suspendedAdmin,
      ids.removedAgent,
      ids.deletedAgent,
      ids.ownerB,
      ids.customerOther,
    ],
  );
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, assignee_user_id, subject, status)
     values
       ($1, $4, 1, $6, $7, 'RLS audit ticket A', 'open'),
       ($2, $4, 2, $8, $7, 'RLS audit ticket B', 'open'),
       ($3, $5, 1, $9, null, 'RLS audit ticket other', 'open')`,
    [
      ids.ticketA,
      ids.ticketB,
      ids.ticketOther,
      ids.orgA,
      ids.orgB,
      ids.customerA,
      ids.agent,
      ids.customerB,
      ids.customerOther,
    ],
  );
  await postgres.query(
    `insert into public.messages
       (id, organization_id, ticket_id, author_user_id, visibility, body, created_at)
     values
       ($1, $5, $6, $8, 'public', 'Public on A', '2026-12-05T10:00:00Z'),
       ($2, $5, $6, $8, 'internal', 'Internal on A', '2026-12-05T10:00:01Z'),
       ($3, $5, $7, $8, 'public', 'Public on B', '2026-12-05T10:00:02Z'),
       ($4, $9, $10, $11, 'public', 'Public on other', '2026-12-05T10:00:03Z')`,
    [
      ids.messagePublicA,
      ids.messageInternalA,
      ids.messagePublicB,
      ids.messagePublicOther,
      ids.orgA,
      ids.ticketA,
      ids.ticketB,
      ids.agent,
      ids.orgB,
      ids.ticketOther,
      ids.customerOther,
    ],
  );

  const ticketEvent = async (
    id: string,
    ticketId: string,
    actor: string,
    eventType: string,
    payload: string,
  ) => {
    await postgres.query(
      `insert into public.audit_events
         (id, organization_id, ticket_id, actor_user_id, actor_type,
          entity_type, entity_id, event_type, payload)
       values ($1, $2, $3, $4, 'user', 'ticket', $3, $5, $6::jsonb)`,
      [id, ids.orgA, ticketId, actor, eventType, payload],
    );
  };
  await ticketEvent(
    ids.auditTicketCreatedA,
    ids.ticketA,
    ids.customerA,
    "ticket.created",
    '{"number":1,"status":"open"}',
  );
  await ticketEvent(
    ids.auditStatusA,
    ids.ticketA,
    ids.agent,
    "ticket.status_changed",
    '{"from_status":"open","to_status":"in_progress"}',
  );
  await ticketEvent(
    ids.auditAssignedA,
    ids.ticketA,
    ids.agent,
    "ticket.assigned",
    `{"from_assignee_user_id":null,"to_assignee_user_id":"${ids.agent}"}`,
  );
  await ticketEvent(
    ids.auditUnassignedA,
    ids.ticketA,
    ids.agent,
    "ticket.unassigned",
    `{"from_assignee_user_id":"${ids.agent}","to_assignee_user_id":null}`,
  );
  await ticketEvent(
    ids.auditPriorityA,
    ids.ticketA,
    ids.agent,
    "ticket.priority_changed",
    '{"from_priority":"normal","to_priority":"high"}',
  );
  await ticketEvent(
    ids.auditTicketCreatedB,
    ids.ticketB,
    ids.customerB,
    "ticket.created",
    '{"number":2,"status":"open"}',
  );
  await postgres.query(
    `insert into public.audit_events
       (id, organization_id, ticket_id, actor_user_id, actor_type,
        entity_type, entity_id, event_type, payload)
     values
       ($1, $2, null, $3, 'user', 'membership', $4, 'membership.suspended', '{"displayName":"Member"}'),
       ($5, $6, $7, $8, 'user', 'ticket', $7, 'ticket.created', '{"number":1,"status":"open"}'),
       ($9, $6, null, $10, 'user', 'membership', $11, 'membership.removed', '{"displayName":"Member B"}')`,
    [
      ids.auditOrgA,
      ids.orgA,
      ids.admin,
      run.uuid(),
      ids.auditTicketOther,
      ids.orgB,
      ids.ticketOther,
      ids.customerOther,
      ids.auditOrgB,
      ids.ownerB,
      run.uuid(),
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

async function auditIdsFor(userId: string): Promise<string[]> {
  const rows = await withUserTransaction(claimsFor(userId), (tx) =>
    tx.execute<{ id: string }>(
      sql`select id from public.audit_events`,
      "objects",
    ),
  );
  return rows.map((row) => row.id);
}

describe("audit_events_select", () => {
  it("admits exactly the customer allowlist on the customer's own ticket", async () => {
    const rows = await withUserTransaction(claimsFor(ids.customerA), (tx) =>
      tx.execute<{ id: string; event_type: string }>(
        sql`select id, event_type from public.audit_events where ticket_id = ${ids.ticketA}`,
        "objects",
      ),
    );

    expect(new Set(rows.map((row) => row.event_type))).toEqual(
      new Set(CUSTOMER_VISIBLE_TICKET_EVENTS),
    );
    expect(rows.map((row) => row.id).sort()).toEqual(
      [ids.auditTicketCreatedA, ids.auditStatusA].sort(),
    );
    expect(rows.map((row) => row.id)).not.toContain(ids.auditAssignedA);
    expect(rows.map((row) => row.id)).not.toContain(ids.auditUnassignedA);
    expect(rows.map((row) => row.id)).not.toContain(ids.auditPriorityA);
  });

  it("hides another customer's ticket, the org log and another tenant from a customer", async () => {
    const visible = await auditIdsFor(ids.customerA);
    expect(visible.sort()).toEqual(
      [ids.auditTicketCreatedA, ids.auditStatusA].sort(),
    );
    expect(visible).not.toContain(ids.auditTicketCreatedB);
    expect(visible).not.toContain(ids.auditOrgA);
    expect(visible).not.toContain(ids.auditTicketOther);
    expect(visible).not.toContain(ids.auditOrgB);

    const otherCustomer = await auditIdsFor(ids.customerB);
    expect(otherCustomer).toEqual([ids.auditTicketCreatedB]);
  });

  it.each(["owner", "admin", "agent"] as const)(
    "shows every ticket event to an active %s",
    async (role) => {
      const visible = await auditIdsFor(ids[role]);
      for (const id of ticketAEvents) {
        expect(visible).toContain(id);
      }
      expect(visible).toContain(ids.auditTicketCreatedB);
      if (role === "agent") {
        expect(visible).not.toContain(ids.auditOrgA);
      }
      expect(visible).not.toContain(ids.auditTicketOther);
    },
  );

  it("shows the organisation log only to owners and admins", async () => {
    for (const allowed of [ids.owner, ids.admin]) {
      expect(await auditIdsFor(allowed)).toContain(ids.auditOrgA);
    }
    expect(await auditIdsFor(ids.agent)).not.toContain(ids.auditOrgA);
    expect(await auditIdsFor(ids.customerA)).not.toContain(ids.auditOrgA);
    expect(await auditIdsFor(ids.ownerB)).not.toContain(ids.auditOrgA);
    expect(await auditIdsFor(ids.ownerB)).toContain(ids.auditOrgB);
    expect(await auditIdsFor(ids.owner)).not.toContain(ids.auditOrgB);
  });

  it.each(["outsider", "suspendedAdmin", "removedAgent"] as const)(
    "shows nothing to a %s",
    async (key) => {
      expect(await auditIdsFor(ids[key])).toEqual([]);
      const messages = await withUserTransaction(claimsFor(ids[key]), (tx) =>
        tx.execute<{ id: string }>(
          sql`select id from public.messages`,
          "objects",
        ),
      );
      expect(messages).toEqual([]);
    },
  );
});

describe("messages_select", () => {
  it("shows a customer only public messages on their own ticket", async () => {
    const rows = await withUserTransaction(claimsFor(ids.customerA), (tx) =>
      tx.execute<{ id: string; visibility: string }>(
        sql`select id, visibility from public.messages where ticket_id = ${ids.ticketA}`,
        "objects",
      ),
    );
    expect(rows).toEqual([{ id: ids.messagePublicA, visibility: "public" }]);
  });

  it("shows staff public replies and internal notes in their organisation", async () => {
    const rows = await withUserTransaction(claimsFor(ids.agent), (tx) =>
      tx.execute<{ id: string }>(
        sql`select id from public.messages where ticket_id = ${ids.ticketA}`,
        "objects",
      ),
    );
    expect(rows.map((row) => row.id).sort()).toEqual(
      [ids.messagePublicA, ids.messageInternalA].sort(),
    );
  });
});

describe("authenticated role", () => {
  it("has no table grant on audit_events", async () => {
    const privilege = await postgres.query<{ granted: boolean }>(
      "select has_table_privilege('authenticated', 'public.audit_events', 'select') as granted",
    );
    expect(privilege.rows[0].granted).toBe(false);

    await postgres.query("begin");
    try {
      await postgres.query("set local role authenticated");
      await expect(
        postgres.query("select id from public.audit_events limit 1"),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await postgres.query("rollback");
    }
  });
});
