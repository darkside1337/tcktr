import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../../lib/db/with-user-transaction";
import { createIntegrationRun } from "../../../tests/support/integration-run";
import { requiredEnv } from "../../../tests/support/env";
import { sqlState } from "../../../tests/support/attachments";

const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
const run = createIntegrationRun("account-rls");
let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

const ids = {
  ownerA: run.uuid(),
  adminA: run.uuid(),
  agentA: run.uuid(),
  customerA: run.uuid(),
  ownerB: run.uuid(),
  deletedUser: run.uuid(),
  deletedProfileOnly: run.uuid(),
  orgA: run.uuid(),
  orgB: run.uuid(),
  membershipOwnerA: run.uuid(),
  membershipAdminA: run.uuid(),
  membershipAgentA: run.uuid(),
  membershipCustomerA: run.uuid(),
  membershipOwnerB: run.uuid(),
  membershipDeleted: run.uuid(),
  ticketA: run.uuid(),
  messageA: run.uuid(),
  invitationA: run.uuid(),
  auditA: run.uuid(),
  notificationDeleted: run.uuid(),
};

const slugA = run.slug("rls-account-a");
const slugB = run.slug("rls-account-b");

async function stateOf(runStatement: () => Promise<unknown>): Promise<string> {
  try {
    await runStatement();
  } catch (error) {
    const state = sqlState(error);
    if (state) return state;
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

// Bound-parameter insert inside the app-role transaction so SQLSTATEs stay
// inspectable.
async function insertAudit(
  userId: string | null,
  values: [
    string,
    string | null,
    string | null,
    "user" | "system",
    "organization" | "ticket" | "membership" | "invitation",
    string,
    string,
  ],
): Promise<string> {
  return withUserTransaction(userId ? claimsFor(userId) : null, async (tx) => {
    const rows = await tx.execute<{ id: string }>(
      sql`
      insert into public.audit_events
        (organization_id, ticket_id, actor_user_id, actor_type, entity_type,
         entity_id, event_type, payload)
      values (
        ${values[0]},
        ${values[1]},
        ${values[2]},
        ${values[3]},
        ${values[4]},
        ${values[5]},
        ${values[6]},
        '{}'::jsonb
      )
      returning id
    `,
      "objects",
    );
    return rows[0]?.id ?? "";
  });
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  for (const id of [
    ids.ownerA,
    ids.adminA,
    ids.agentA,
    ids.customerA,
    ids.ownerB,
    ids.deletedUser,
    ids.deletedProfileOnly,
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
    ids.membershipOwnerB,
    ids.membershipDeleted,
  ]) {
    run.track("memberships", id);
  }
  run.track("tickets", ids.ticketA);
  run.track("messages", ids.messageA);
  run.track("invitations", ids.invitationA);
  run.track("audit_events", ids.auditA);
  run.track("notifications", ids.notificationDeleted);

  await postgres.query(
    `insert into public.profiles (id, display_name, is_deleted) values
       ($1, 'RLS Owner A', false),
       ($2, 'RLS Admin A', false),
       ($3, 'RLS Agent A', false),
       ($4, 'RLS Customer A', false),
       ($5, 'RLS Owner B', false),
       ($6, 'Deleted User', true),
       ($7, 'Deleted Own Profile', true)`,
    [
      ids.ownerA,
      ids.adminA,
      ids.agentA,
      ids.customerA,
      ids.ownerB,
      ids.deletedUser,
      ids.deletedProfileOnly,
    ],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'RLS Account Org A', $3),
       ($2, 'RLS Account Org B', $4)`,
    [ids.orgA, ids.orgB, slugA, slugB],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3), ($2, $4)`,
    [slugA, slugB, ids.orgA, ids.orgB],
  );
  await postgres.query(
    `insert into public.memberships
       (id, organization_id, user_id, role, status)
     values
       ($1, $7, $9, 'owner', 'active'),
       ($2, $7, $10, 'admin', 'active'),
       ($3, $7, $11, 'agent', 'active'),
       ($4, $7, $12, 'customer', 'active'),
       ($5, $8, $13, 'owner', 'active'),
       ($6, $7, $14, 'agent', 'deleted_user')`,
    [
      ids.membershipOwnerA,
      ids.membershipAdminA,
      ids.membershipAgentA,
      ids.membershipCustomerA,
      ids.membershipOwnerB,
      ids.membershipDeleted,
      ids.orgA,
      ids.orgB,
      ids.ownerA,
      ids.adminA,
      ids.agentA,
      ids.customerA,
      ids.ownerB,
      ids.deletedUser,
    ],
  );
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, subject, status)
     values ($1, $2, 1, $3, 'RLS account ticket', 'open')`,
    [ids.ticketA, ids.orgA, ids.customerA],
  );
  await postgres.query(
    `insert into public.messages
       (id, organization_id, ticket_id, author_user_id, visibility, body)
     values ($1, $2, $3, $4, 'public', 'RLS account message')`,
    [ids.messageA, ids.orgA, ids.ticketA, ids.customerA],
  );
  await postgres.query(
    `insert into public.invitations
       (id, organization_id, email, role, token_hash, invited_by)
     values ($1, $2, 'rls-invite@example.test', 'agent', $3, $4)`,
    [ids.invitationA, ids.orgA, `token-rls-${run.id}`, ids.ownerA],
  );
  await postgres.query(
    `insert into public.audit_events
       (id, organization_id, actor_user_id, actor_type, entity_type, entity_id, event_type, payload)
     values ($1, $2, $3, 'user', 'organization', $2, 'organization.created', '{"name":"RLS Account Org A"}'::jsonb)`,
    [ids.auditA, ids.orgA, ids.ownerA],
  );
  await postgres.query(
    `insert into public.notifications
       (id, recipient_user_id, organization_id, ticket_id, type, payload)
     values ($1, $2, $3, $4, 'ticket.assigned', '{}'::jsonb)`,
    [ids.notificationDeleted, ids.deletedUser, ids.orgA, ids.ticketA],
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

describe("profiles_update deleted-profile guard", () => {
  it("blocks a deleted profile from updating itself even with a stale session", async () => {
    const rows = await withUserTransaction(
      claimsFor(ids.deletedProfileOnly),
      (tx) =>
        tx.execute<{ display_name: string }>(
          sql`
          update public.profiles
             set display_name = 'Tampered Name'
           where id = ${ids.deletedProfileOnly}
          returning display_name
        `,
          "objects",
        ),
    );
    expect(rows).toHaveLength(0);

    const stored = await postgres.query<{
      display_name: string;
      is_deleted: boolean;
    }>("select display_name, is_deleted from public.profiles where id = $1", [
      ids.deletedProfileOnly,
    ]);
    expect(stored.rows[0]).toEqual({
      display_name: "Deleted Own Profile",
      is_deleted: true,
    });
  });

  it("blocks setting is_deleted to true on one's own profile through WITH CHECK", async () => {
    const expected = await stateOf(() =>
      withUserTransaction(claimsFor(ids.customerA), (tx) =>
        tx.execute(sql`
          update public.profiles
             set is_deleted = true
           where id = ${ids.customerA}
        `),
      ),
    );
    expect(expected).toBe("42501");
    const stored = await postgres.query<{ is_deleted: boolean }>(
      "select is_deleted from public.profiles where id = $1",
      [ids.customerA],
    );
    expect(stored.rows[0].is_deleted).toBe(false);
  });

  it("still lets a non-deleted user update their own display name and blocks other profiles", async () => {
    const updated = await withUserTransaction(claimsFor(ids.customerA), (tx) =>
      tx.execute<{ display_name: string }>(
        sql`
        update public.profiles
           set display_name = 'RLS Customer Updated'
         where id = ${ids.customerA}
        returning display_name
      `,
        "objects",
      ),
    );
    expect(updated).toEqual([{ display_name: "RLS Customer Updated" }]);

    const other = await withUserTransaction(claimsFor(ids.customerA), (tx) =>
      tx.execute<{ id: string }>(
        sql`
        update public.profiles
           set display_name = 'Other Profile Tamper'
         where id = ${ids.agentA}
        returning id
      `,
        "objects",
      ),
    );
    expect(other).toHaveLength(0);
  });
});

describe("audit_events_insert membership and invitation.revoked branches", () => {
  it("allows an active admin and owner to insert org-level membership.* action events", async () => {
    const allowed = [
      ["membership.role_changed", ids.membershipAgentA, ids.adminA],
      ["membership.suspended", ids.membershipAgentA, ids.adminA],
      ["membership.removed", ids.membershipAgentA, ids.ownerA],
      ["membership.reactivated", ids.membershipAgentA, ids.ownerA],
    ] as const;
    for (const [eventType, entityId, actor] of allowed) {
      const id = await insertAudit(actor, [
        ids.orgA,
        null,
        actor,
        "user",
        "membership",
        entityId,
        eventType,
      ]);
      expect(id).toBeTruthy();
      run.track("audit_events", id);
    }
  });

  it("allows an active admin to insert an org-level invitation.revoked event", async () => {
    const id = await insertAudit(ids.adminA, [
      ids.orgA,
      null,
      ids.adminA,
      "user",
      "invitation",
      ids.invitationA,
      "invitation.revoked",
    ]);
    expect(id).toBeTruthy();
    run.track("audit_events", id);
  });

  it.each([
    [
      "agent",
      ids.agentA,
      "membership",
      ids.membershipAgentA,
      "membership.suspended",
    ],
    [
      "customer",
      ids.customerA,
      "membership",
      ids.membershipCustomerA,
      "membership.suspended",
    ],
    [
      "agent invitation",
      ids.agentA,
      "invitation",
      ids.invitationA,
      "invitation.revoked",
    ],
  ] as const)(
    "denies a non-admin org-level insert (%s) with 42501",
    async (_label, actor, entityType, entityId, eventType) => {
      expect(
        await stateOf(() =>
          insertAudit(actor, [
            ids.orgA,
            null,
            actor,
            "user",
            entityType,
            entityId,
            eventType,
          ]),
        ),
      ).toBe("42501");
    },
  );

  it("denies wrong-organisation, system-actor, account_deleted and ticket-id membership forgeries", async () => {
    // Wrong organisation: adminA is not an active admin in orgB.
    expect(
      await stateOf(() =>
        insertAudit(ids.adminA, [
          ids.orgB,
          null,
          ids.adminA,
          "user",
          "membership",
          ids.membershipAgentA,
          "membership.suspended",
        ]),
      ),
    ).toBe("42501");

    // System actor branch does not exist for the app role.
    for (const [entityType, entityId, eventType, orgId] of [
      ["membership", ids.membershipAgentA, "membership.suspended", ids.orgA],
      ["invitation", ids.invitationA, "invitation.revoked", ids.orgA],
      ["ticket", ids.ticketA, "ticket.unassigned", ids.orgA],
    ] as const) {
      const ticketId = entityType === "ticket" ? ids.ticketA : null;
      expect(
        await stateOf(() =>
          insertAudit(ids.adminA, [
            orgId,
            ticketId,
            null,
            "system",
            entityType,
            entityId,
            eventType,
          ]),
        ),
      ).toBe("42501");
    }

    // membership.account_deleted is written only by the definer.
    expect(
      await stateOf(() =>
        insertAudit(ids.adminA, [
          ids.orgA,
          null,
          ids.adminA,
          "user",
          "membership",
          ids.membershipAgentA,
          "membership.account_deleted",
        ]),
      ),
    ).toBe("42501");

    // Org-level membership events must keep ticket_id null.
    const ticketIdState = await stateOf(() =>
      insertAudit(ids.adminA, [
        ids.orgA,
        ids.ticketA,
        ids.adminA,
        "user",
        "membership",
        ids.membershipAgentA,
        "membership.suspended",
      ]),
    );
    expect(["42501", "23514"]).toContain(ticketIdState);
  });
});

describe("deleted-user exit test (coverage guard, green before migration)", () => {
  it("reads zero organisation data across all protected tables with stale claims", async () => {
    const results = await withUserTransaction(
      claimsFor(ids.deletedUser),
      async (tx) => {
        const organizations = await tx.execute<{ id: string }>(
          sql`select id from public.organizations`,
          "objects",
        );
        const tickets = await tx.execute<{ id: string }>(
          sql`select id from public.tickets`,
          "objects",
        );
        const messages = await tx.execute<{ id: string }>(
          sql`select id from public.messages`,
          "objects",
        );
        const invitations = await tx.execute<{ id: string }>(
          sql`select id from public.invitations`,
          "objects",
        );
        const audit = await tx.execute<{ id: string }>(
          sql`select id from public.audit_events`,
          "objects",
        );
        const notifications = await tx.execute<{ id: string }>(
          sql`select id from public.notifications`,
          "objects",
        );
        const otherMemberships = await tx.execute<{ id: string }>(
          sql`select id from public.memberships where user_id <> ${ids.deletedUser}`,
          "objects",
        );
        const ownMemberships = await tx.execute<{
          id: string;
          user_id: string;
          status: string;
        }>(sql`select id, user_id, status from public.memberships`, "objects");
        const ownProfiles = await tx.execute<{
          id: string;
          display_name: string;
        }>(sql`select id, display_name from public.profiles`, "objects");
        return {
          organizations,
          tickets,
          messages,
          invitations,
          audit,
          notifications,
          otherMemberships,
          ownMemberships,
          ownProfiles,
        };
      },
    );

    expect(results.organizations).toHaveLength(0);
    expect(results.tickets).toHaveLength(0);
    expect(results.messages).toHaveLength(0);
    expect(results.invitations).toHaveLength(0);
    expect(results.audit).toHaveLength(0);
    expect(results.notifications).toHaveLength(0);
    expect(results.otherMemberships).toHaveLength(0);

    // The caller's own membership row (P-06) and own profile remain readable,
    // and are the only rows visible.
    expect(results.ownMemberships).toEqual([
      {
        id: ids.membershipDeleted,
        user_id: ids.deletedUser,
        status: "deleted_user",
      },
    ]);
    expect(results.ownProfiles).toEqual([
      { id: ids.deletedUser, display_name: "Deleted User" },
    ]);
  });
});
