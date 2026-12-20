import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { z, type ZodType } from "zod";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import {
  AttachmentRejectedError,
  ConflictError,
  ForbiddenError,
  IneligibleAssigneeError,
  InvalidTicketChangeError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
  VersionConflictError,
} from "@/lib/observability/errors";
import { consumeRateLimit, TICKET_CREATE_RATE_LIMIT } from "@/lib/rate-limit";
import {
  canChangeAssignee,
  CAPABILITY_MATRIX,
  isEligibleAssignee,
} from "@/lib/permissions/matrix";
import type {
  MembershipStatus,
  OrganizationRole,
} from "@/lib/permissions/roles";
import { organizationIdSchema } from "@/features/organizations/schemas";
import {
  ASSIGNEE_UNASSIGNED,
  assignmentInputSchema,
  createTicketInputSchema,
  ticketUpdateInputSchema,
  type AssignmentInput,
  type CreateTicketInput,
  type TicketPriority,
  type TicketStatus,
  type TicketUpdateInput,
} from "./schemas";
import { canTransitionStatus } from "./domain/transitions";
import type { TicketsErrorCode } from "./messages";
import {
  attachmentRejectionFromFailure,
  bindAttachmentsInTransaction,
} from "@/features/attachments/mutations";
import { getMessageAttachmentSummaries } from "@/features/attachments/queries";
import type { AttachmentSummary } from "@/features/attachments/schemas";
import { fanOutTicketNotifications } from "@/features/notifications/mutations";

export type CreatedTicket = {
  id: string;
  number: number;
  subject: string;
  status: "open";
  createdAt: Date;
  attachments: AttachmentSummary[];
};

export type TicketInsertInput = {
  organizationId: string;
  customerUserId: string;
  subject: string;
  description: string;
  idempotencyKey: string;
  attachmentIds?: readonly string[];
};

type PostgresFailure = { code?: string; constraint?: string; message?: string };

// Drizzle wraps driver failures, so the SQLSTATE and constraint live on the
// cause chain. Local to this feature: the invitations mutation's private
// helper is not a cross-feature API.
function postgresFailure(error: unknown): PostgresFailure {
  let current: unknown = error;

  for (let depth = 0; depth < 6 && current; depth += 1) {
    if (typeof current !== "object" || current === null) {
      break;
    }
    const record = current as {
      code?: unknown;
      constraint?: unknown;
      message?: unknown;
      cause?: unknown;
    };
    if (typeof record.code === "string") {
      return {
        code: record.code,
        constraint:
          typeof record.constraint === "string" ? record.constraint : undefined,
        message:
          typeof record.message === "string" ? record.message : undefined,
      };
    }
    current = record.cause;
  }

  return {};
}

// Schema issues become stable feature codes. The fallback is the feature's
// catalog-backed fallback, so no Zod English can reach user copy.
function validationCodeForIssue(
  issue: { path: PropertyKey[]; code: string } | undefined,
): TicketsErrorCode | undefined {
  if (!issue) {
    return undefined;
  }
  const field = issue.path[0];
  if (field === "subject") {
    return issue.code === "too_big" ? "subject_too_long" : "subject_required";
  }
  if (field === "description") {
    return issue.code === "too_big"
      ? "description_too_long"
      : "description_required";
  }
  return undefined;
}

function parseOrThrow<T>(
  schema: ZodType<T>,
  value: unknown,
  fallback: TicketsErrorCode,
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new ValidationError({
      code: validationCodeForIssue(parsed.error.issues[0]) ?? fallback,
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

type ActiveActorRow = {
  role: string;
  status: string;
};

// Authority comes from the current membership row, never the layout or the
// ticket read.
async function readActiveActor(
  tx: DbTransaction,
  organizationId: string,
): Promise<{ userId: string; actor: ActiveActorRow }> {
  const userId = await currentUserId(tx);
  const actorRows = await tx.execute<ActiveActorRow>(
    sql`select m.role, m.status
          from public.memberships m
         where m.organization_id = ${organizationId}
           and m.user_id = ${userId}
         limit 1`,
    "objects",
  );
  const actor = actorRows[0];
  if (!actor) {
    throw new NotFoundError();
  }
  if (actor.status !== "active") {
    throw new ForbiddenError();
  }
  return { userId, actor };
}

async function insertTicketAuditEvent(
  tx: DbTransaction,
  {
    organizationId,
    ticketId,
    actorUserId,
    eventType,
    payload,
  }: {
    organizationId: string;
    ticketId: string;
    actorUserId: string;
    eventType: string;
    payload: SQL;
  },
): Promise<string> {
  const rows = await tx.execute<{ id: string }>(
    sql`
    insert into public.audit_events
      (organization_id, ticket_id, actor_user_id, actor_type, entity_type,
       entity_id, event_type, payload)
    values (
      ${organizationId},
      ${ticketId},
      ${actorUserId},
      'user',
      'ticket',
      ${ticketId},
      ${eventType},
      ${payload}
    )
    returning id
  `,
    "objects",
  );
  const eventId = rows[0]?.id;
  if (!eventId) {
    throw new Error("ticket audit insert returned no row");
  }
  return eventId;
}

async function isActiveCustomer(
  tx: DbTransaction,
  organizationId: string,
): Promise<boolean> {
  const rows = await tx.execute<{ allowed: boolean }>(
    sql`select private.is_active_customer(${organizationId}) as allowed`,
    "objects",
  );
  return rows[0]?.allowed === true;
}

type ReplayRow = {
  id: string;
  number: number;
  subject: string;
  status: string;
  created_at: Date | string;
  message_id: string | null;
};

function toCreatedTicket(
  row: ReplayRow & { attachments: AttachmentSummary[] },
): CreatedTicket {
  return {
    id: row.id,
    number: row.number,
    subject: row.subject,
    status: row.status as "open",
    createdAt: new Date(row.created_at),
    attachments: row.attachments,
  };
}

// The replay authority is the ticket's unique key, read through RLS before the
// limiter and before allocation. A different subject or description on the
// same key is still the same submission.
async function findReplay(
  tx: DbTransaction,
  organizationId: string,
  customerUserId: string,
  idempotencyKey: string,
): Promise<(ReplayRow & { attachments: AttachmentSummary[] }) | null> {
  const rows = await tx.execute<ReplayRow>(
    sql`select t.id, t.number, t.subject, t.status, t.created_at,
               (
                 select m.id
                   from public.messages m
                  where m.organization_id = t.organization_id
                    and m.ticket_id = t.id
                    and m.author_user_id = t.customer_user_id
                    and m.idempotency_key = t.idempotency_key
                  order by m.created_at asc, m.id asc
                  limit 1
               ) as message_id
          from public.tickets t
         where t.organization_id = ${organizationId}
           and t.customer_user_id = ${customerUserId}
           and t.idempotency_key = ${idempotencyKey}
         limit 1`,
    "objects",
  );
  const row = rows[0];
  if (!row) {
    return null;
  }
  const attachmentsByMessage = await getMessageAttachmentSummaries(
    tx,
    organizationId,
    row.message_id ? [row.message_id] : [],
  );
  return {
    ...row,
    attachments: row.message_id
      ? (attachmentsByMessage.get(row.message_id) ?? [])
      : [],
  };
}

// One logical insertion: the ticket, its initial public message and exactly one
// `ticket.created` event. It is exported so the atomicity test can wrap the
// transaction and fail the message insert after the ticket insert. The trigger
// allocates `number`; this insert must not supply it.
export async function insertTicketWithInitialMessage(
  tx: DbTransaction,
  input: TicketInsertInput,
): Promise<CreatedTicket> {
  const inserted = await tx.execute<{
    id: string;
    number: number;
    subject: string;
    created_at: Date | string;
  }>(
    sql`insert into public.tickets
          (organization_id, customer_user_id, subject, status, priority,
           idempotency_key)
        values (
          ${input.organizationId},
          ${input.customerUserId},
          ${input.subject},
          'open',
          'normal',
          ${input.idempotencyKey}
        )
        returning id, number, subject, created_at`,
    "objects",
  );
  const ticket = inserted[0];
  if (!ticket) {
    throw new Error("ticket insert returned no row");
  }

  const messageInserted = await tx.execute<{ id: string }>(
    sql`insert into public.messages
          (organization_id, ticket_id, author_user_id, visibility, body,
           idempotency_key)
        values (
          ${input.organizationId},
          ${ticket.id},
          ${input.customerUserId},
          'public',
          ${input.description},
          ${input.idempotencyKey}
        )
        returning id`,
    "objects",
  );
  const initialMessage = messageInserted[0];
  if (!initialMessage) {
    throw new Error("message insert returned no row");
  }

  await tx.execute(sql`
    insert into public.audit_events
      (organization_id, ticket_id, actor_user_id, actor_type, entity_type,
       entity_id, event_type, payload)
    values (
      ${input.organizationId},
      ${ticket.id},
      ${input.customerUserId},
      'user',
      'ticket',
      ${ticket.id},
      'ticket.created',
      jsonb_build_object('number', ${ticket.number}::integer, 'status', 'open')
    )
  `);

  let attachments: AttachmentSummary[] = [];
  if (input.attachmentIds && input.attachmentIds.length > 0) {
    await bindAttachmentsInTransaction(tx, {
      organizationId: input.organizationId,
      messageId: initialMessage.id,
      attachmentIds: input.attachmentIds,
    });
    const attachmentsByMessage = await getMessageAttachmentSummaries(
      tx,
      input.organizationId,
      [initialMessage.id],
    );
    attachments = attachmentsByMessage.get(initialMessage.id) ?? [];
  }

  return {
    id: ticket.id,
    number: ticket.number,
    subject: ticket.subject,
    status: "open",
    createdAt: new Date(ticket.created_at),
    attachments,
  };
}

export async function createTicket(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  input: CreateTicketInput,
): Promise<CreatedTicket> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }

  const target = organizationIdSchema.safeParse(organizationId);
  if (!target.success) {
    throw new NotFoundError();
  }

  const parsed = parseOrThrow(
    createTicketInputSchema,
    input,
    "invalid_ticket_id",
  );

  try {
    return await withUserTransaction(verifiedClaims, async (tx) => {
      const customerUserId = await currentUserId(tx);
      if (!(await isActiveCustomer(tx, target.data))) {
        throw new ForbiddenError();
      }

      const replay = await findReplay(
        tx,
        target.data,
        customerUserId,
        parsed.idempotencyKey,
      );
      if (replay) {
        return toCreatedTicket(replay);
      }

      // A replay consumes no slot; a rate-limited first submission writes
      // nothing and allocates no number.
      await consumeRateLimit(tx, TICKET_CREATE_RATE_LIMIT);

      return insertTicketWithInitialMessage(tx, {
        organizationId: target.data,
        customerUserId,
        subject: parsed.subject,
        description: parsed.description,
        idempotencyKey: parsed.idempotencyKey,
        attachmentIds: parsed.attachmentIds,
      });
    });
  } catch (error) {
    // Only the ticket's idempotency index proves a concurrent winner. A
    // (organisation, number) collision is a bug and is never mapped to replay.
    const failure = postgresFailure(error);
    if (failure.code === "23514") {
      throw new AttachmentRejectedError(
        attachmentRejectionFromFailure(failure),
      );
    }
    if (
      failure.code === "23505" &&
      failure.constraint === "tickets_idempotency_idx"
    ) {
      const replay = await withUserTransaction(verifiedClaims, async (tx) => {
        const customerUserId = await currentUserId(tx);
        return findReplay(
          tx,
          target.data,
          customerUserId,
          parsed.idempotencyKey,
        );
      });
      if (replay) {
        return toCreatedTicket(replay);
      }
    }

    throw error;
  }
}

export type AssignmentResult = {
  assignee: { userId: string; displayName: string } | null;
  version: number;
  changed: boolean;
};

export type AssignTicketTransactionInput = {
  organizationId: string;
  ticketId: string;
  input: AssignmentInput;
};

type AssignmentTicketRow = {
  id: string;
  version: number;
  assignee_user_id: string | null;
  status: string;
};

type AssignmentTargetRow = {
  role: string;
  status: string;
  display_name: string | null;
  is_deleted: boolean | null;
};

const ASSIGNMENT_DELETED_USER = "Deleted User";

// The target's membership and profile row serves both the no-op display name
// and the change path's eligibility and display name.
async function readAssignmentMember(
  tx: DbTransaction,
  organizationId: string,
  userId: string,
): Promise<AssignmentTargetRow | null> {
  const rows = await tx.execute<AssignmentTargetRow>(
    sql`select m.role, m.status, p.display_name, p.is_deleted
          from public.memberships m
          left join public.profiles p on p.id = m.user_id
         where m.organization_id = ${organizationId}
           and m.user_id = ${userId}
         limit 1`,
    "objects",
  );
  return rows[0] ?? null;
}

// A missing row, a null display name or a deleted profile all read as the
// deleted-user placeholder.
function assignmentDisplayName(member: AssignmentTargetRow | null): string {
  if (!member || member.display_name === null || member.is_deleted === true) {
    return ASSIGNMENT_DELETED_USER;
  }
  return member.display_name;
}

// One logical assignment: authorization, version CAS, optional eligibility,
// the single tickets update and exactly one audit event. Exported so the
// atomicity and two-connection tests exercise the real transaction body. Not a
// cross-phase contract.
export async function assignTicketInTransaction(
  tx: DbTransaction,
  { organizationId, ticketId, input }: AssignTicketTransactionInput,
): Promise<AssignmentResult> {
  const { userId, actor } = await readActiveActor(tx, organizationId);

  // The row lock serializes concurrent assignment attempts on this ticket.
  const ticketRows = await tx.execute<AssignmentTicketRow>(
    sql`select t.id, t.version, t.assignee_user_id, t.status
          from public.tickets t
         where t.organization_id = ${organizationId}
           and t.id = ${ticketId}
         for update`,
    "objects",
  );
  const ticket = ticketRows[0];
  if (!ticket) {
    throw new NotFoundError();
  }

  const currentAssignee = ticket.assignee_user_id;
  const targetUserId =
    input.assigneeUserId === ASSIGNEE_UNASSIGNED ? null : input.assigneeUserId;

  const allowed = canChangeAssignee({
    actor: {
      userId,
      role: actor.role as OrganizationRole,
      status: actor.status as MembershipStatus,
    },
    currentAssigneeUserId: currentAssignee,
    targetAssigneeUserId: targetUserId,
  });
  if (!allowed) {
    throw new ForbiddenError();
  }

  if (ticket.version !== input.version) {
    throw new ConflictError({ code: "assign_version_conflict" });
  }

  // Read the target once, after the version check so a stale submission still
  // reports the conflict first. Unassigning has no target to read.
  const targetMember =
    targetUserId === null
      ? null
      : await readAssignmentMember(tx, organizationId, targetUserId);

  if (targetUserId === currentAssignee) {
    if (currentAssignee === null) {
      return { assignee: null, version: ticket.version, changed: false };
    }
    return {
      assignee: {
        userId: currentAssignee,
        displayName: assignmentDisplayName(targetMember),
      },
      version: ticket.version,
      changed: false,
    };
  }

  let targetAssignee: AssignmentResult["assignee"] = null;
  if (targetUserId !== null) {
    if (
      !targetMember ||
      !isEligibleAssignee({
        role: targetMember.role as OrganizationRole,
        status: targetMember.status as MembershipStatus,
      })
    ) {
      throw new IneligibleAssigneeError({ code: "ineligible_assignee" });
    }
    targetAssignee = {
      userId: targetUserId,
      displayName: assignmentDisplayName(targetMember),
    };
  }

  const updated = await tx.execute<{ version: number }>(
    sql`update public.tickets
           set assignee_user_id = ${targetUserId}::uuid,
               version = version + 1
         where id = ${ticketId}
           and organization_id = ${organizationId}
           and version = ${input.version}
        returning version`,
    "objects",
  );
  const newVersion = updated[0]?.version;
  if (newVersion === undefined) {
    throw new ConflictError({ code: "assign_version_conflict" });
  }

  const eventId = await insertTicketAuditEvent(tx, {
    organizationId,
    ticketId,
    actorUserId: userId,
    eventType: targetUserId === null ? "ticket.unassigned" : "ticket.assigned",
    payload: sql`jsonb_build_object(
      'from_assignee_user_id', ${currentAssignee}::uuid,
      'to_assignee_user_id', ${targetUserId}::uuid
    )`,
  });

  // Unassigning has no matrix row; only a real assignment fans out, and P-4
  // itself drops a self-assignment.
  if (targetUserId !== null) {
    await fanOutTicketNotifications(tx, {
      ticketId,
      kind: "ticket.assigned",
      eventId,
    });
  }

  return {
    assignee: targetAssignee,
    version: newVersion,
    changed: true,
  };
}

export async function assignTicket(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  ticketId: string,
  input: AssignmentInput,
): Promise<AssignmentResult> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }

  const organization = organizationIdSchema.safeParse(organizationId);
  if (!organization.success) {
    throw new NotFoundError();
  }

  const parsedTicketId = parseOrThrow(z.uuid(), ticketId, "invalid_ticket_id");
  const parsedInput = parseOrThrow(
    assignmentInputSchema,
    input,
    "invalid_ticket_id",
  );

  return withUserTransaction(verifiedClaims, (tx) =>
    assignTicketInTransaction(tx, {
      organizationId: organization.data,
      ticketId: parsedTicketId,
      input: parsedInput,
    }),
  );
}

export type TicketUpdateResult = {
  status: TicketStatus;
  priority: TicketPriority;
  version: number;
  changed: boolean;
};

type TicketUpdateTicketRow = {
  id: string;
  status: string;
  priority: string;
  version: number;
  resolved_at: Date | string | null;
  closed_at: Date | string | null;
};

// One logical status or priority change: authorization, row lock, capability,
// version conflict, state validation, CAS update and exactly one audit event.
// Exported so the atomicity and two-connection tests exercise the real
// transaction body.
export async function updateTicketInTransaction(
  tx: DbTransaction,
  {
    organizationId,
    ticketId,
    input,
  }: {
    organizationId: string;
    ticketId: string;
    input: TicketUpdateInput;
  },
): Promise<TicketUpdateResult> {
  const { userId, actor } = await readActiveActor(tx, organizationId);

  const ticketRows = await tx.execute<TicketUpdateTicketRow>(
    sql`select t.id, t.status, t.priority, t.version, t.resolved_at, t.closed_at
          from public.tickets t
         where t.organization_id = ${organizationId}
           and t.id = ${ticketId}
         for update`,
    "objects",
  );
  const ticket = ticketRows[0];
  if (!ticket) {
    throw new NotFoundError();
  }

  const role = actor.role as OrganizationRole;
  if (input.field === "status") {
    if (CAPABILITY_MATRIX.change_ticket_status[role] !== "transition-matrix") {
      throw new ForbiddenError();
    }
  } else if (CAPABILITY_MATRIX.change_ticket_priority[role] !== "yes") {
    throw new ForbiddenError();
  }

  if (ticket.version !== input.version) {
    throw new VersionConflictError({ code: "version_conflict" });
  }

  if (input.field === "status") {
    const currentStatus = ticket.status as TicketStatus;
    const targetStatus = input.status;
    if (!canTransitionStatus(currentStatus, targetStatus, "staff")) {
      throw new InvalidTicketChangeError({ code: "invalid_ticket_change" });
    }

    const updated = await tx.execute<{ version: number }>(
      sql`update public.tickets t
             set status = ${targetStatus},
                 resolved_at = case
                   when ${targetStatus} = 'resolved' then now()
                   when ${targetStatus} = 'open' then null
                   else t.resolved_at
                 end,
                 closed_at = case
                   when ${targetStatus} = 'closed' then now()
                   when ${targetStatus} = 'open' then null
                   when ${targetStatus} = 'resolved' then null
                   else t.closed_at
                 end,
                 version = version + 1
           where t.id = ${ticketId}
             and t.organization_id = ${organizationId}
             and t.version = ${input.version}
         returning t.version`,
      "objects",
    );
    const newVersion = updated[0]?.version;
    if (newVersion === undefined) {
      throw new VersionConflictError({ code: "version_conflict" });
    }

    const statusEventId = await insertTicketAuditEvent(tx, {
      organizationId,
      ticketId,
      actorUserId: userId,
      eventType: "ticket.status_changed",
      payload: sql`jsonb_build_object(
        'from_status', ${currentStatus}::text,
        'to_status', ${targetStatus}::text
      )`,
    });

    // Only an explicit status mutation fans out. A reply-driven reopen writes
    // its own status audit and must not notify twice.
    await fanOutTicketNotifications(tx, {
      ticketId,
      kind: "ticket.status_changed",
      eventId: statusEventId,
    });

    return {
      status: targetStatus,
      priority: ticket.priority as TicketPriority,
      version: newVersion,
      changed: true,
    };
  }

  if (ticket.status === "closed") {
    throw new InvalidTicketChangeError({ code: "invalid_ticket_change" });
  }

  const targetPriority = input.priority;
  if (ticket.priority === targetPriority) {
    return {
      status: ticket.status as TicketStatus,
      priority: ticket.priority as TicketPriority,
      version: ticket.version,
      changed: false,
    };
  }

  const updated = await tx.execute<{ version: number }>(
    sql`update public.tickets
           set priority = ${targetPriority},
               version = version + 1
         where id = ${ticketId}
           and organization_id = ${organizationId}
           and version = ${input.version}
       returning version`,
    "objects",
  );
  const newVersion = updated[0]?.version;
  if (newVersion === undefined) {
    throw new VersionConflictError({ code: "version_conflict" });
  }

  await insertTicketAuditEvent(tx, {
    organizationId,
    ticketId,
    actorUserId: userId,
    eventType: "ticket.priority_changed",
    payload: sql`jsonb_build_object(
      'from_priority', ${ticket.priority}::text,
      'to_priority', ${targetPriority}::text
    )`,
  });

  return {
    status: ticket.status as TicketStatus,
    priority: targetPriority,
    version: newVersion,
    changed: true,
  };
}

export async function updateTicket(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  ticketId: string,
  input: TicketUpdateInput,
): Promise<TicketUpdateResult> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }

  const organization = organizationIdSchema.safeParse(organizationId);
  if (!organization.success) {
    throw new NotFoundError();
  }

  const parsedTicketId = parseOrThrow(z.uuid(), ticketId, "invalid_ticket_id");
  const parsedInput = parseOrThrow(
    ticketUpdateInputSchema,
    input,
    "invalid_ticket_id",
  );

  return withUserTransaction(verifiedClaims, (tx) =>
    updateTicketInTransaction(tx, {
      organizationId: organization.data,
      ticketId: parsedTicketId,
      input: parsedInput,
    }),
  );
}
