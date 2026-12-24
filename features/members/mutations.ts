import "server-only";
import { sql } from "drizzle-orm";
import type { ZodType } from "zod";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import { DELETED_DISPLAY_NAME } from "@/features/account/domain";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from "@/lib/observability/errors";
import type { MembershipFacts } from "@/lib/permissions/matrix";
import type {
  MembershipStatus,
  OrganizationRole,
} from "@/lib/permissions/roles";
import {
  canChangeMemberRole,
  canChangeMemberStatus,
  type MemberStatusAction,
} from "./domain";
import { memberErrorCode } from "./messages";
import {
  updateMemberRoleInputSchema,
  updateMemberStatusInputSchema,
  type UpdateMemberRoleInput,
  type UpdateMemberStatusInput,
} from "./schemas";

export type ChangedMember = {
  membershipId: string;
  userId: string;
  displayName: string;
  role: OrganizationRole;
  status: MembershipStatus;
};

type MembershipRow = {
  id: string;
  user_id: string;
  role: string;
  status: string;
  display_name: string;
  is_deleted: boolean;
};

type ActorRow = { role: string; status: string };

function parseOrThrow<T>(schema: ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    // Never relay Zod's English issue text: the action owns user copy.
    throw new ValidationError({
      code: memberErrorCode("invalid_member_change"),
    });
  }
  return parsed.data;
}

async function currentUserId(tx: DbTransaction): Promise<string> {
  const rows = await tx.execute<{ id: string | null }>(
    sql`select private.current_user_id()::text as id`,
    "objects",
  );
  const id = rows[0]?.id;
  if (!id) {
    throw new UnauthenticatedError();
  }
  return id;
}

async function lockActorProfile(
  tx: DbTransaction,
  userId: string,
): Promise<void> {
  // Lock order: caller profile row first, then invitation/membership row locks.
  await tx.execute(
    sql`select 1 from public.profiles p
         where p.id = ${userId}::uuid
         for update`,
  );
}

async function requireAdministratorActor(
  tx: DbTransaction,
  organizationId: string,
  userId: string,
): Promise<MembershipFacts> {
  const rows = await tx.execute<ActorRow>(
    sql`select m.role, m.status
          from public.memberships m
         where m.organization_id = ${organizationId}::uuid
           and m.user_id = ${userId}::uuid
         limit 1`,
    "objects",
  );
  const row = rows[0];
  if (
    !row ||
    row.status !== "active" ||
    (row.role !== "owner" && row.role !== "admin")
  ) {
    throw new ForbiddenError();
  }
  return {
    role: row.role as OrganizationRole,
    status: row.status as MembershipStatus,
  };
}

async function loadTarget(
  tx: DbTransaction,
  organizationId: string,
  membershipId: string,
): Promise<MembershipRow> {
  const rows = await tx.execute<MembershipRow>(
    sql`select m.id,
               m.user_id,
               m.role,
               m.status,
               p.display_name,
               p.is_deleted
          from public.memberships m
          join public.profiles p on p.id = m.user_id
         where m.organization_id = ${organizationId}::uuid
           and m.id = ${membershipId}::uuid
         for update of m`,
    "objects",
  );
  const row = rows[0];
  if (!row) {
    throw new NotFoundError();
  }
  return row;
}

function targetDisplayName(target: MembershipRow): string {
  return target.is_deleted ? DELETED_DISPLAY_NAME : target.display_name;
}

async function recordMembershipAudit(
  tx: DbTransaction,
  input: {
    organizationId: string;
    actorUserId: string;
    membershipId: string;
    eventType:
      | "membership.role_changed"
      | "membership.suspended"
      | "membership.removed"
      | "membership.reactivated";
    payload: Record<string, string>;
  },
): Promise<void> {
  const payload = Object.entries(input.payload).flatMap(([key, value]) => [
    sql`${key}::text`,
    sql`${value}::text`,
  ]);

  await tx.execute(sql`
    insert into public.audit_events (
      organization_id,
      ticket_id,
      actor_user_id,
      actor_type,
      entity_type,
      entity_id,
      event_type,
      payload
    )
    values (
      ${input.organizationId},
      null,
      ${input.actorUserId},
      'user',
      'membership',
      ${input.membershipId},
      ${input.eventType},
      jsonb_build_object(${sql.join(payload, sql`, `)})
    )
  `);
}

function assertNotActiveOwner(target: MembershipRow): void {
  if (target.role === "owner" && target.status === "active") {
    throw new ForbiddenError();
  }
}

export async function updateMemberRole(
  verifiedClaims: VerifiedClaims | null,
  input: UpdateMemberRoleInput,
): Promise<ChangedMember> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }
  const parsed = parseOrThrow(updateMemberRoleInputSchema, input);

  return withUserTransaction(verifiedClaims, async (tx) => {
    const userId = await currentUserId(tx);
    const actor = await requireAdministratorActor(
      tx,
      parsed.organizationId,
      userId,
    );
    await lockActorProfile(tx, userId);
    const target = await loadTarget(
      tx,
      parsed.organizationId,
      parsed.membershipId,
    );
    assertNotActiveOwner(target);

    const targetFacts: MembershipFacts = {
      role: target.role as OrganizationRole,
      status: target.status as MembershipStatus,
    };
    if (!canChangeMemberRole(actor, targetFacts)) {
      throw new ValidationError({
        code: memberErrorCode("role_change_not_allowed"),
      });
    }
    if (target.role === parsed.role) {
      if (target.role !== parsed.expectedRole) {
        throw new ConflictError({ code: memberErrorCode("member_changed") });
      }
      throw new ValidationError({
        code: memberErrorCode("role_change_not_allowed"),
      });
    }

    const displayName = targetDisplayName(target);
    await recordMembershipAudit(tx, {
      organizationId: parsed.organizationId,
      actorUserId: userId,
      membershipId: target.id,
      eventType: "membership.role_changed",
      payload: {
        displayName,
        fromRole: target.role,
        toRole: parsed.role,
      },
    });

    const updated = await tx.execute<{
      id: string;
      user_id: string;
      role: string;
      status: string;
    }>(
      sql`update public.memberships
             set role = ${parsed.role}
           where organization_id = ${parsed.organizationId}::uuid
             and id = ${parsed.membershipId}::uuid
             and role = ${parsed.expectedRole}
           returning id, user_id, role, status`,
      "objects",
    );
    const row = updated[0];
    if (!row) {
      throw new ConflictError({ code: memberErrorCode("member_changed") });
    }

    return {
      membershipId: row.id,
      userId: row.user_id,
      displayName,
      role: row.role as OrganizationRole,
      status: row.status as MembershipStatus,
    };
  });
}

const STATUS_EVENT_TYPES: Record<
  MemberStatusAction,
  "membership.suspended" | "membership.removed" | "membership.reactivated"
> = {
  suspend: "membership.suspended",
  remove: "membership.removed",
  reactivate: "membership.reactivated",
};

const STATUS_VALUES: Record<
  MemberStatusAction,
  "suspended" | "removed" | "active"
> = {
  suspend: "suspended",
  remove: "removed",
  reactivate: "active",
};

export async function updateMemberStatus(
  verifiedClaims: VerifiedClaims | null,
  input: UpdateMemberStatusInput,
): Promise<ChangedMember> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }
  const parsed = parseOrThrow(updateMemberStatusInputSchema, input);

  return withUserTransaction(verifiedClaims, async (tx) => {
    const userId = await currentUserId(tx);
    const actor = await requireAdministratorActor(
      tx,
      parsed.organizationId,
      userId,
    );
    await lockActorProfile(tx, userId);
    const target = await loadTarget(
      tx,
      parsed.organizationId,
      parsed.membershipId,
    );
    assertNotActiveOwner(target);

    const targetFacts: MembershipFacts = {
      role: target.role as OrganizationRole,
      status: target.status as MembershipStatus,
    };
    if (!canChangeMemberStatus(actor, targetFacts, parsed.action)) {
      throw new ValidationError({
        code: memberErrorCode("status_change_not_allowed"),
      });
    }

    const displayName = targetDisplayName(target);
    await recordMembershipAudit(tx, {
      organizationId: parsed.organizationId,
      actorUserId: userId,
      membershipId: target.id,
      eventType: STATUS_EVENT_TYPES[parsed.action],
      payload: { displayName },
    });

    const nextStatus = STATUS_VALUES[parsed.action];
    const updated = await tx.execute<{
      id: string;
      user_id: string;
      role: string;
      status: string;
    }>(
      sql`update public.memberships
             set status = ${nextStatus}
           where organization_id = ${parsed.organizationId}::uuid
             and id = ${parsed.membershipId}::uuid
             and status = ${parsed.expectedStatus}
           returning id, user_id, role, status`,
      "objects",
    );
    const row = updated[0];
    if (!row) {
      throw new ConflictError({ code: memberErrorCode("member_changed") });
    }

    return {
      membershipId: row.id,
      userId: row.user_id,
      displayName,
      role: row.role as OrganizationRole,
      status: row.status as MembershipStatus,
    };
  });
}
