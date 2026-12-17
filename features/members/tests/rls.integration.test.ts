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
const run = createIntegrationRun("member-rls");
let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

const ids = {
  ownerA: run.uuid(),
  adminA: run.uuid(),
  agentA: run.uuid(),
  customerA: run.uuid(),
  suspendedAdminA: run.uuid(),
  removedOwnerA: run.uuid(),
  deletedAgentA: run.uuid(),
  ownerB: run.uuid(),
  orgA: run.uuid(),
  orgB: run.uuid(),
  membershipOwnerA: run.uuid(),
  membershipAdminA: run.uuid(),
  membershipAgentA: run.uuid(),
  membershipCustomerA: run.uuid(),
  membershipSuspendedA: run.uuid(),
  membershipRemovedA: run.uuid(),
  membershipDeletedA: run.uuid(),
  membershipOwnerB: run.uuid(),
  auditOrgA: run.uuid(),
};

const slugA = run.slug("rls-members-a");
const slugB = run.slug("rls-members-b");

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

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  for (const id of [
    ids.ownerA,
    ids.adminA,
    ids.agentA,
    ids.customerA,
    ids.suspendedAdminA,
    ids.removedOwnerA,
    ids.deletedAgentA,
    ids.ownerB,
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
    ids.membershipSuspendedA,
    ids.membershipRemovedA,
    ids.membershipDeletedA,
    ids.membershipOwnerB,
  ]) {
    run.track("memberships", id);
  }
  run.track("audit_events", ids.auditOrgA);

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'RLS Member Owner A'),
       ($2, 'RLS Member Admin A'),
       ($3, 'RLS Member Agent A'),
       ($4, 'RLS Member Customer A'),
       ($5, 'RLS Member Suspended Admin A'),
       ($6, 'RLS Member Removed Owner A'),
       ($7, 'Deleted User'),
       ($8, 'RLS Member Owner B')`,
    [
      ids.ownerA,
      ids.adminA,
      ids.agentA,
      ids.customerA,
      ids.suspendedAdminA,
      ids.removedOwnerA,
      ids.deletedAgentA,
      ids.ownerB,
    ],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'RLS Members Org A', $3),
       ($2, 'RLS Members Org B', $4)`,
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
       ($1, $9, $11, 'owner', 'active'),
       ($2, $9, $12, 'admin', 'active'),
       ($3, $9, $13, 'agent', 'active'),
       ($4, $9, $14, 'customer', 'active'),
       ($5, $9, $15, 'admin', 'suspended'),
       ($6, $9, $16, 'owner', 'removed'),
       ($7, $9, $17, 'agent', 'deleted_user'),
       ($8, $10, $18, 'owner', 'active')`,
    [
      ids.membershipOwnerA,
      ids.membershipAdminA,
      ids.membershipAgentA,
      ids.membershipCustomerA,
      ids.membershipSuspendedA,
      ids.membershipRemovedA,
      ids.membershipDeletedA,
      ids.membershipOwnerB,
      ids.orgA,
      ids.orgB,
      ids.ownerA,
      ids.adminA,
      ids.agentA,
      ids.customerA,
      ids.suspendedAdminA,
      ids.removedOwnerA,
      ids.deletedAgentA,
      ids.ownerB,
    ],
  );
  await postgres.query(
    `insert into public.audit_events
       (id, organization_id, actor_user_id, actor_type, entity_type, entity_id, event_type, payload)
     values ($1, $2, $3, 'user', 'membership', $4, 'membership.suspended', '{"displayName":"RLS Member Agent A"}'::jsonb)`,
    [ids.auditOrgA, ids.orgA, ids.adminA, ids.membershipAgentA],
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

describe("memberships RLS", () => {
  it("lets active owners/admins update non-owner memberships in their organisation and blocks agents/customers/cross-org actors", async () => {
    const updated = await withUserTransaction(claimsFor(ids.adminA), (tx) =>
      tx.execute<{ role: string }>(
        sql`
        update public.memberships
           set role = 'agent'
         where organization_id = ${ids.orgA}
           and id = ${ids.membershipSuspendedA}
        returning role
      `,
        "objects",
      ),
    );
    expect(updated).toEqual([{ role: "agent" }]);

    for (const actor of [ids.agentA, ids.customerA]) {
      const rows = await withUserTransaction(claimsFor(actor), (tx) =>
        tx.execute<{ id: string }>(
          sql`
          update public.memberships
             set role = 'admin'
           where organization_id = ${ids.orgA}
             and id = ${ids.membershipSuspendedA}
          returning id
        `,
          "objects",
        ),
      );
      expect(rows).toHaveLength(0);
    }

    const crossOrg = await withUserTransaction(claimsFor(ids.ownerB), (tx) =>
      tx.execute<{ id: string }>(
        sql`
        update public.memberships
           set role = 'admin'
         where organization_id = ${ids.orgA}
           and id = ${ids.membershipSuspendedA}
        returning id
      `,
        "objects",
      ),
    );
    expect(crossOrg).toHaveLength(0);
  });

  it("protects the active owner row even from an active admin (23514)", async () => {
    const state = await stateOf(() =>
      withUserTransaction(claimsFor(ids.adminA), (tx) =>
        tx.execute(sql`
          update public.memberships
             set status = 'suspended'
           where organization_id = ${ids.orgA}
             and id = ${ids.membershipOwnerA}
        `),
      ),
    );
    expect(state).toBe("23514");
    const owner = await postgres.query<{ status: string }>(
      "select status from public.memberships where id = $1",
      [ids.membershipOwnerA],
    );
    expect(owner.rows[0].status).toBe("active");
  });
});

describe("memberships_select visibility", () => {
  it("shows every organisation membership to active staff, only own row to customers/non-active members, and never another organisation", async () => {
    const staffMemberships = await withUserTransaction(
      claimsFor(ids.agentA),
      (tx) =>
        tx.execute<{ organization_id: string; user_id: string }>(
          sql`select organization_id, user_id from public.memberships`,
          "objects",
        ),
    );
    expect(staffMemberships).toHaveLength(7);
    expect(
      staffMemberships.every((row) => row.organization_id === ids.orgA),
    ).toBe(true);

    for (const [userId, ownMembershipId] of [
      [ids.customerA, ids.membershipCustomerA],
      [ids.suspendedAdminA, ids.membershipSuspendedA],
      [ids.removedOwnerA, ids.membershipRemovedA],
      [ids.deletedAgentA, ids.membershipDeletedA],
    ] as const) {
      const rows = await withUserTransaction(claimsFor(userId), (tx) =>
        tx.execute<{ id: string }>(
          sql`select id from public.memberships`,
          "objects",
        ),
      );
      expect(rows.map((row) => row.id)).toEqual([ownMembershipId]);
    }

    const otherOrg = await withUserTransaction(claimsFor(ids.ownerB), (tx) =>
      tx.execute<{ id: string }>(
        sql`select id from public.memberships`,
        "objects",
      ),
    );
    expect(otherOrg.map((row) => row.id)).toEqual([ids.membershipOwnerB]);
  });
});

describe("organisation-level membership audit visibility", () => {
  it("is readable by active owners/admins and hidden from agents, customers and other organisations", async () => {
    for (const allowed of [ids.ownerA, ids.adminA]) {
      const rows = await withUserTransaction(claimsFor(allowed), (tx) =>
        tx.execute<{ id: string }>(
          sql`select id from public.audit_events where ticket_id is null`,
          "objects",
        ),
      );
      expect(rows.map((row) => row.id)).toContain(ids.auditOrgA);
    }
    for (const denied of [ids.agentA, ids.customerA, ids.ownerB]) {
      const rows = await withUserTransaction(claimsFor(denied), (tx) =>
        tx.execute<{ id: string }>(
          sql`select id from public.audit_events where ticket_id is null`,
          "objects",
        ),
      );
      expect(rows.map((row) => row.id)).not.toContain(ids.auditOrgA);
    }
  });
});
