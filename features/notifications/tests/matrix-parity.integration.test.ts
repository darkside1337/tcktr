import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../../lib/db/with-user-transaction";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import {
  resolveRecipients,
  type NotificationAudience,
  type NotificationKind,
} from "../domain";

// SPEC §13 has two owners: MATRIX in the TS domain and the case list inside
// P-4. This asserts every row of the TS matrix against the rows P-4 actually
// inserts for the same seeded audience (S-07 parity precedent).

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("notification-parity");

const ids = {
  owner: run.uuid(),
  admin: run.uuid(),
  agent: run.uuid(),
  agentB: run.uuid(),
  suspended: run.uuid(),
  customer: run.uuid(),
  customerB: run.uuid(),
  suspendedCustomer: run.uuid(),
  org: run.uuid(),
} as const;

const profileIds = [
  ids.owner,
  ids.admin,
  ids.agent,
  ids.agentB,
  ids.suspended,
  ids.customer,
  ids.customerB,
  ids.suspendedCustomer,
];

run.trackOrganization(ids.org);
for (const profileId of profileIds) {
  run.trackProfile(profileId);
}

type Scenario = {
  name: string;
  kind: NotificationKind;
  customer: string;
  assignee: string | null;
  actor: string;
};

const scenarios: Scenario[] = [
  {
    name: "assignment to another staff member",
    kind: "ticket.assigned",
    customer: ids.customer,
    assignee: ids.agent,
    actor: ids.admin,
  },
  {
    name: "self-assignment",
    kind: "ticket.assigned",
    customer: ids.customer,
    assignee: ids.admin,
    actor: ids.admin,
  },
  {
    name: "assignment to a suspended member",
    kind: "ticket.assigned",
    customer: ids.customer,
    assignee: ids.suspended,
    actor: ids.admin,
  },
  {
    name: "status change with a customer and an assignee",
    kind: "ticket.status_changed",
    customer: ids.customer,
    assignee: ids.agent,
    actor: ids.owner,
  },
  {
    name: "status change where the assignee is the actor",
    kind: "ticket.status_changed",
    customer: ids.customer,
    assignee: ids.owner,
    actor: ids.owner,
  },
  {
    name: "status change with a suspended customer",
    kind: "ticket.status_changed",
    customer: ids.suspendedCustomer,
    assignee: ids.agent,
    actor: ids.owner,
  },
  {
    name: "customer reply on an assigned ticket",
    kind: "ticket.reply_public_customer",
    customer: ids.customer,
    assignee: ids.agent,
    actor: ids.customer,
  },
  {
    name: "customer reply on an unassigned ticket",
    kind: "ticket.reply_public_customer",
    customer: ids.customer,
    assignee: null,
    actor: ids.customer,
  },
  {
    name: "customer reply where the assignee is suspended",
    kind: "ticket.reply_public_customer",
    customer: ids.customer,
    assignee: ids.suspended,
    actor: ids.customer,
  },
  {
    name: "staff reply to a customer",
    kind: "ticket.reply_public_staff",
    customer: ids.customer,
    assignee: ids.agent,
    actor: ids.agent,
  },
  {
    name: "staff reply to a suspended customer",
    kind: "ticket.reply_public_staff",
    customer: ids.suspendedCustomer,
    assignee: ids.agent,
    actor: ids.agent,
  },
];

type Seeded = Scenario & { ticketId: string; eventId: string };

const seeded: Seeded[] = scenarios.map((scenario) => ({
  ...scenario,
  ticketId: run.uuid(),
  eventId: run.uuid(),
}));

for (const scenario of seeded) {
  run.track("tickets", scenario.ticketId);
  if (
    scenario.kind === "ticket.reply_public_customer" ||
    scenario.kind === "ticket.reply_public_staff"
  ) {
    run.track("messages", scenario.eventId);
  } else {
    run.track("audit_events", scenario.eventId);
  }
}

let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Parity Owner'), ($2, 'Parity Admin'), ($3, 'Parity Agent'),
       ($4, 'Parity Agent B'), ($5, 'Parity Suspended'),
       ($6, 'Parity Customer'), ($7, 'Parity Customer B'),
       ($8, 'Parity Suspended Customer')`,
    profileIds,
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug, next_ticket_number)
     values ($1, 'Parity Org', $2, 100)`,
    [ids.org, run.slug("parity-org")],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'),
       ($1, $3, 'admin', 'active'),
       ($1, $4, 'agent', 'active'),
       ($1, $5, 'agent', 'active'),
       ($1, $6, 'agent', 'active'),
       ($1, $7, 'customer', 'active'),
       ($1, $8, 'customer', 'active'),
       ($1, $9, 'customer', 'active')`,
    [
      ids.org,
      ids.owner,
      ids.admin,
      ids.agent,
      ids.agentB,
      ids.suspended,
      ids.customer,
      ids.customerB,
      ids.suspendedCustomer,
    ],
  );

  // Seeded while every member is active, then the suspended ones are flipped:
  // the ticket trigger rejects an inactive customer or assignee at insert.
  for (const [index, scenario] of seeded.entries()) {
    await postgres.query(
      `insert into public.tickets
         (id, organization_id, number, customer_user_id, assignee_user_id,
          subject, status)
       values ($1, $2, $3, $4, $5, 'Parity ticket', 'open')`,
      [
        scenario.ticketId,
        ids.org,
        index + 1,
        scenario.customer,
        scenario.assignee,
      ],
    );

    if (
      scenario.kind === "ticket.reply_public_customer" ||
      scenario.kind === "ticket.reply_public_staff"
    ) {
      await postgres.query(
        `insert into public.messages
           (id, organization_id, ticket_id, author_user_id, visibility, body)
         values ($1, $2, $3, $4, 'public', 'Parity reply')`,
        [scenario.eventId, ids.org, scenario.ticketId, scenario.actor],
      );
    } else {
      // P-4 binds the audit event type to the kind, so the fixture seeds the
      // exact type the scenario enqueues.
      await postgres.query(
        `insert into public.audit_events
           (id, organization_id, ticket_id, actor_user_id, actor_type,
            entity_type, entity_id, event_type, payload)
         values ($1, $2, $3, $4, 'user', 'ticket', $3, $5, '{}'::jsonb)`,
        [
          scenario.eventId,
          ids.org,
          scenario.ticketId,
          scenario.actor,
          scenario.kind,
        ],
      );
    }
  }

  await postgres.query(
    "update public.memberships set status = 'suspended' where user_id = any($1::uuid[])",
    [[ids.suspended, ids.suspendedCustomer]],
  );
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
  await getPool().end();
});

type MembershipRow = { user_id: string; role: string; status: string };

async function audienceFor(ticketId: string): Promise<NotificationAudience> {
  const memberships = await postgres.query<MembershipRow>(
    "select user_id, role, status from public.memberships where organization_id = $1",
    [ids.org],
  );
  const ticket = await postgres.query<{
    customer_user_id: string;
    assignee_user_id: string | null;
  }>(
    "select customer_user_id, assignee_user_id from public.tickets where id = $1",
    [ticketId],
  );
  const row = ticket.rows[0];
  const active = memberships.rows.filter(
    (member) => member.status === "active",
  );
  const isActive = (userId: string | null, roles: string[]) =>
    userId !== null &&
    active.some(
      (member) => member.user_id === userId && roles.includes(member.role),
    );

  return {
    customerUserId: isActive(row.customer_user_id, ["customer"])
      ? row.customer_user_id
      : null,
    // Raw: an inactive assignee still means the ticket is assigned.
    assigneeUserId: row.assignee_user_id,
    activeStaffUserIds: active
      .filter((member) => ["owner", "admin", "agent"].includes(member.role))
      .map((member) => member.user_id),
  };
}

describe("TS matrix vs P-4", () => {
  it.each(seeded)("$name resolves the same recipients", async (scenario) => {
    const inserted = await withUserTransaction(
      claimsFor(scenario.actor),
      async (tx) => {
        const rows = await tx.execute<{ inserted: number }>(
          sql`select private.enqueue_notifications(
                ${scenario.ticketId}::uuid,
                ${scenario.kind}::text,
                ${scenario.eventId}::uuid
              ) as inserted`,
          "objects",
        );
        return rows[0]?.inserted ?? 0;
      },
    );

    const expected = resolveRecipients(
      scenario.kind,
      await audienceFor(scenario.ticketId),
      scenario.actor,
    );
    const written = await postgres.query<{
      recipient_user_id: string;
      type: string;
      payload: { ticketId?: string; eventId?: string };
    }>(
      `select recipient_user_id, type, payload
         from public.notifications where ticket_id = $1
        order by recipient_user_id asc`,
      [scenario.ticketId],
    );

    expect(written.rows.map((row) => row.recipient_user_id).sort()).toEqual(
      [...expected].sort(),
    );
    expect(inserted).toBe(expected.length);
    expect(written.rows.every((row) => row.type === scenario.kind)).toBe(true);
    expect(
      written.rows.every(
        (row) =>
          row.payload.ticketId === scenario.ticketId &&
          row.payload.eventId === scenario.eventId,
      ),
    ).toBe(true);
  });
});
