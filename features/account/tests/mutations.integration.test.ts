import pg from "pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { getPool } from "@/lib/db/client";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from "@/lib/observability/errors";
import {
  createIntegrationAdminClient,
  createIntegrationRun,
} from "@/tests/support/integration-run";
import { sqlState } from "@/tests/support/attachments";
import { requiredEnv } from "@/tests/support/env";
import { AccountDeletionIncompleteError } from "@/features/account/domain";
import {
  deleteOwnAccount,
  removeOwnAvatar,
  updateOwnProfile,
  uploadOwnAvatar,
} from "@/features/account/mutations";
import {
  getAccountOverviewForClaims,
  getVisibleAvatarPathForClaims,
} from "@/features/account/queries";
import type { DeleteAccountInput } from "@/features/account/schemas";
import { claimsFor } from "@/tests/support/attachments";

const adminMocks = vi.hoisted(() => ({
  deleteAuthUser: vi.fn(),
}));
const storageMocks = vi.hoisted(() => ({
  uploadAvatarObject: vi.fn(),
  removeAvatarObject: vi.fn(),
}));

vi.mock("@/lib/auth/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/admin")>();
  adminMocks.deleteAuthUser.mockImplementation((userId: string) =>
    actual.deleteAuthUser(userId),
  );
  return { ...actual, deleteAuthUser: adminMocks.deleteAuthUser };
});

vi.mock("@/lib/storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/storage")>();
  storageMocks.uploadAvatarObject.mockImplementation(
    (input: Parameters<typeof actual.uploadAvatarObject>[0]) =>
      actual.uploadAvatarObject(input),
  );
  storageMocks.removeAvatarObject.mockImplementation((path: string) =>
    actual.removeAvatarObject(path),
  );
  return {
    ...actual,
    uploadAvatarObject: storageMocks.uploadAvatarObject,
    removeAvatarObject: storageMocks.removeAvatarObject,
  };
});

const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
const run = createIntegrationRun("account-mutations");
const admin = createIntegrationAdminClient();

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_BYTES = (() => {
  const bytes = new Uint8Array(16);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  bytes.set(new TextEncoder().encode("WEBP"), 8);
  return bytes;
})();

let postgres: pg.Client;

async function seedProfile(
  displayName = "Account User",
  avatarPath: string | null = null,
): Promise<string> {
  const id = run.uuid();
  run.trackProfile(id);
  await postgres.query(
    "insert into public.profiles (id, display_name, avatar_path) values ($1, $2, $3)",
    [id, displayName, avatarPath],
  );
  return id;
}

async function seedOrganization(name: string): Promise<{
  id: string;
  name: string;
  slug: string;
}> {
  const id = run.uuid();
  const slug = run.slug("account");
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
  return { id, name, slug };
}

async function seedMembership(
  organizationId: string,
  userId: string,
  role: "owner" | "admin" | "agent" | "customer",
  status: "active" | "suspended" | "removed" | "deleted_user",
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
  assigneeId: string | null;
  status:
    "open" | "in_progress" | "waiting_for_customer" | "resolved" | "closed";
  version?: number;
}): Promise<string> {
  const id = run.uuid();
  run.track("tickets", id);
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, assignee_user_id,
        subject, status, version, updated_at)
     values ($1, $2, $3, $4, $5, 'Account fixture ticket', $6, $7, '2026-01-01T00:00:00Z')`,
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

async function auditForOrganization(organizationId: string) {
  const result = await postgres.query<{
    ticket_id: string | null;
    actor_user_id: string | null;
    actor_type: string;
    entity_type: string;
    entity_id: string;
    event_type: string;
    payload: Record<string, unknown>;
  }>(
    `select ticket_id, actor_user_id, actor_type, entity_type, entity_id,
            event_type, payload
       from public.audit_events
      where organization_id = $1
      order by created_at asc, event_type asc, entity_id asc`,
    [organizationId],
  );
  return result.rows;
}

function confirmation(email: string): DeleteAccountInput {
  return { confirmation: email };
}

function errorChainText(error: unknown): string {
  const messages: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (typeof current === "object" && current !== null) {
      const message = (current as { message?: unknown }).message;
      if (typeof message === "string") messages.push(message);
      current = (current as { cause?: unknown }).cause;
    } else {
      break;
    }
  }
  return messages.join(" | ");
}

async function trackCurrentAvatar(userId: string): Promise<string> {
  const row = await postgres.query<{ avatar_path: string }>(
    "select avatar_path from public.profiles where id = $1",
    [userId],
  );
  return run.trackAvatarPath(row.rows[0].avatar_path);
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

beforeEach(() => {
  adminMocks.deleteAuthUser.mockClear();
  storageMocks.uploadAvatarObject.mockClear();
  storageMocks.removeAvatarObject.mockClear();
});

afterAll(async () => {
  try {
    await run.cleanup({ db: postgres, admin });
  } finally {
    await postgres?.end();
    await getPool().end();
  }
});

describe("deleteOwnAccount feature operation", () => {
  it("anonymises a non-owner, marks memberships deleted_user, unassigns every non-closed ticket, revokes sent invitations and retains history", async () => {
    const email = "deleter@example.test";
    const caller = await seedProfile("Deleting Staff");
    const ownerA = await seedProfile("Owner A");
    const ownerB = await seedProfile("Owner B");
    const ownerC = await seedProfile("Owner C");
    const ownerD = await seedProfile("Owner D");
    const customerA = await seedProfile("Customer A");
    const customerB = await seedProfile("Customer B");
    const otherInviter = await seedProfile("Other Inviter");

    const orgA = await seedOrganization("Deletion Org A");
    const orgB = await seedOrganization("Deletion Org B");
    const orgC = await seedOrganization("Deletion Org C");
    const orgD = await seedOrganization("Deletion Org D");

    await seedMembership(orgA.id, ownerA, "owner", "active");
    await seedMembership(orgB.id, ownerB, "owner", "active");
    await seedMembership(orgC.id, ownerC, "owner", "active");
    await seedMembership(orgD.id, ownerD, "owner", "active");
    await seedMembership(orgA.id, customerA, "customer", "active");
    await seedMembership(orgB.id, customerB, "customer", "active");

    const membershipA = await seedMembership(
      orgA.id,
      caller,
      "admin",
      "active",
    );
    const membershipB = await seedMembership(
      orgB.id,
      caller,
      "agent",
      "active",
    );
    const membershipC = await seedMembership(
      orgC.id,
      caller,
      "agent",
      "suspended",
    );
    await seedMembership(orgD.id, caller, "customer", "deleted_user");

    // Give the caller an avatar path and an old profile timestamp.
    await postgres.query(
      "update public.profiles set avatar_path = $2, updated_at = '2026-01-01T00:00:00Z' where id = $1",
      [caller, `${caller}/old-avatar.png`],
    );

    // Four non-closed tickets and one closed ticket in org A; one open in org B.
    const openId = await seedTicket({
      organizationId: orgA.id,
      number: 1,
      customerId: customerA,
      assigneeId: caller,
      status: "open",
      version: 2,
    });
    const inProgressId = await seedTicket({
      organizationId: orgA.id,
      number: 2,
      customerId: customerA,
      assigneeId: caller,
      status: "in_progress",
    });
    const waitingId = await seedTicket({
      organizationId: orgA.id,
      number: 3,
      customerId: customerA,
      assigneeId: caller,
      status: "waiting_for_customer",
    });
    const resolvedId = await seedTicket({
      organizationId: orgA.id,
      number: 4,
      customerId: customerA,
      assigneeId: caller,
      status: "resolved",
    });
    const closedId = await seedTicket({
      organizationId: orgA.id,
      number: 5,
      customerId: customerA,
      assigneeId: caller,
      status: "closed",
      version: 4,
    });
    const orgBOpenId = await seedTicket({
      organizationId: orgB.id,
      number: 1,
      customerId: customerB,
      assigneeId: caller,
      status: "open",
      version: 7,
    });

    // Retained history authored by the caller.
    const messageId = run.uuid();
    run.track("messages", messageId);
    await postgres.query(
      `insert into public.messages (id, organization_id, ticket_id, author_user_id, visibility, body)
       values ($1, $2, $3, $4, 'public', 'History stays')`,
      [messageId, orgA.id, openId, caller],
    );

    // Invitations sent by the caller: pending, expired-but-pending, revoked,
    // accepted, plus a pending one sent by someone else.
    const pendingInvite = run.uuid();
    const expiryInvite = run.uuid();
    const revokedInvite = run.uuid();
    const acceptedInvite = run.uuid();
    const otherPendingInvite = run.uuid();
    run.track("invitations", pendingInvite);
    run.track("invitations", expiryInvite);
    run.track("invitations", revokedInvite);
    run.track("invitations", acceptedInvite);
    run.track("invitations", otherPendingInvite);
    await postgres.query(
      `insert into public.invitations
         (id, organization_id, email, role, token_hash, expires_at, accepted_at, revoked_at, invited_by)
       values
         ($1, $6, 'pending@example.test', 'agent', $7, now() + interval '7 days', null, null, $8),
         ($2, $6, 'expired@example.test', 'customer', $9, now() - interval '1 day', null, null, $8),
         ($3, $6, 'revoked@example.test', 'customer', $10, now() + interval '7 days', null, now(), $8),
         ($4, $6, 'accepted@example.test', 'customer', $11, now() + interval '7 days', now(), null, $8),
         ($5, $6, 'other@example.test', 'customer', $12, now() + interval '7 days', null, null, $13)`,
      [
        pendingInvite,
        expiryInvite,
        revokedInvite,
        acceptedInvite,
        otherPendingInvite,
        orgA.id,
        `token-pending-${run.id}`,
        caller,
        `token-expired-${run.id}`,
        `token-revoked-${run.id}`,
        `token-accepted-${run.id}`,
        `token-other-${run.id}`,
        otherInviter,
      ],
    );

    const result = await deleteOwnAccount(
      claimsFor(caller),
      confirmation(email),
      email,
    );

    expect(result).toEqual({ status: "deleted" });
    expect(adminMocks.deleteAuthUser).toHaveBeenCalledTimes(1);
    expect(adminMocks.deleteAuthUser).toHaveBeenCalledWith(caller);
    expect(storageMocks.removeAvatarObject).toHaveBeenCalledWith(
      `${caller}/old-avatar.png`,
    );

    const profile = await postgres.query<{
      display_name: string;
      avatar_path: string | null;
      is_deleted: boolean;
      updated_at: Date;
    }>(
      "select display_name, avatar_path, is_deleted, updated_at from public.profiles where id = $1",
      [caller],
    );
    expect(profile.rows[0]).toMatchObject({
      display_name: "Deleted User",
      avatar_path: null,
      is_deleted: true,
    });
    expect(new Date(profile.rows[0].updated_at).getTime()).toBeGreaterThan(
      new Date("2026-01-01T00:00:00Z").getTime(),
    );

    const memberships = await postgres.query<{ id: string; status: string }>(
      "select id, status from public.memberships where user_id = $1 order by id",
      [caller],
    );
    expect(memberships.rows).toHaveLength(4);
    expect(memberships.rows.every((row) => row.status === "deleted_user")).toBe(
      true,
    );

    const tickets = await postgres.query<{
      id: string;
      assignee_user_id: string | null;
      version: number;
      updated_at: Date;
    }>(
      `select id, assignee_user_id, version, updated_at
         from public.tickets where id = any($1::uuid[])`,
      [[openId, inProgressId, waitingId, resolvedId, closedId, orgBOpenId]],
    );
    const byTicket = new Map(tickets.rows.map((row) => [row.id, row]));

    expect(byTicket.get(openId)).toMatchObject({
      assignee_user_id: null,
      version: 3,
    });
    expect(byTicket.get(inProgressId)).toMatchObject({
      assignee_user_id: null,
      version: 2,
    });
    expect(byTicket.get(waitingId)).toMatchObject({
      assignee_user_id: null,
      version: 2,
    });
    expect(byTicket.get(resolvedId)).toMatchObject({
      assignee_user_id: null,
      version: 2,
    });
    expect(byTicket.get(orgBOpenId)).toMatchObject({
      assignee_user_id: null,
      version: 8,
    });
    expect(byTicket.get(closedId)).toMatchObject({
      assignee_user_id: caller,
      version: 4,
    });

    const auditA = await auditForOrganization(orgA.id);
    const unassigned = auditA.filter(
      (row) => row.event_type === "ticket.unassigned",
    );
    expect(unassigned).toHaveLength(4);
    const unassignedTicketIds = new Set(unassigned.map((row) => row.ticket_id));
    expect(unassignedTicketIds).toEqual(
      new Set([openId, inProgressId, waitingId, resolvedId]),
    );
    for (const row of unassigned) {
      expect(row).toMatchObject({
        actor_type: "system",
        actor_user_id: null,
        entity_type: "ticket",
        entity_id: row.ticket_id,
        payload: {
          from_assignee_user_id: caller,
          to_assignee_user_id: null,
        },
      });
    }
    const auditB = await auditForOrganization(orgB.id);
    expect(
      auditB.filter((row) => row.event_type === "ticket.unassigned"),
    ).toHaveLength(1);
    const auditC = await auditForOrganization(orgC.id);
    expect(auditC.map((row) => row.event_type)).toEqual([
      "membership.account_deleted",
    ]);

    const membershipDeleted = [...auditA, ...auditB, ...auditC].filter(
      (row) => row.event_type === "membership.account_deleted",
    );
    expect(membershipDeleted.map((row) => row.entity_id).sort()).toEqual(
      [membershipA, membershipB, membershipC].sort(),
    );
    for (const row of membershipDeleted) {
      expect(row).toMatchObject({
        ticket_id: null,
        actor_type: "user",
        actor_user_id: caller,
        entity_type: "membership",
        payload: { displayName: "Deleted User" },
      });
    }

    const invitationRows = await postgres.query<{
      id: string;
      revoked_at: Date | null;
    }>(
      `select id, revoked_at from public.invitations where id = any($1::uuid[])`,
      [
        [
          pendingInvite,
          expiryInvite,
          revokedInvite,
          acceptedInvite,
          otherPendingInvite,
        ],
      ],
    );
    const revokedById = new Map(
      invitationRows.rows.map((row) => [row.id, row.revoked_at]),
    );
    expect(revokedById.get(pendingInvite)).not.toBeNull();
    expect(revokedById.get(expiryInvite)).not.toBeNull();
    expect(revokedById.get(revokedInvite)).not.toBeNull();
    expect(revokedById.get(acceptedInvite)).toBeNull();
    expect(revokedById.get(otherPendingInvite)).toBeNull();

    const invitationEvents = auditA.filter(
      (row) => row.event_type === "invitation.revoked",
    );
    expect(invitationEvents.map((row) => row.entity_id).sort()).toEqual(
      [pendingInvite, expiryInvite].sort(),
    );
    for (const row of invitationEvents) {
      expect(row).toMatchObject({
        ticket_id: null,
        actor_type: "system",
        actor_user_id: null,
        entity_type: "invitation",
      });
      expect(row.payload).toEqual(
        row.entity_id === pendingInvite
          ? { email: "pending@example.test", role: "agent" }
          : { email: "expired@example.test", role: "customer" },
      );
    }

    // History stays.
    const message = await postgres.query(
      "select id from public.messages where id = $1",
      [messageId],
    );
    expect(message.rowCount).toBe(1);
    const deletedProfile = await postgres.query(
      "select id from public.profiles where id = $1",
      [caller],
    );
    expect(deletedProfile.rowCount).toBe(1);
  });

  it("blocks an active owner with sorted organisation names and writes nothing", async () => {
    const email = "owner@example.test";
    const caller = await seedProfile(
      "Blocked Owner",
      `${run.uuid()}/avatar.png`,
    );
    const otherOwner = await seedProfile("Other Owner");
    const otherCustomer = await seedProfile("Other Customer");

    const zulu = await seedOrganization("Zulu Tickets");
    const alpha = await seedOrganization("Alpha Support");
    const other = await seedOrganization("Other Org");

    // Insert the owner rows in an order that is not name-sorted.
    await seedMembership(alpha.id, caller, "owner", "active");
    await seedMembership(zulu.id, caller, "owner", "active");
    await seedMembership(alpha.id, otherOwner, "admin", "active");
    await seedMembership(zulu.id, otherOwner, "admin", "active");
    await seedMembership(other.id, otherOwner, "owner", "active");
    await seedMembership(other.id, otherCustomer, "customer", "active");
    await seedMembership(other.id, caller, "agent", "active");

    const pending = run.uuid();
    run.track("invitations", pending);
    await postgres.query(
      `insert into public.invitations
         (id, organization_id, email, role, token_hash, invited_by)
       values ($1, $2, 'owner-pending@example.test', 'agent', $3, $4)`,
      [pending, other.id, `token-owner-${run.id}`, caller],
    );
    const assignedTicket = await seedTicket({
      organizationId: other.id,
      number: 1,
      customerId: otherCustomer,
      assigneeId: caller,
      status: "open",
    });
    const before = await postgres.query<{
      display_name: string;
      avatar_path: string | null;
      is_deleted: boolean;
    }>(
      "select display_name, avatar_path, is_deleted from public.profiles where id = $1",
      [caller],
    );

    const result = await deleteOwnAccount(
      claimsFor(caller),
      confirmation(email),
      email,
    );

    expect(result).toEqual({
      status: "owner_blocked",
      organizationNames: ["Alpha Support", "Zulu Tickets"],
    });
    expect(adminMocks.deleteAuthUser).not.toHaveBeenCalled();
    expect(storageMocks.removeAvatarObject).not.toHaveBeenCalled();

    const after = await postgres.query<{
      display_name: string;
      avatar_path: string | null;
      is_deleted: boolean;
    }>(
      "select display_name, avatar_path, is_deleted from public.profiles where id = $1",
      [caller],
    );
    expect(after.rows[0]).toEqual(before.rows[0]);

    const memberships = await postgres.query<{ status: string }>(
      "select status from public.memberships where user_id = $1",
      [caller],
    );
    expect(memberships.rows.every((row) => row.status === "active")).toBe(true);

    const ticket = await postgres.query<{
      assignee_user_id: string | null;
      version: number;
    }>("select assignee_user_id, version from public.tickets where id = $1", [
      assignedTicket,
    ]);
    expect(ticket.rows[0]).toEqual({ assignee_user_id: caller, version: 1 });

    const invitation = await postgres.query<{ revoked_at: Date | null }>(
      "select revoked_at from public.invitations where id = $1",
      [pending],
    );
    expect(invitation.rows[0].revoked_at).toBeNull();

    for (const orgId of [alpha.id, zulu.id, other.id]) {
      expect(await auditForOrganization(orgId)).toHaveLength(0);
    }
  });

  it("raises 23514 account_deletion_inactive_assignment with no writes when a stale non-active membership has a non-closed assigned ticket", async () => {
    const email = "stale@example.test";
    const caller = await seedProfile("Stale Assignee");
    const owner = await seedProfile("Owner");
    const customer = await seedProfile("Customer");
    const org = await seedOrganization("Stale Org");
    await seedMembership(org.id, owner, "owner", "active");
    await seedMembership(org.id, customer, "customer", "active");
    await seedMembership(org.id, caller, "agent", "active");
    const ticketId = await seedTicket({
      organizationId: org.id,
      number: 1,
      customerId: customer,
      assigneeId: caller,
      status: "in_progress",
    });
    // Trusted fixture: suspend the membership without firing P-23, leaving the
    // stale assignment behind.
    await postgres.query("begin");
    await postgres.query("set local session_replication_role = replica");
    await postgres.query(
      "update public.memberships set status = 'suspended' where organization_id = $1 and user_id = $2",
      [org.id, caller],
    );
    await postgres.query("commit");

    await expect(
      deleteOwnAccount(claimsFor(caller), confirmation(email), email),
    ).rejects.toSatisfy((error: unknown) => {
      expect(sqlState(error)).toBe("23514");
      expect(errorChainText(error)).toContain(
        "account_deletion_inactive_assignment",
      );
      return true;
    });

    expect(adminMocks.deleteAuthUser).not.toHaveBeenCalled();
    expect(storageMocks.removeAvatarObject).not.toHaveBeenCalled();
    const profile = await postgres.query<{
      display_name: string;
      is_deleted: boolean;
    }>("select display_name, is_deleted from public.profiles where id = $1", [
      caller,
    ]);
    expect(profile.rows[0]).toEqual({
      display_name: "Stale Assignee",
      is_deleted: false,
    });
    const membership = await postgres.query<{ status: string }>(
      "select status from public.memberships where organization_id = $1 and user_id = $2",
      [org.id, caller],
    );
    expect(membership.rows[0].status).toBe("suspended");
    const ticket = await postgres.query<{
      assignee_user_id: string | null;
      version: number;
    }>("select assignee_user_id, version from public.tickets where id = $1", [
      ticketId,
    ]);
    expect(ticket.rows[0]).toEqual({ assignee_user_id: caller, version: 1 });
    expect(await auditForOrganization(org.id)).toHaveLength(0);
  });

  it("raises 28000 on null claims in P-7 and rejects missing input claims", async () => {
    await expect(
      withUserTransaction(null, (tx) =>
        tx.execute("select * from private.delete_account()", "objects"),
      ),
    ).rejects.toSatisfy((error: unknown) => sqlState(error) === "28000");
    await expect(
      deleteOwnAccount(
        null,
        confirmation("someone@example.test"),
        "someone@example.test",
      ),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  it("rejects an inexact confirmation with a coded ValidationError before touching anything", async () => {
    const caller = await seedProfile("Typed Confirm");
    const email = "typed@example.test";
    await expect(
      deleteOwnAccount(claimsFor(caller), { confirmation: "wrong" }, email),
    ).rejects.toMatchObject({
      name: "ValidationError",
      code: "confirmation_mismatch",
      params: {},
    });
    const profile = await postgres.query<{ is_deleted: boolean }>(
      "select is_deleted from public.profiles where id = $1",
      [caller],
    );
    expect(profile.rows[0].is_deleted).toBe(false);
    expect(adminMocks.deleteAuthUser).not.toHaveBeenCalled();
  });

  it("completes retry after auth-admin failure without duplicating side effects", async () => {
    const email = "retry@example.test";
    const caller = await seedProfile("Retry User");
    const owner = await seedProfile("Retry Owner");
    const customer = await seedProfile("Retry Customer");
    const org = await seedOrganization("Retry Org");
    await seedMembership(org.id, owner, "owner", "active");
    await seedMembership(org.id, customer, "customer", "active");
    const membershipId = await seedMembership(
      org.id,
      caller,
      "agent",
      "active",
    );
    const ticketId = await seedTicket({
      organizationId: org.id,
      number: 1,
      customerId: customer,
      assigneeId: caller,
      status: "open",
    });
    const invite = run.uuid();
    run.track("invitations", invite);
    await postgres.query(
      `insert into public.invitations
         (id, organization_id, email, role, token_hash, invited_by)
       values ($1, $2, 'retry-invite@example.test', 'customer', $3, $4)`,
      [invite, org.id, `token-retry-${run.id}`, caller],
    );

    adminMocks.deleteAuthUser.mockRejectedValueOnce(
      new Error("auth admin temporarily unavailable"),
    );

    await expect(
      deleteOwnAccount(claimsFor(caller), confirmation(email), email),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(AccountDeletionIncompleteError);
      expect(error).toMatchObject({ code: "deletion_incomplete", params: {} });
      return true;
    });

    // P-7 committed before the auth failure.
    const profile = await postgres.query<{
      is_deleted: boolean;
      display_name: string;
      updated_at: Date;
      xmin: string;
    }>(
      "select is_deleted, display_name, updated_at, xmin::text as xmin from public.profiles where id = $1",
      [caller],
    );
    expect(profile.rows[0]).toMatchObject({
      is_deleted: true,
      display_name: "Deleted User",
    });
    expect(
      (
        await postgres.query<{ status: string }>(
          "select status from public.memberships where id = $1",
          [membershipId],
        )
      ).rows[0].status,
    ).toBe("deleted_user");
    const ticket = await postgres.query<{
      assignee_user_id: string | null;
      version: number;
    }>("select assignee_user_id, version from public.tickets where id = $1", [
      ticketId,
    ]);
    expect(ticket.rows[0]).toEqual({ assignee_user_id: null, version: 2 });
    const auditBefore = await auditForOrganization(org.id);
    expect(
      auditBefore.filter((r) => r.event_type === "membership.account_deleted"),
    ).toHaveLength(1);
    expect(
      auditBefore.filter((r) => r.event_type === "ticket.unassigned"),
    ).toHaveLength(1);
    expect(
      auditBefore.filter((r) => r.event_type === "invitation.revoked"),
    ).toHaveLength(1);

    // Retry succeeds and writes no duplicate audit or changes.
    const result = await deleteOwnAccount(
      claimsFor(caller),
      confirmation(email),
      email,
    );
    expect(result).toEqual({ status: "deleted" });
    expect(adminMocks.deleteAuthUser).toHaveBeenCalledTimes(2);
    const auditAfter = await auditForOrganization(org.id);
    expect(auditAfter).toHaveLength(auditBefore.length);
    const profileAfter = await postgres.query<{
      updated_at: Date;
      xmin: string;
    }>(
      "select updated_at, xmin::text as xmin from public.profiles where id = $1",
      [caller],
    );
    expect(profileAfter.rows[0]).toEqual({
      updated_at: profile.rows[0].updated_at,
      xmin: profile.rows[0].xmin,
    });
  });

  it("stays on the recovery path across repeated auth failures without another P-7 write", async () => {
    const email = "repeat-retry@example.test";
    const caller = await seedProfile("Repeat Retry User");
    const owner = await seedProfile("Repeat Retry Owner");
    const customer = await seedProfile("Repeat Retry Customer");
    const org = await seedOrganization("Repeat Retry Org");
    await seedMembership(org.id, owner, "owner", "active");
    await seedMembership(org.id, customer, "customer", "active");
    const membershipId = await seedMembership(
      org.id,
      caller,
      "agent",
      "active",
    );
    const ticketId = await seedTicket({
      organizationId: org.id,
      number: 1,
      customerId: customer,
      assigneeId: caller,
      status: "open",
    });

    adminMocks.deleteAuthUser
      .mockRejectedValueOnce(new Error("auth admin down"))
      .mockRejectedValueOnce(new Error("auth admin still down"))
      .mockResolvedValueOnce(undefined);

    await expect(
      deleteOwnAccount(claimsFor(caller), confirmation(email), email),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(AccountDeletionIncompleteError);
      expect(error).toMatchObject({ code: "deletion_incomplete", params: {} });
      return true;
    });

    const afterFirst = await postgres.query<{
      updated_at: Date;
      xmin: string;
    }>(
      "select updated_at, xmin::text as xmin from public.profiles where id = $1",
      [caller],
    );
    const auditAfterFirst = await auditForOrganization(org.id);

    await expect(
      deleteOwnAccount(claimsFor(caller), confirmation(email), email),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(AccountDeletionIncompleteError);
      expect(error).toMatchObject({ code: "deletion_incomplete", params: {} });
      return true;
    });

    const afterSecond = await postgres.query<{
      updated_at: Date;
      xmin: string;
    }>(
      "select updated_at, xmin::text as xmin from public.profiles where id = $1",
      [caller],
    );
    expect(afterSecond.rows[0]).toEqual(afterFirst.rows[0]);
    expect(await auditForOrganization(org.id)).toEqual(auditAfterFirst);
    expect(
      (
        await postgres.query<{ status: string }>(
          "select status from public.memberships where id = $1",
          [membershipId],
        )
      ).rows[0].status,
    ).toBe("deleted_user");
    expect(
      (
        await postgres.query<{ assignee_user_id: string | null }>(
          "select assignee_user_id from public.tickets where id = $1",
          [ticketId],
        )
      ).rows[0].assignee_user_id,
    ).toBeNull();

    await expect(
      deleteOwnAccount(claimsFor(caller), confirmation(email), email),
    ).resolves.toEqual({ status: "deleted" });
    expect(adminMocks.deleteAuthUser).toHaveBeenCalledTimes(3);
    const finalProfile = await postgres.query<{
      updated_at: Date;
      xmin: string;
    }>(
      "select updated_at, xmin::text as xmin from public.profiles where id = $1",
      [caller],
    );
    expect(finalProfile.rows[0]).toEqual(afterFirst.rows[0]);
  });
});

describe("updateOwnProfile feature operation", () => {
  it("trims and saves the display name", async () => {
    const userId = await seedProfile("Old Name");
    const result = await updateOwnProfile(claimsFor(userId), {
      displayName: "  New Name  ",
    });
    expect(result).toEqual({ displayName: "New Name" });
    const row = await postgres.query<{ display_name: string }>(
      "select display_name from public.profiles where id = $1",
      [userId],
    );
    expect(row.rows[0].display_name).toBe("New Name");
  });

  it("rejects invalid input, missing claims, missing profiles and deleted profiles", async () => {
    await expect(
      updateOwnProfile(null, { displayName: "Name" }),
    ).rejects.toBeInstanceOf(UnauthenticatedError);

    const userId = await seedProfile("Valid Name");
    await expect(
      updateOwnProfile(claimsFor(userId), { displayName: "   " }),
    ).rejects.toMatchObject({
      name: "ValidationError",
      code: "display_name_required",
      params: {},
    });

    const missing = run.uuid();
    await expect(
      updateOwnProfile(claimsFor(missing), { displayName: "Name" }),
    ).rejects.toBeInstanceOf(NotFoundError);

    const deletedId = await seedProfile("Deleted Profile");
    await postgres.query(
      "update public.profiles set is_deleted = true, display_name = 'Deleted User' where id = $1",
      [deletedId],
    );
    await expect(
      updateOwnProfile(claimsFor(deletedId), { displayName: "Name" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    const row = await postgres.query<{ display_name: string }>(
      "select display_name from public.profiles where id = $1",
      [deletedId],
    );
    expect(row.rows[0].display_name).toBe("Deleted User");
  });
});

describe("avatar feature operation", () => {
  it("uploads a valid avatar, updates the profile and reports the avatar URL", async () => {
    const userId = await seedProfile("Avatar User");
    const file = new File([PNG_BYTES], "avatar.png", { type: "image/png" });

    const result = await uploadOwnAvatar(claimsFor(userId), file);

    expect(storageMocks.uploadAvatarObject).toHaveBeenCalledTimes(1);
    const path = await trackCurrentAvatar(userId);
    expect(result).toEqual({
      avatarUrl: `/api/avatars/${userId}?v=${encodeURIComponent(path)}`,
    });
    expect(path).toMatch(new RegExp(`^${userId}/[0-9a-f-]{36}$`));
    expect(await getVisibleAvatarPathForClaims(claimsFor(userId), userId)).toBe(
      path,
    );
  });

  it("versioned avatar URL changes on replacement and matches the account overview", async () => {
    const userId = await seedProfile("Avatar Versioning");
    const first = await uploadOwnAvatar(
      claimsFor(userId),
      new File([PNG_BYTES], "first.png", { type: "image/png" }),
    );
    const firstPath = await trackCurrentAvatar(userId);
    const second = await uploadOwnAvatar(
      claimsFor(userId),
      new File([JPEG_BYTES], "second.jpg", { type: "image/jpeg" }),
    );
    const secondPath = await trackCurrentAvatar(userId);

    expect(secondPath).not.toBe(firstPath);
    expect(second.avatarUrl).not.toBe(first.avatarUrl);
    expect(second.avatarUrl).toBe(
      `/api/avatars/${userId}?v=${encodeURIComponent(secondPath)}`,
    );
    const overview = await getAccountOverviewForClaims(claimsFor(userId));
    expect(overview?.avatarUrl).toBe(second.avatarUrl);
    expect(overview?.avatarUrl).not.toBe(first.avatarUrl);
  });

  it("accepts JPEG and WebP bytes too", async () => {
    const userId = await seedProfile("Avatar Formats");
    for (const [bytes, type] of [
      [JPEG_BYTES, "image/jpeg"],
      [WEBP_BYTES, "image/webp"],
    ] as const) {
      const result = await uploadOwnAvatar(
        claimsFor(userId),
        new File([bytes], "avatar", { type }),
      );
      const path = await trackCurrentAvatar(userId);
      expect(result.avatarUrl).toBe(
        `/api/avatars/${userId}?v=${encodeURIComponent(path)}`,
      );
    }
  });

  it("rejects oversize, wrong type and mismatched magic bytes before uploading", async () => {
    const userId = await seedProfile("Avatar Rejections");
    const cases: Array<[File, string]> = [
      [
        new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.png", {
          type: "image/png",
        }),
        "avatar_too_large",
      ],
      [
        new File([PNG_BYTES], "avatar.gif", { type: "image/gif" }),
        "avatar_invalid_type",
      ],
      [
        new File([PNG_BYTES], "avatar.svg", { type: "image/svg+xml" }),
        "avatar_invalid_type",
      ],
      [
        new File([JPEG_BYTES], "lying.png", { type: "image/png" }),
        "avatar_signature_mismatch",
      ],
      [
        new File([new Uint8Array()], "empty.png", { type: "image/png" }),
        "avatar_invalid_type",
      ],
    ];
    for (const [file, code] of cases) {
      await expect(
        uploadOwnAvatar(claimsFor(userId), file),
      ).rejects.toMatchObject({ name: "ValidationError", code, params: {} });
    }
    expect(storageMocks.uploadAvatarObject).not.toHaveBeenCalled();
    const row = await postgres.query<{ avatar_path: string | null }>(
      "select avatar_path from public.profiles where id = $1",
      [userId],
    );
    expect(row.rows[0].avatar_path).toBeNull();
  });

  it("removes the new object when the DB update fails (deleted profile)", async () => {
    const userId = await seedProfile("Deleted Avatar User");
    await postgres.query(
      "update public.profiles set is_deleted = true, display_name = 'Deleted User' where id = $1",
      [userId],
    );
    const file = new File([PNG_BYTES], "avatar.png", { type: "image/png" });
    await expect(
      uploadOwnAvatar(claimsFor(userId), file),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(storageMocks.uploadAvatarObject).toHaveBeenCalledTimes(1);
    expect(storageMocks.removeAvatarObject).toHaveBeenCalledTimes(1);
    const uploadedPath = storageMocks.uploadAvatarObject.mock.results[0]?.value;
    const resolved = await uploadedPath;
    expect(storageMocks.removeAvatarObject).toHaveBeenCalledWith(resolved.path);
  });

  it("deletes the old object best-effort after a successful replacement and ignore cleanup failure", async () => {
    const userId = await seedProfile("Avatar Replace");
    const first = await uploadOwnAvatar(
      claimsFor(userId),
      new File([PNG_BYTES], "avatar.png", { type: "image/png" }),
    );
    const firstPath = await trackCurrentAvatar(userId);
    expect(first.avatarUrl).toBe(
      `/api/avatars/${userId}?v=${encodeURIComponent(firstPath)}`,
    );

    storageMocks.removeAvatarObject.mockRejectedValueOnce(
      new Error("old object delete failed"),
    );

    const replaced = await uploadOwnAvatar(
      claimsFor(userId),
      new File([JPEG_BYTES], "avatar.jpg", { type: "image/jpeg" }),
    );
    expect(storageMocks.removeAvatarObject).toHaveBeenCalledWith(firstPath);

    const row = await postgres.query<{ avatar_path: string }>(
      "select avatar_path from public.profiles where id = $1",
      [userId],
    );
    expect(row.rows[0].avatar_path).not.toBe(firstPath);
    expect(replaced).toEqual({
      avatarUrl: `/api/avatars/${userId}?v=${encodeURIComponent(row.rows[0].avatar_path)}`,
    });
    await trackCurrentAvatar(userId);
  });

  it("removes the avatar path and tolerates object-deletion failure; missing/deleted profiles are handled", async () => {
    const userId = await seedProfile("Avatar Remove");
    await uploadOwnAvatar(
      claimsFor(userId),
      new File([PNG_BYTES], "avatar.png", { type: "image/png" }),
    );
    const path = await trackCurrentAvatar(userId);
    storageMocks.removeAvatarObject.mockRejectedValueOnce(
      new Error("storage delete failed"),
    );

    await expect(removeOwnAvatar(claimsFor(userId))).resolves.toBeUndefined();
    expect(storageMocks.removeAvatarObject).toHaveBeenCalledWith(path);
    const row = await postgres.query<{ avatar_path: string | null }>(
      "select avatar_path from public.profiles where id = $1",
      [userId],
    );
    expect(row.rows[0].avatar_path).toBeNull();

    // No avatar: succeeds without deleting anything.
    storageMocks.removeAvatarObject.mockClear();
    await expect(removeOwnAvatar(claimsFor(userId))).resolves.toBeUndefined();
    expect(storageMocks.removeAvatarObject).not.toHaveBeenCalled();

    await expect(removeOwnAvatar(null)).rejects.toBeInstanceOf(
      UnauthenticatedError,
    );
    await expect(removeOwnAvatar(claimsFor(run.uuid()))).rejects.toBeInstanceOf(
      NotFoundError,
    );

    const deletedId = await seedProfile("Removed Deleted");
    await postgres.query(
      "update public.profiles set is_deleted = true, display_name = 'Deleted User' where id = $1",
      [deletedId],
    );
    await expect(removeOwnAvatar(claimsFor(deletedId))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});

describe("account queries", () => {
  it("returns the profile, active memberships only and sorted active-owned organisations", async () => {
    const avatarPath = `${run.uuid()}/avatar.png`;
    const userId = await seedProfile("Overview User", avatarPath);
    const otherOwner = await seedProfile("Overview Owner");
    const zulu = await seedOrganization("Zulu Overview");
    const alpha = await seedOrganization("Alpha Overview");
    const suspendedOrg = await seedOrganization("Suspended Overview");
    await seedMembership(suspendedOrg.id, otherOwner, "owner", "active");
    await seedMembership(suspendedOrg.id, userId, "agent", "suspended");
    const zuluMember = await seedMembership(zulu.id, userId, "owner", "active");
    await seedMembership(alpha.id, userId, "owner", "active");

    const overview = await getAccountOverviewForClaims(claimsFor(userId));
    expect(overview).toMatchObject({
      profileId: userId,
      displayName: "Overview User",
      isDeleted: false,
      avatarUrl: `/api/avatars/${userId}?v=${encodeURIComponent(avatarPath)}`,
    });
    expect(overview?.memberships.map((m) => m.organizationName).sort()).toEqual(
      ["Alpha Overview", "Zulu Overview"],
    );
    expect(overview?.memberships.every((m) => m.status === "active")).toBe(
      true,
    );
    expect(overview?.activeOwnedOrganizationNames).toEqual([
      "Alpha Overview",
      "Zulu Overview",
    ]);
    expect(zuluMember).toBeTruthy();

    await expect(
      getAccountOverviewForClaims(claimsFor(run.uuid())),
    ).resolves.toBeNull();
    await expect(getAccountOverviewForClaims(null)).resolves.toBeNull();

    const noAvatar = await seedProfile("No Avatar");
    const noAvatarOverview = await getAccountOverviewForClaims(
      claimsFor(noAvatar),
    );
    expect(noAvatarOverview).toMatchObject({
      avatarPath: null,
      avatarUrl: null,
      memberships: [],
      activeOwnedOrganizationNames: [],
    });
  });

  it("exposes a deleted profile with isDeleted and keeps active memberships for the owner check", async () => {
    const userId = await seedProfile("Deleted Overview");
    const otherOwner = await seedProfile("Deleted Overview Owner");
    const org = await seedOrganization("Deleted Overview Org");
    await seedMembership(org.id, otherOwner, "admin", "active");
    await seedMembership(org.id, userId, "owner", "active");
    await postgres.query(
      "update public.profiles set is_deleted = true, display_name = 'Deleted User', avatar_path = null where id = $1",
      [userId],
    );

    const overview = await getAccountOverviewForClaims(claimsFor(userId));

    expect(overview).toMatchObject({
      profileId: userId,
      displayName: "Deleted User",
      isDeleted: true,
      avatarPath: null,
      avatarUrl: null,
      activeOwnedOrganizationNames: ["Deleted Overview Org"],
    });
    expect(overview?.memberships).toHaveLength(1);
  });

  it("resolves the visible avatar path only through RLS visibility", async () => {
    const userId = await seedProfile("Visible Avatar", "some/path.png");
    const otherOrgOwner = await seedProfile("Other Avatar Owner");
    const unrelated = await seedProfile("Unrelated");
    const org = await seedOrganization("Avatar Org");
    await seedMembership(org.id, otherOrgOwner, "owner", "active");
    await seedMembership(org.id, userId, "agent", "active");

    expect(await getVisibleAvatarPathForClaims(claimsFor(userId), userId)).toBe(
      "some/path.png",
    );
    expect(
      await getVisibleAvatarPathForClaims(claimsFor(otherOrgOwner), userId),
    ).toBe("some/path.png");
    expect(
      await getVisibleAvatarPathForClaims(claimsFor(unrelated), userId),
    ).toBeNull();
    expect(await getVisibleAvatarPathForClaims(null, userId)).toBeNull();
    expect(
      await getVisibleAvatarPathForClaims(claimsFor(userId), "not-a-uuid"),
    ).toBeNull();
  });
});

describe("account deletion guard catalog", () => {
  const guarded = [
    "accept_invitation",
    "create_organization",
    "delete_account",
    "ensure_profile",
  ] as const;

  it("keeps the replaced definers postgres-owned, SECURITY DEFINER, search_path-pinned and tcktr_app-only", async () => {
    const functions = await postgres.query<{
      oid: string;
      name: string;
      args: string;
      definer: boolean;
      config: string[] | null;
      owner: string;
    }>(
      `select p.oid::text as oid,
              p.proname as name,
              pg_get_function_identity_arguments(p.oid) as args,
              p.prosecdef as definer,
              p.proconfig as config,
              p.proowner::regrole::text as owner
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private' and p.proname = any($1::text[])
        order by p.proname`,
      [guarded],
    );
    expect(functions.rows.map((row) => row.name)).toEqual([...guarded]);
    for (const fn of functions.rows) {
      expect(fn.definer, fn.name).toBe(true);
      expect(fn.owner, fn.name).toBe("postgres");
      expect(fn.config, fn.name).toEqual(['search_path=""']);
    }

    for (const fn of functions.rows) {
      const grants = await postgres.query<{
        grantee: string;
        privilege: string;
      }>(
        `select coalesce(r.rolname, 'PUBLIC') as grantee,
                a.privilege_type as privilege
           from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           cross join lateral aclexplode(p.proacl) a
           left join pg_roles r on r.oid = a.grantee
          where n.nspname = 'private'
            and p.proname = $1
            and pg_get_function_identity_arguments(p.oid) = $2
          order by 1, 2`,
        [fn.name, fn.args],
      );
      expect(grants.rows, fn.name).toEqual([
        { grantee: "postgres", privilege: "EXECUTE" },
        { grantee: "tcktr_app", privilege: "EXECUTE" },
      ]);

      for (const role of [
        "anon",
        "authenticated",
        "service_role",
        "tcktr_login",
      ]) {
        const allowed = await postgres.query<{ allowed: boolean }>(
          "select has_function_privilege($1, $2::oid, 'EXECUTE') as allowed",
          [role, fn.oid],
        );
        expect(allowed.rows[0]?.allowed, `${role} ${fn.name}`).toBe(false);
      }
    }
  });

  it("locks the caller's profile row in every guarded definer", async () => {
    const functions = await postgres.query<{
      name: string;
      definition: string;
    }>(
      `select p.proname as name, pg_get_functiondef(p.oid) as definition
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private' and p.proname = any($1::text[])
        order by p.proname`,
      [guarded],
    );

    expect(functions.rows.map((row) => row.name)).toEqual([...guarded]);
    for (const fn of functions.rows) {
      // Each guard selects the caller's profile row with FOR UPDATE before it
      // decides, so a concurrent deletion or rename serialises behind it.
      expect(fn.definition, fn.name).toMatch(
        /from public\.profiles p\s+where p\.id = v_user_id\s+for update/i,
      );
    }
  });
});
