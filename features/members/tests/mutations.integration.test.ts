import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "@/lib/db/client";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from "@/lib/observability/errors";
import { createIntegrationRun } from "@/tests/support/integration-run";
import { requiredEnv } from "@/tests/support/env";
import { listMembersForClaims } from "@/features/members/queries";
import {
  updateMemberRole,
  updateMemberStatus,
} from "@/features/members/mutations";
import { parseMemberListSearchParams } from "@/features/members/schemas";
import { claimsFor, waitForApplicationLock } from "@/tests/support/attachments";

const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
const run = createIntegrationRun("member-mutations");
let postgres: pg.Client;

type Role = "owner" | "admin" | "agent" | "customer";
type Status = "active" | "suspended" | "removed" | "deleted_user";
type TicketStatus =
  "open" | "in_progress" | "waiting_for_customer" | "resolved" | "closed";

type Workspace = {
  orgId: string;
  ownerId: string;
  adminId: string;
  secondAdminId: string;
  agentId: string;
  customerId: string;
};

async function seedProfile(
  displayName: string,
  options: { isDeleted?: boolean } = {},
): Promise<string> {
  const id = run.uuid();
  run.trackProfile(id);
  await postgres.query(
    "insert into public.profiles (id, display_name, is_deleted) values ($1, $2, $3)",
    [id, displayName, options.isDeleted ?? false],
  );
  return id;
}

async function seedOrganization(name: string): Promise<string> {
  const id = run.uuid();
  const slug = run.slug("members");
  run.trackOrganization(id);
  run.track("organization_slugs", slug);
  await postgres.query(
    "insert into public.organizations (id, name, slug) values ($1, $2, $3)",
    [id, name, slug],
  );
  await postgres.query(
    "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
    [slug, id],
  );
  return id;
}

async function seedMembership(
  organizationId: string,
  userId: string,
  role: Role,
  status: Status,
): Promise<string> {
  const id = run.uuid();
  run.track("memberships", id);
  await postgres.query(
    `insert into public.memberships (id, organization_id, user_id, role, status)
     values ($1, $2, $3, $4, $5)`,
    [id, organizationId, userId, role, status],
  );
  return id;
}

async function seedTicket(input: {
  organizationId: string;
  number: number;
  customerId: string;
  assigneeId: string;
  status: TicketStatus;
  version?: number;
}): Promise<string> {
  const id = run.uuid();
  run.track("tickets", id);
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, assignee_user_id,
        subject, status, version, updated_at)
     values ($1, $2, $3, $4, $5, 'Member fixture ticket', $6, $7, '2026-01-01T00:00:00Z')`,
    [
      id,
      input.organizationId,
      input.number,
      input.customerId,
      input.assigneeId,
      input.status,
      input.version ?? 1,
    ],
  );
  return id;
}

async function seedWorkspace(): Promise<
  Workspace & { membershipIds: Record<string, string> }
> {
  const orgId = await seedOrganization(`Members Org ${run.id}`);
  const ownerId = await seedProfile("Workspace Owner");
  const adminId = await seedProfile("Workspace Admin");
  const secondAdminId = await seedProfile("Workspace Second Admin");
  const agentId = await seedProfile("Workspace Agent");
  const customerId = await seedProfile("Workspace Customer");
  const membershipIds = {
    owner: await seedMembership(orgId, ownerId, "owner", "active"),
    admin: await seedMembership(orgId, adminId, "admin", "active"),
    secondAdmin: await seedMembership(orgId, secondAdminId, "admin", "active"),
    agent: await seedMembership(orgId, agentId, "agent", "active"),
    customer: await seedMembership(orgId, customerId, "customer", "active"),
  };
  return {
    orgId,
    ownerId,
    adminId,
    secondAdminId,
    agentId,
    customerId,
    membershipIds,
  };
}

async function membershipRow(membershipId: string) {
  const result = await postgres.query<{
    role: string;
    status: string;
  }>("select role, status from public.memberships where id = $1", [
    membershipId,
  ]);
  return result.rows[0];
}

async function membershipAudit(membershipId: string) {
  const result = await postgres.query<{
    organization_id: string;
    ticket_id: string | null;
    actor_user_id: string | null;
    actor_type: string;
    entity_type: string;
    entity_id: string;
    event_type: string;
    payload: Record<string, unknown>;
  }>(
    `select organization_id, ticket_id, actor_user_id, actor_type,
            entity_type, entity_id, event_type, payload
       from public.audit_events
      where entity_type = 'membership' and entity_id = $1
      order by created_at asc, event_type asc`,
    [membershipId],
  );
  return result.rows;
}

async function ticketStates(ticketIds: readonly string[]) {
  const result = await postgres.query<{
    id: string;
    assignee_user_id: string | null;
    version: number;
    updated_at: Date;
  }>(
    `select id, assignee_user_id, version, updated_at
       from public.tickets where id = any($1::uuid[])`,
    [[...ticketIds]],
  );
  return new Map(result.rows.map((row) => [row.id, row]));
}

type ActorProfileLockOutcome<T> =
  { status: "resolved"; value: T } | { status: "rejected"; error: unknown };

// Holds the actor's profile row and requires the mutation to wait on that
// profile lock, not on the target row or the audit insert's profile FK.
async function runUnderActorProfileLock<T>(
  profileId: string,
  runMutation: () => Promise<T>,
): Promise<ActorProfileLockOutcome<T>> {
  const lock = new pg.Client({ connectionString: directDatabaseUrl });
  await lock.connect();
  let settled = false;
  let mutation: Promise<ActorProfileLockOutcome<T>> | undefined;
  let outcome: ActorProfileLockOutcome<T> | undefined;

  try {
    await lock.query("begin");
    await lock.query(
      "select id from public.profiles where id = $1 for update",
      [profileId],
    );
    mutation = runMutation().then(
      (value) => {
        settled = true;
        return { status: "resolved" as const, value };
      },
      (error: unknown) => {
        settled = true;
        return { status: "rejected" as const, error };
      },
    );
    await waitForApplicationLock(postgres, "tcktr", () => settled);
    const waiting = await postgres.query<{ query: string }>(
      `select query from pg_stat_activity
        where application_name = 'tcktr'
          and wait_event_type = 'Lock'
        order by query_start desc
        limit 1`,
    );
    expect(waiting.rows[0]?.query.toLowerCase()).toContain("public.profiles");
  } finally {
    await lock.query("rollback").catch(() => undefined);
    await lock.end();
    outcome = await mutation;
  }

  return outcome!;
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres });
  } finally {
    await postgres?.end();
    await getPool().end();
  }
});

describe("updateMemberRole", () => {
  it("promotes an agent to admin and writes one membership.role_changed audit event", async () => {
    const ws = await seedWorkspace();
    const result = await updateMemberRole(claimsFor(ws.ownerId), {
      organizationId: ws.orgId,
      membershipId: ws.membershipIds.agent,
      role: "admin",
      expectedRole: "agent",
    });

    expect(result).toEqual({
      membershipId: ws.membershipIds.agent,
      userId: ws.agentId,
      displayName: "Workspace Agent",
      role: "admin",
      status: "active",
    });
    expect(await membershipRow(ws.membershipIds.agent)).toEqual({
      role: "admin",
      status: "active",
    });
    const audit = await membershipAudit(ws.membershipIds.agent);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      organization_id: ws.orgId,
      ticket_id: null,
      actor_user_id: ws.ownerId,
      actor_type: "user",
      entity_type: "membership",
      entity_id: ws.membershipIds.agent,
      event_type: "membership.role_changed",
      payload: {
        displayName: "Workspace Agent",
        fromRole: "agent",
        toRole: "admin",
      },
    });
  });

  it("demotes an admin to agent as an admin and lets a self-demote write its own audit", async () => {
    const ws = await seedWorkspace();

    const demoted = await updateMemberRole(claimsFor(ws.adminId), {
      organizationId: ws.orgId,
      membershipId: ws.membershipIds.secondAdmin,
      role: "agent",
      expectedRole: "admin",
    });
    expect(demoted).toMatchObject({
      membershipId: ws.membershipIds.secondAdmin,
      role: "agent",
      status: "active",
    });
    expect(
      (await membershipAudit(ws.membershipIds.secondAdmin))[0]?.payload,
    ).toEqual({
      displayName: "Workspace Second Admin",
      fromRole: "admin",
      toRole: "agent",
    });

    const selfDemoted = await updateMemberRole(claimsFor(ws.adminId), {
      organizationId: ws.orgId,
      membershipId: ws.membershipIds.admin,
      role: "agent",
      expectedRole: "admin",
    });
    expect(selfDemoted).toMatchObject({
      membershipId: ws.membershipIds.admin,
      userId: ws.adminId,
      role: "agent",
      status: "active",
    });
    const selfAudit = await membershipAudit(ws.membershipIds.admin);
    expect(selfAudit).toHaveLength(1);
    expect(selfAudit[0]).toMatchObject({
      actor_user_id: ws.adminId,
      event_type: "membership.role_changed",
      payload: {
        displayName: "Workspace Admin",
        fromRole: "admin",
        toRole: "agent",
      },
    });
  });

  it("locks the actor profile before the target membership or audit", async () => {
    const ws = await seedWorkspace();
    const outcome = await runUnderActorProfileLock(ws.adminId, () =>
      updateMemberRole(claimsFor(ws.adminId), {
        organizationId: ws.orgId,
        membershipId: ws.membershipIds.admin,
        role: "agent",
        expectedRole: "admin",
      }),
    );

    expect(outcome.status).toBe("resolved");
    expect(await membershipRow(ws.membershipIds.admin)).toEqual({
      role: "agent",
      status: "active",
    });
  });

  it("rejects a no-op same-role request before audit and leaves the membership unchanged", async () => {
    const ws = await seedWorkspace();
    await expect(
      updateMemberRole(claimsFor(ws.ownerId), {
        organizationId: ws.orgId,
        membershipId: ws.membershipIds.agent,
        role: "agent",
        expectedRole: "agent",
      }),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).code).toBe("role_change_not_allowed");
      return true;
    });
    expect(await membershipRow(ws.membershipIds.agent)).toEqual({
      role: "agent",
      status: "active",
    });
    expect(await membershipAudit(ws.membershipIds.agent)).toHaveLength(0);
  });

  it("returns ConflictError(member_changed) for a stale same-role request and rolls back the audit", async () => {
    const ws = await seedWorkspace();
    // Concurrent actor already promoted the target to admin; stale UI submits same role.
    await postgres.query(
      "update public.memberships set role = 'admin' where id = $1",
      [ws.membershipIds.agent],
    );

    await expect(
      updateMemberRole(claimsFor(ws.ownerId), {
        organizationId: ws.orgId,
        membershipId: ws.membershipIds.agent,
        role: "admin",
        expectedRole: "agent",
      }),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).code).toBe("member_changed");
      return true;
    });
    expect(await membershipRow(ws.membershipIds.agent)).toEqual({
      role: "admin",
      status: "active",
    });
    expect(await membershipAudit(ws.membershipIds.agent)).toHaveLength(0);
  });

  it("returns ConflictError(member_changed) for a stale expectedRole and rolls back the audit", async () => {
    const ws = await seedWorkspace();
    await expect(
      updateMemberRole(claimsFor(ws.ownerId), {
        organizationId: ws.orgId,
        membershipId: ws.membershipIds.agent,
        role: "admin",
        expectedRole: "admin",
      }),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).code).toBe("member_changed");
      return true;
    });
    expect(await membershipRow(ws.membershipIds.agent)).toEqual({
      role: "agent",
      status: "active",
    });
    expect(await membershipAudit(ws.membershipIds.agent)).toHaveLength(0);
  });

  it("locks the actor profile before the target membership or audit on status changes", async () => {
    const ws = await seedWorkspace();
    const outcome = await runUnderActorProfileLock(ws.adminId, () =>
      updateMemberStatus(claimsFor(ws.adminId), {
        organizationId: ws.orgId,
        membershipId: ws.membershipIds.admin,
        action: "suspend",
        expectedStatus: "active",
      }),
    );

    expect(outcome.status).toBe("resolved");
    expect(await membershipRow(ws.membershipIds.admin)).toEqual({
      role: "admin",
      status: "suspended",
    });
  });

  it("forbids owner targets, non-admin actors and cross-organisation targets", async () => {
    const ws = await seedWorkspace();
    await expect(
      updateMemberRole(claimsFor(ws.adminId), {
        organizationId: ws.orgId,
        membershipId: ws.membershipIds.owner,
        role: "agent",
        expectedRole: "admin",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    for (const actorId of [ws.agentId, ws.customerId]) {
      await expect(
        updateMemberRole(claimsFor(actorId), {
          organizationId: ws.orgId,
          membershipId: ws.membershipIds.admin,
          role: "agent",
          expectedRole: "admin",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    }

    const otherOrgId = await seedOrganization(`Other Members Org ${run.id}`);
    const otherOwnerId = await seedProfile("Other Members Owner");
    await seedMembership(otherOrgId, otherOwnerId, "owner", "active");
    await expect(
      updateMemberRole(claimsFor(otherOwnerId), {
        organizationId: ws.orgId,
        membershipId: ws.membershipIds.admin,
        role: "agent",
        expectedRole: "admin",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      updateMemberRole(claimsFor(otherOwnerId), {
        organizationId: otherOrgId,
        membershipId: ws.membershipIds.admin,
        role: "agent",
        expectedRole: "admin",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      updateMemberRole(null, {
        organizationId: ws.orgId,
        membershipId: ws.membershipIds.admin,
        role: "agent",
        expectedRole: "admin",
      }),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  it("rejects role changes on customers, suspended members and deleted users", async () => {
    const ws = await seedWorkspace();
    const suspendedAdmin = await seedProfile("Suspended Admin");
    const suspendedMembership = await seedMembership(
      ws.orgId,
      suspendedAdmin,
      "admin",
      "suspended",
    );
    const deletedUser = await seedProfile("Original Deleted", {
      isDeleted: true,
    });
    const deletedMembership = await seedMembership(
      ws.orgId,
      deletedUser,
      "agent",
      "deleted_user",
    );

    for (const membershipId of [
      ws.membershipIds.customer,
      suspendedMembership,
      deletedMembership,
    ]) {
      await expect(
        updateMemberRole(claimsFor(ws.ownerId), {
          organizationId: ws.orgId,
          membershipId,
          role: "agent",
          expectedRole: "admin",
        }),
      ).rejects.toSatisfy((error: unknown) => {
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).code).toBe("role_change_not_allowed");
        return true;
      });
      expect(await membershipAudit(membershipId)).toHaveLength(0);
    }
  });

  it("forbids a suspended administrator and rejects malformed input", async () => {
    const ws = await seedWorkspace();
    const suspendedActor = await seedProfile("Suspended Actor");
    await seedMembership(ws.orgId, suspendedActor, "admin", "suspended");
    await expect(
      updateMemberRole(claimsFor(suspendedActor), {
        organizationId: ws.orgId,
        membershipId: ws.membershipIds.agent,
        role: "admin",
        expectedRole: "agent",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      updateMemberRole(claimsFor(ws.ownerId), {
        organizationId: ws.orgId,
        membershipId: "not-a-uuid",
        role: "admin",
        expectedRole: "agent",
      }),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).code).toBe("invalid_member_change");
      return true;
    });
    expect(await membershipAudit(ws.membershipIds.agent)).toHaveLength(0);
  });
});

describe("updateMemberStatus", () => {
  it("suspends a member, unassigns every non-closed ticket with version+1 and system audit events in the same transaction", async () => {
    const ws = await seedWorkspace();
    const openId = await seedTicket({
      organizationId: ws.orgId,
      number: 1,
      customerId: ws.customerId,
      assigneeId: ws.agentId,
      status: "open",
      version: 2,
    });
    const inProgressId = await seedTicket({
      organizationId: ws.orgId,
      number: 2,
      customerId: ws.customerId,
      assigneeId: ws.agentId,
      status: "in_progress",
    });
    const waitingId = await seedTicket({
      organizationId: ws.orgId,
      number: 3,
      customerId: ws.customerId,
      assigneeId: ws.agentId,
      status: "waiting_for_customer",
    });
    const resolvedId = await seedTicket({
      organizationId: ws.orgId,
      number: 4,
      customerId: ws.customerId,
      assigneeId: ws.agentId,
      status: "resolved",
    });
    const closedId = await seedTicket({
      organizationId: ws.orgId,
      number: 5,
      customerId: ws.customerId,
      assigneeId: ws.agentId,
      status: "closed",
      version: 5,
    });

    const result = await updateMemberStatus(claimsFor(ws.adminId), {
      organizationId: ws.orgId,
      membershipId: ws.membershipIds.agent,
      action: "suspend",
      expectedStatus: "active",
    });

    expect(result).toEqual({
      membershipId: ws.membershipIds.agent,
      userId: ws.agentId,
      displayName: "Workspace Agent",
      role: "agent",
      status: "suspended",
    });
    expect(await membershipRow(ws.membershipIds.agent)).toEqual({
      role: "agent",
      status: "suspended",
    });

    const states = await ticketStates([
      openId,
      inProgressId,
      waitingId,
      resolvedId,
      closedId,
    ]);
    expect(states.get(openId)).toMatchObject({
      assignee_user_id: null,
      version: 3,
    });
    expect(states.get(inProgressId)).toMatchObject({
      assignee_user_id: null,
      version: 2,
    });
    expect(states.get(waitingId)).toMatchObject({
      assignee_user_id: null,
      version: 2,
    });
    expect(states.get(resolvedId)).toMatchObject({
      assignee_user_id: null,
      version: 2,
    });
    expect(states.get(closedId)).toMatchObject({
      assignee_user_id: ws.agentId,
      version: 5,
    });

    const ticketAudit = await postgres.query<{
      ticket_id: string;
      actor_type: string;
      actor_user_id: string | null;
      entity_type: string;
      entity_id: string;
      event_type: string;
      payload: Record<string, unknown>;
    }>(
      `select ticket_id, actor_type, actor_user_id, entity_type, entity_id,
              event_type, payload
         from public.audit_events
        where organization_id = $1 and event_type = 'ticket.unassigned'`,
      [ws.orgId],
    );
    expect(ticketAudit.rows).toHaveLength(4);
    expect(new Set(ticketAudit.rows.map((row) => row.entity_id))).toEqual(
      new Set([openId, inProgressId, waitingId, resolvedId]),
    );
    for (const row of ticketAudit.rows) {
      expect(row).toMatchObject({
        actor_type: "system",
        actor_user_id: null,
        entity_type: "ticket",
        entity_id: row.ticket_id,
        payload: {
          from_assignee_user_id: ws.agentId,
          to_assignee_user_id: null,
        },
      });
    }

    const audit = await membershipAudit(ws.membershipIds.agent);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      organization_id: ws.orgId,
      ticket_id: null,
      actor_user_id: ws.adminId,
      actor_type: "user",
      event_type: "membership.suspended",
      payload: { displayName: "Workspace Agent" },
    });
  });

  it("suspends a former customer with an assigned historical ticket and audits the unassignment", async () => {
    const ws = await seedWorkspace();
    const ticketId = await seedTicket({
      organizationId: ws.orgId,
      number: 1,
      customerId: ws.customerId,
      assigneeId: ws.agentId,
      status: "open",
    });
    // The requester was a customer when the ticket was created, then became
    // staff; the ticket still names them as its customer.
    await postgres.query(
      "update public.memberships set role = 'agent' where id = $1",
      [ws.membershipIds.customer],
    );
    // Trusted fixture: assign the historical ticket without re-running the
    // ticket guard, so P-23 is the step under test.
    await postgres.query("begin");
    try {
      await postgres.query("set local session_replication_role = replica");
      await postgres.query(
        "update public.tickets set assignee_user_id = $1 where id = $2",
        [ws.customerId, ticketId],
      );
      await postgres.query("commit");
    } catch (error) {
      await postgres.query("rollback").catch(() => undefined);
      throw error;
    }

    const result = await updateMemberStatus(claimsFor(ws.adminId), {
      organizationId: ws.orgId,
      membershipId: ws.membershipIds.customer,
      action: "suspend",
      expectedStatus: "active",
    });

    expect(result).toMatchObject({
      membershipId: ws.membershipIds.customer,
      userId: ws.customerId,
      role: "agent",
      status: "suspended",
    });
    expect(await membershipRow(ws.membershipIds.customer)).toEqual({
      role: "agent",
      status: "suspended",
    });
    expect((await ticketStates([ticketId])).get(ticketId)).toMatchObject({
      assignee_user_id: null,
      version: 2,
    });

    const ticketAudit = await postgres.query<{
      actor_type: string;
      actor_user_id: string | null;
      event_type: string;
      payload: Record<string, unknown>;
    }>(
      `select actor_type, actor_user_id, event_type, payload
         from public.audit_events
        where ticket_id = $1 and event_type = 'ticket.unassigned'`,
      [ticketId],
    );
    expect(ticketAudit.rows).toEqual([
      {
        actor_type: "system",
        actor_user_id: null,
        event_type: "ticket.unassigned",
        payload: {
          from_assignee_user_id: ws.customerId,
          to_assignee_user_id: null,
        },
      },
    ]);
  });

  it("removes active and suspended members, and reactivates without restoring assignments", async () => {
    const ws = await seedWorkspace();
    const ticketId = await seedTicket({
      organizationId: ws.orgId,
      number: 1,
      customerId: ws.customerId,
      assigneeId: ws.agentId,
      status: "open",
    });

    const suspended = await updateMemberStatus(claimsFor(ws.ownerId), {
      organizationId: ws.orgId,
      membershipId: ws.membershipIds.agent,
      action: "suspend",
      expectedStatus: "active",
    });
    expect(suspended.status).toBe("suspended");

    const removed = await updateMemberStatus(claimsFor(ws.ownerId), {
      organizationId: ws.orgId,
      membershipId: ws.membershipIds.agent,
      action: "remove",
      expectedStatus: "suspended",
    });
    expect(removed.status).toBe("removed");

    const reactivated = await updateMemberStatus(claimsFor(ws.ownerId), {
      organizationId: ws.orgId,
      membershipId: ws.membershipIds.agent,
      action: "reactivate",
      expectedStatus: "removed",
    });
    expect(reactivated.status).toBe("active");

    const ticket = (await ticketStates([ticketId])).get(ticketId);
    expect(ticket).toMatchObject({ assignee_user_id: null, version: 2 });

    const audit = await membershipAudit(ws.membershipIds.agent);
    expect(audit.map((row) => row.event_type)).toEqual([
      "membership.suspended",
      "membership.removed",
      "membership.reactivated",
    ]);
    for (const row of audit) {
      expect(row).toMatchObject({
        actor_user_id: ws.ownerId,
        actor_type: "user",
        payload: { displayName: "Workspace Agent" },
      });
    }
  });

  it("allows self-suspend and admin-removing-admin with the audit written before the status change", async () => {
    const ws = await seedWorkspace();
    const selfTicket = await seedTicket({
      organizationId: ws.orgId,
      number: 1,
      customerId: ws.customerId,
      assigneeId: ws.adminId,
      status: "open",
    });
    const otherTicket = await seedTicket({
      organizationId: ws.orgId,
      number: 2,
      customerId: ws.customerId,
      assigneeId: ws.secondAdminId,
      status: "in_progress",
    });

    const adminRemovesAdmin = await updateMemberStatus(claimsFor(ws.adminId), {
      organizationId: ws.orgId,
      membershipId: ws.membershipIds.secondAdmin,
      action: "remove",
      expectedStatus: "active",
    });
    expect(adminRemovesAdmin.status).toBe("removed");
    expect(await membershipAudit(ws.membershipIds.secondAdmin)).toHaveLength(1);
    const otherTicketState = (await ticketStates([otherTicket])).get(
      otherTicket,
    );
    expect(otherTicketState).toMatchObject({
      assignee_user_id: null,
      version: 2,
    });

    const selfSuspended = await updateMemberStatus(claimsFor(ws.adminId), {
      organizationId: ws.orgId,
      membershipId: ws.membershipIds.admin,
      action: "suspend",
      expectedStatus: "active",
    });
    expect(selfSuspended).toMatchObject({
      membershipId: ws.membershipIds.admin,
      userId: ws.adminId,
      role: "admin",
      status: "suspended",
    });
    const selfAudit = await membershipAudit(ws.membershipIds.admin);
    expect(selfAudit).toHaveLength(1);
    expect(selfAudit[0]).toMatchObject({
      actor_user_id: ws.adminId,
      event_type: "membership.suspended",
    });
    const selfTicketState = (await ticketStates([selfTicket])).get(selfTicket);
    expect(selfTicketState).toMatchObject({
      assignee_user_id: null,
      version: 2,
    });
  });

  it("returns ConflictError(member_changed) for a stale expectedStatus with no audit or ticket change", async () => {
    const ws = await seedWorkspace();
    const ticketId = await seedTicket({
      organizationId: ws.orgId,
      number: 1,
      customerId: ws.customerId,
      assigneeId: ws.agentId,
      status: "open",
    });
    await expect(
      updateMemberStatus(claimsFor(ws.ownerId), {
        organizationId: ws.orgId,
        membershipId: ws.membershipIds.agent,
        action: "suspend",
        expectedStatus: "suspended",
      }),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).code).toBe("member_changed");
      return true;
    });
    expect(await membershipRow(ws.membershipIds.agent)).toEqual({
      role: "agent",
      status: "active",
    });
    expect(await membershipAudit(ws.membershipIds.agent)).toHaveLength(0);
    expect((await ticketStates([ticketId])).get(ticketId)).toMatchObject({
      assignee_user_id: ws.agentId,
      version: 1,
    });
  });

  it("protects the active owner, rejects illegal transitions and deleted_user targets, and hides cross-org targets", async () => {
    const ws = await seedWorkspace();
    for (const action of ["suspend", "remove", "reactivate"] as const) {
      await expect(
        updateMemberStatus(claimsFor(ws.adminId), {
          organizationId: ws.orgId,
          membershipId: ws.membershipIds.owner,
          action,
          expectedStatus: "active",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(await membershipRow(ws.membershipIds.owner)).toEqual({
      role: "owner",
      status: "active",
    });

    const deletedUser = await seedProfile("Deleted Member", {
      isDeleted: true,
    });
    const deletedMembership = await seedMembership(
      ws.orgId,
      deletedUser,
      "agent",
      "deleted_user",
    );
    for (const action of ["suspend", "remove", "reactivate"] as const) {
      await expect(
        updateMemberStatus(claimsFor(ws.ownerId), {
          organizationId: ws.orgId,
          membershipId: deletedMembership,
          action,
          expectedStatus: "deleted_user",
        }),
      ).rejects.toSatisfy((error: unknown) => {
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).code).toBe(
          "status_change_not_allowed",
        );
        return true;
      });
    }
    await expect(
      updateMemberStatus(claimsFor(ws.ownerId), {
        organizationId: ws.orgId,
        membershipId: ws.membershipIds.agent,
        action: "reactivate",
        expectedStatus: "active",
      }),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).code).toBe("status_change_not_allowed");
      return true;
    });

    const otherOrgId = await seedOrganization(`Status Other Org ${run.id}`);
    const otherOwnerId = await seedProfile("Status Other Owner");
    await seedMembership(otherOrgId, otherOwnerId, "owner", "active");
    await expect(
      updateMemberStatus(claimsFor(otherOwnerId), {
        organizationId: ws.orgId,
        membershipId: ws.membershipIds.agent,
        action: "suspend",
        expectedStatus: "active",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      updateMemberStatus(claimsFor(otherOwnerId), {
        organizationId: otherOrgId,
        membershipId: ws.membershipIds.agent,
        action: "suspend",
        expectedStatus: "active",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await membershipAudit(ws.membershipIds.owner)).toHaveLength(0);
    expect(await membershipAudit(deletedMembership)).toHaveLength(0);
  });

  it("rejects agent and customer status mutations and null claims", async () => {
    const ws = await seedWorkspace();
    for (const actorId of [ws.agentId, ws.customerId]) {
      await expect(
        updateMemberStatus(claimsFor(actorId), {
          organizationId: ws.orgId,
          membershipId: ws.membershipIds.agent,
          action: "suspend",
          expectedStatus: "active",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    }
    await expect(
      updateMemberStatus(null, {
        organizationId: ws.orgId,
        membershipId: ws.membershipIds.agent,
        action: "suspend",
        expectedStatus: "active",
      }),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
    expect(await membershipAudit(ws.membershipIds.agent)).toHaveLength(0);
  });
});

describe("listMembersForClaims", () => {
  async function seedListWorkspace() {
    const orgId = await seedOrganization(`List Members Org ${run.id}`);
    const ownerId = await seedProfile("Zed Owner");
    const members: {
      userId: string;
      membershipId: string;
      displayName: string;
      role: Role;
      status: Status;
      isDeleted?: boolean;
    }[] = [];
    const ownerMembershipId = await seedMembership(
      orgId,
      ownerId,
      "owner",
      "active",
    );
    members.push({
      userId: ownerId,
      membershipId: ownerMembershipId,
      displayName: "Zed Owner",
      role: "owner",
      status: "active",
    });

    const definitions: {
      name: string;
      role: Role;
      status: Status;
      isDeleted?: boolean;
    }[] = [
      { name: "Alice Admin", role: "admin", status: "active" },
      { name: "Bob Agent", role: "agent", status: "active" },
      { name: "Cara Customer", role: "customer", status: "active" },
      { name: "Drew Customer", role: "customer", status: "suspended" },
      { name: "Elle Removed", role: "customer", status: "removed" },
      {
        name: "Original Gone",
        role: "agent",
        status: "deleted_user",
        isDeleted: true,
      },
      { name: "Literal 50% Name", role: "agent", status: "active" },
      { name: "Order a_b reference", role: "agent", status: "active" },
      { name: "Back\\slash Name", role: "agent", status: "active" },
      { name: "Order axb reference", role: "agent", status: "active" },
      { name: "500 Club", role: "agent", status: "active" },
    ];
    for (const def of definitions) {
      const userId = await seedProfile(def.name, { isDeleted: def.isDeleted });
      const membershipId = await seedMembership(
        orgId,
        userId,
        def.role,
        def.status,
      );
      members.push({
        userId,
        membershipId,
        displayName: def.isDeleted ? "Deleted User" : def.name,
        role: def.role,
        status: def.status,
        isDeleted: def.isDeleted,
      });
    }
    return { orgId, ownerId, members };
  }

  it("pages by 8 with owner first, then display name and user id order, and reports viewer facts", async () => {
    const ws = await seedListWorkspace();
    const page1 = await listMembersForClaims(
      claimsFor(ws.ownerId),
      ws.orgId,
      parseMemberListSearchParams({}),
    );
    expect(page1).not.toBeNull();
    expect(page1?.total).toBe(12);
    expect(page1?.page).toBe(1);
    expect(page1?.pageCount).toBe(2);
    expect(page1?.viewerRole).toBe("owner");
    expect(page1?.viewerUserId).toBe(ws.ownerId);
    expect(page1?.members).toHaveLength(8);
    expect(page1?.members[0]).toMatchObject({
      displayName: "Zed Owner",
      role: "owner",
      status: "active",
    });
    const namesPage1 = page1?.members.slice(1).map((m) => m.displayName);
    expect(namesPage1).toEqual([
      "500 Club",
      "Alice Admin",
      "Back\\slash Name",
      "Bob Agent",
      "Cara Customer",
      "Drew Customer",
      "Elle Removed",
    ]);
    const deleted = page1?.members.find(
      (m) => m.displayName === "Deleted User",
    );
    expect(deleted).toBeUndefined();

    const page2 = await listMembersForClaims(
      claimsFor(ws.ownerId),
      ws.orgId,
      parseMemberListSearchParams({ page: "2" }),
    );
    expect(page2?.page).toBe(2);
    expect(page2?.members.map((m) => m.displayName)).toEqual([
      "Literal 50% Name",
      "Order a_b reference",
      "Order axb reference",
      "Deleted User",
    ]);
    expect(page2?.members[3]).toMatchObject({
      role: "agent",
      status: "deleted_user",
      displayName: "Deleted User",
    });
    expect(
      page2?.members.every(
        (m) =>
          typeof m.createdAt === "string" &&
          typeof m.profileUpdatedAt === "string" &&
          m.userId.length > 0 &&
          m.membershipId.length > 0,
      ),
    ).toBe(true);
  });

  it("escapes literal wildcard characters in display-name search", async () => {
    const ws = await seedListWorkspace();
    const filtersFor = (q: string) => parseMemberListSearchParams({ q });

    const percent = await listMembersForClaims(
      claimsFor(ws.ownerId),
      ws.orgId,
      filtersFor("50%"),
    );
    expect(percent?.members.map((m) => m.displayName)).toEqual([
      "Literal 50% Name",
    ]);

    const underscore = await listMembersForClaims(
      claimsFor(ws.ownerId),
      ws.orgId,
      filtersFor("a_b"),
    );
    expect(underscore?.members.map((m) => m.displayName)).toEqual([
      "Order a_b reference",
    ]);

    const backslash = await listMembersForClaims(
      claimsFor(ws.ownerId),
      ws.orgId,
      filtersFor("Back\\s"),
    );
    expect(backslash?.members.map((m) => m.displayName)).toEqual([
      "Back\\slash Name",
    ]);
  });

  it("applies role and status filters together and supports all four roles/statuses", async () => {
    const ws = await seedListWorkspace();
    const filtered = await listMembersForClaims(
      claimsFor(ws.ownerId),
      ws.orgId,
      parseMemberListSearchParams({ role: "agent", status: "active" }),
    );
    expect(filtered?.total).toBe(6);
    expect(
      filtered?.members.every(
        (m) => m.role === "agent" && m.status === "active",
      ),
    ).toBe(true);

    const deleted = await listMembersForClaims(
      claimsFor(ws.ownerId),
      ws.orgId,
      parseMemberListSearchParams({ status: "deleted_user" }),
    );
    expect(deleted?.members.map((m) => m.displayName)).toEqual([
      "Deleted User",
    ]);

    const ownerOnly = await listMembersForClaims(
      claimsFor(ws.ownerId),
      ws.orgId,
      parseMemberListSearchParams({ role: "owner" }),
    );
    expect(ownerOnly?.members.map((m) => m.displayName)).toEqual(["Zed Owner"]);
    expect(ownerOnly?.total).toBe(1);
  });

  it("returns null for unauthenticated, customer, suspended, removed and non-member callers but allows active staff", async () => {
    const ws = await seedListWorkspace();
    const admin = await seedProfile("List Admin");
    const agent = await seedProfile("List Agent");
    const customer = await seedProfile("List Customer");
    const suspended = await seedProfile("List Suspended");
    const removed = await seedProfile("List Removed");
    const outsider = await seedProfile("List Outsider");
    await seedMembership(ws.orgId, admin, "admin", "active");
    await seedMembership(ws.orgId, agent, "agent", "active");
    await seedMembership(ws.orgId, customer, "customer", "active");
    await seedMembership(ws.orgId, suspended, "admin", "suspended");
    await seedMembership(ws.orgId, removed, "owner", "removed");

    for (const allowed of [ws.ownerId, admin, agent]) {
      const result = await listMembersForClaims(
        claimsFor(allowed),
        ws.orgId,
        parseMemberListSearchParams({}),
      );
      expect(result).not.toBeNull();
      expect(result?.total).toBeGreaterThanOrEqual(12);
    }

    for (const denied of [customer, suspended, removed, outsider]) {
      expect(
        await listMembersForClaims(
          claimsFor(denied),
          ws.orgId,
          parseMemberListSearchParams({}),
        ),
      ).toBeNull();
    }
    expect(
      await listMembersForClaims(
        null,
        ws.orgId,
        parseMemberListSearchParams({}),
      ),
    ).toBeNull();
    expect(
      await listMembersForClaims(
        claimsFor(ws.ownerId),
        "not-a-uuid",
        parseMemberListSearchParams({}),
      ),
    ).toBeNull();
  });

  it("does not leak another organisation's members", async () => {
    const ws = await seedListWorkspace();
    const otherOrgId = await seedOrganization(`List Other Org ${run.id}`);
    const otherOwner = await seedProfile("Other List Owner");
    await seedMembership(otherOrgId, otherOwner, "owner", "active");

    const result = await listMembersForClaims(
      claimsFor(ws.ownerId),
      ws.orgId,
      parseMemberListSearchParams({}),
    );
    expect(result?.members.some((m) => m.userId === otherOwner)).toBe(false);
    expect(result?.total).toBe(12);
  });
});
