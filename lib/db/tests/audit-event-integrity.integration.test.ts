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

const run = createIntegrationRun("audit-event-integrity");

const ids = {
  ownerA: run.uuid(),
  adminA: run.uuid(),
  agentA: run.uuid(),
  customerA: run.uuid(),
  customerB: run.uuid(),
  orgA: run.uuid(),
  orgB: run.uuid(),
  membershipOwnerA: run.uuid(),
  membershipAdminA: run.uuid(),
  membershipAgentA: run.uuid(),
  membershipCustomerA: run.uuid(),
  membershipCustomerB: run.uuid(),
  ticketA: run.uuid(),
  ticketB: run.uuid(),
  invitationA1: run.uuid(),
  invitationA2: run.uuid(),
} as const;

const slugA = run.slug("integrity-a");
const slugB = run.slug("integrity-b");

let postgres: pg.Client;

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
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

async function stateOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof error.code === "string"
    ) {
      return error.code;
    }
    throw error;
  }
  throw new Error("expected the statement to be rejected, but it succeeded");
}

const insertAudit = `insert into public.audit_events
  (organization_id, ticket_id, actor_user_id, actor_type, entity_type,
   entity_id, event_type, payload)
values ($1, $2, $3, $4, $5, $6, $7, '{}'::jsonb)
returning id`;

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  for (const id of [
    ids.ownerA,
    ids.adminA,
    ids.agentA,
    ids.customerA,
    ids.customerB,
  ]) {
    run.trackProfile(id);
  }
  run.trackOrganization(ids.orgA);
  run.trackOrganization(ids.orgB);
  run.track("organization_slugs", slugA);
  run.track("organization_slugs", slugB);
  for (const id of [
    ids.membershipOwnerA,
    ids.membershipAdminA,
    ids.membershipAgentA,
    ids.membershipCustomerA,
    ids.membershipCustomerB,
  ]) {
    run.track("memberships", id);
  }
  run.track("tickets", ids.ticketA);
  run.track("tickets", ids.ticketB);
  run.track("invitations", ids.invitationA1);
  run.track("invitations", ids.invitationA2);

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Integrity Owner'),
       ($2, 'Integrity Admin'),
       ($3, 'Integrity Agent'),
       ($4, 'Integrity Customer A'),
       ($5, 'Integrity Customer B')`,
    [ids.ownerA, ids.adminA, ids.agentA, ids.customerA, ids.customerB],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Integrity Org A', $3),
       ($2, 'Integrity Org B', $4)`,
    [ids.orgA, ids.orgB, slugA, slugB],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($3, $1),
       ($4, $2)`,
    [ids.orgA, ids.orgB, slugA, slugB],
  );
  await postgres.query(
    `insert into public.memberships (id, organization_id, user_id, role, status) values
       ($1, $6, $8, 'owner', 'active'),
       ($2, $6, $9, 'admin', 'active'),
       ($3, $6, $10, 'agent', 'active'),
       ($4, $6, $11, 'customer', 'active'),
       ($5, $7, $12, 'customer', 'active')`,
    [
      ids.membershipOwnerA,
      ids.membershipAdminA,
      ids.membershipAgentA,
      ids.membershipCustomerA,
      ids.membershipCustomerB,
      ids.orgA,
      ids.orgB,
      ids.ownerA,
      ids.adminA,
      ids.agentA,
      ids.customerA,
      ids.customerB,
    ],
  );
  await postgres.query(
    `insert into public.tickets (
       id, organization_id, number, customer_user_id, subject, status
     ) values
       ($1, $3, 1, $4, 'Integrity ticket A', 'open'),
       ($2, $5, 1, $6, 'Integrity ticket B', 'open')`,
    [
      ids.ticketA,
      ids.ticketB,
      ids.orgA,
      ids.customerA,
      ids.orgB,
      ids.customerB,
    ],
  );
  await postgres.query(
    `insert into public.invitations (
       id, organization_id, email, role, token_hash, invited_by
     ) values
       ($1, $3, 'integrity-a1@example.test', 'agent', 'integrity-token-a1', $4),
       ($2, $3, 'integrity-a2@example.test', 'agent', 'integrity-token-a2', $4)`,
    [ids.invitationA1, ids.invitationA2, ids.orgA, ids.adminA],
  );
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
});

describe("audit_events insert integrity", () => {
  it("rejects an app-role system event with 42501", async () => {
    expect(
      await stateOf(() =>
        queryAs(ids.agentA, insertAudit, [
          ids.orgA,
          ids.ticketA,
          null,
          "system",
          "ticket",
          ids.ticketA,
          "ticket.assigned",
        ]),
      ),
    ).toBe("42501");
  });

  it("rejects an agent org-level invitation event with 42501", async () => {
    expect(
      await stateOf(() =>
        queryAs(ids.agentA, insertAudit, [
          ids.orgA,
          null,
          ids.agentA,
          "user",
          "invitation",
          ids.invitationA1,
          "invitation.created",
        ]),
      ),
    ).toBe("42501");
  });

  it.each(["membership", "invitation", "organization"])(
    "rejects a customer ticket event mislabelled as %s with 23514",
    async (entityType) => {
      expect(
        await stateOf(() =>
          queryAs(ids.customerA, insertAudit, [
            ids.orgA,
            ids.ticketA,
            ids.customerA,
            "user",
            entityType,
            ids.ticketA,
            "ticket.created",
          ]),
        ),
      ).toBe("23514");
    },
  );

  it("rejects app-role membership, organization.created and invitation.accepted events with 42501", async () => {
    for (const [entityType, entityId, eventType] of [
      ["membership", ids.membershipAgentA, "membership.created"],
      ["organization", ids.orgA, "organization.created"],
      ["invitation", ids.invitationA1, "invitation.accepted"],
    ] as const) {
      expect(
        await stateOf(() =>
          queryAs(ids.adminA, insertAudit, [
            ids.orgA,
            null,
            ids.adminA,
            "user",
            entityType,
            entityId,
            eventType,
          ]),
        ),
      ).toBe("42501");
    }
  });

  it("rejects a mismatched entity_id and ticket_id with 23514", async () => {
    expect(
      await stateOf(() =>
        queryAs(ids.agentA, insertAudit, [
          ids.orgA,
          ids.ticketA,
          ids.agentA,
          "user",
          "ticket",
          run.uuid(),
          "ticket.assigned",
        ]),
      ),
    ).toBe("23514");
  });

  it("rejects a cross-organization ticket_id with 23503", async () => {
    expect(
      await stateOf(() =>
        queryAs(ids.adminA, insertAudit, [
          ids.orgA,
          ids.ticketB,
          ids.adminA,
          "user",
          "ticket",
          ids.ticketB,
          "ticket.assigned",
        ]),
      ),
    ).toBe("23503");
  });

  it("allows an admin to insert org-level invitation.created and invitation.regenerated events", async () => {
    for (const [invitationId, eventType] of [
      [ids.invitationA1, "invitation.created"],
      [ids.invitationA2, "invitation.regenerated"],
    ] as const) {
      const result = await queryAs(ids.adminA, insertAudit, [
        ids.orgA,
        null,
        ids.adminA,
        "user",
        "invitation",
        invitationId,
        eventType,
      ]);
      expect(result.rows).toHaveLength(1);
      run.track("audit_events", result.rows[0].id);
    }
  });

  it("lets trusted postgres fixtures bypass RLS while enforcing structural checks", async () => {
    const valid = await postgres.query<{ id: string }>(insertAudit, [
      ids.orgA,
      ids.ticketA,
      ids.ownerA,
      "user",
      "ticket",
      ids.ticketA,
      "ticket.created",
    ]);
    expect(valid.rows).toHaveLength(1);
    run.track("audit_events", valid.rows[0].id);

    await expect(
      postgres.query(insertAudit, [
        ids.orgA,
        ids.ticketA,
        ids.ownerA,
        "user",
        "membership",
        ids.membershipOwnerA,
        "ticket.created",
      ]),
    ).rejects.toMatchObject({ code: "23514" });
  });
});
