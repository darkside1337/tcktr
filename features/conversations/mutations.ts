import "server-only";
import { sql } from "drizzle-orm";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
  VersionConflictError,
} from "@/lib/observability/errors";
import { consumeRateLimit, MESSAGE_CREATE_RATE_LIMIT } from "@/lib/rate-limit";
import { nextCustomerReplyStatus } from "@/features/tickets/domain/transitions";
import { DELETED_DISPLAY_NAME } from "@/features/account/domain";
import type { TicketStatus } from "@/features/tickets/schemas";
import type { ThreadMessage } from "./queries";
import { replyInputSchema, type ReplyInput } from "./schemas";
import { replyValidationCode } from "./messages";
import { bindAttachmentsInTransaction } from "@/features/attachments/mutations";
import { getMessageAttachmentSummaries } from "@/features/attachments/queries";
import type { AttachmentSummary } from "@/features/attachments/schemas";
import { fanOutTicketNotifications } from "@/features/notifications/mutations";

export type PostedReply = { message: ThreadMessage; reopened: boolean };

export type ReplyTransactionInput = {
  organizationId: string;
  ticketId: string;
  input: ReplyInput;
};

type PostgresFailure = { code?: string; constraint?: string; message?: string };

// Drizzle wraps driver failures, so the SQLSTATE and constraint live on the
// cause chain. Local to this feature, mirroring the ticket creation guard.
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

type ReplyTicketRow = {
  id: string;
  status: string;
  version: number;
  customer_user_id: string;
  is_staff: boolean;
  is_customer: boolean;
};

type ReplyProfileRow = {
  display_name: string;
  is_deleted: boolean;
};

type ReplyMessageRow = {
  id: string;
  body: string;
  created_at: Date | string;
  visibility: string;
  display_name: string | null;
  is_deleted: boolean | null;
};

type ReplyAuthor = { displayName: string; isDeleted: boolean };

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
  // Lock order: actor profile -> membership -> ticket -> counter.
  await tx.execute(
    sql`select 1 from public.profiles p
         where p.id = ${userId}::uuid
         for update`,
  );
}

async function readAuthor(tx: DbTransaction): Promise<ReplyAuthor> {
  const rows = await tx.execute<ReplyProfileRow>(
    sql`select p.display_name, p.is_deleted
          from public.profiles p
         where p.id = (select private.current_user_id())
         limit 1`,
    "objects",
  );
  const profile = rows[0];
  if (!profile || profile.is_deleted) {
    return { displayName: DELETED_DISPLAY_NAME, isDeleted: true };
  }
  return { displayName: profile.display_name, isDeleted: false };
}

function toThreadMessage(
  row: ReplyMessageRow,
  attachments: AttachmentSummary[],
): ThreadMessage {
  return {
    id: row.id,
    body: row.body,
    createdAt: new Date(row.created_at).toISOString(),
    visibility: row.visibility as ThreadMessage["visibility"],
    author:
      row.is_deleted === true || row.display_name === null
        ? { displayName: DELETED_DISPLAY_NAME, isDeleted: true }
        : { displayName: row.display_name, isDeleted: false },
    attachments,
  };
}

// The replay authority is the message's unique key, read through RLS before
// the closed guard and before the limiter. A different body on the same key is
// still the same submission.
async function findReplay(
  tx: DbTransaction,
  organizationId: string,
  ticketId: string,
  idempotencyKey: string,
): Promise<ThreadMessage | null> {
  const rows = await tx.execute<ReplyMessageRow>(
    sql`select m.id, m.body, m.created_at, m.visibility,
               p.display_name, p.is_deleted
          from public.messages m
          left join public.profiles p on p.id = m.author_user_id
         where m.organization_id = ${organizationId}
           and m.ticket_id = ${ticketId}
           and m.author_user_id = (select private.current_user_id())
           and m.idempotency_key = ${idempotencyKey}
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
    [row.id],
  );
  return toThreadMessage(row, attachmentsByMessage.get(row.id) ?? []);
}

// One logical reply: the message, the customer-reply transition with its single
// status event, and the derived `updated_at` guard. Exported so the atomicity
// test can fail the audit insert inside the transaction. Not a cross-phase
// contract.
export async function insertReply(
  tx: DbTransaction,
  { organizationId, ticketId, input }: ReplyTransactionInput,
): Promise<PostedReply> {
  const userId = await currentUserId(tx);
  await lockActorProfile(tx, userId);

  // The row lock serializes a reply with a concurrent close. Locally the
  // request pool is max 1, so the race test uses a second direct connection.
  const ticketRows = await tx.execute<ReplyTicketRow>(
    sql`select t.id, t.status, t.version, t.customer_user_id,
               (select private.is_active_staff(t.organization_id)) as is_staff,
               (select private.is_active_customer(t.organization_id)) as is_customer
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

  const author = await readAuthor(tx);
  const isStaff = ticket.is_staff === true;
  const isCustomer = ticket.is_customer === true;

  // Authorization runs before the closed guard, so a customer's internal note
  // is forbidden even on a closed ticket.
  if (input.visibility === "internal" && !isStaff) {
    throw new ForbiddenError();
  }
  if (!isStaff && !(ticket.customer_user_id === userId && isCustomer)) {
    throw new NotFoundError();
  }

  const replay = await findReplay(
    tx,
    organizationId,
    ticketId,
    input.idempotencyKey,
  );
  if (replay) {
    return { message: replay, reopened: false };
  }

  if (ticket.status === "closed") {
    throw new ConflictError({ code: "ticket_closed" });
  }

  // The submitted version is checked under the FOR UPDATE lock before the
  // limiter. Non-reopen replies and internal notes deliberately do not bump
  // `version` (S-05 pinned), so only version-changing writes can stale a form.
  if (ticket.version !== input.version) {
    throw new VersionConflictError();
  }

  await consumeRateLimit(tx, MESSAGE_CREATE_RATE_LIMIT);

  const inserted = await tx.execute<{
    id: string;
    created_at: Date | string;
  }>(
    sql`insert into public.messages
          (organization_id, ticket_id, author_user_id, visibility, body,
           idempotency_key)
        values (
          ${organizationId},
          ${ticketId},
          ${userId},
          ${input.visibility},
          ${input.body},
          ${input.idempotencyKey}
        )
        returning id, created_at`,
    "objects",
  );
  const message = inserted[0];
  if (!message) {
    throw new Error("message insert returned no row");
  }

  if (input.attachmentIds && input.attachmentIds.length > 0) {
    await bindAttachmentsInTransaction(tx, {
      organizationId,
      messageId: message.id,
      attachmentIds: input.attachmentIds,
    });
  }

  let reopened = false;
  if (input.visibility === "public") {
    const nextStatus = isStaff
      ? null
      : nextCustomerReplyStatus(ticket.status as TicketStatus);

    if (nextStatus === "open") {
      await tx.execute(sql`
        update public.tickets
           set status = 'open',
               resolved_at = null,
               closed_at = null,
               version = version + 1
         where organization_id = ${organizationId}
           and id = ${ticketId}
      `);
      await tx.execute(sql`
        insert into public.audit_events
          (organization_id, ticket_id, actor_user_id, actor_type, entity_type,
           entity_id, event_type, payload)
        values (
          ${organizationId},
          ${ticketId},
          ${userId},
          'user',
          'ticket',
          ${ticketId},
          'ticket.status_changed',
          jsonb_build_object(
            'from_status', ${ticket.status}::text,
            'to_status', 'open'
          )
        )
      `);
      reopened = true;
    } else {
      // A public reply moves the customer-visible activity timestamp; an
      // internal note below writes no ticket row at all.
      await tx.execute(sql`
        update public.tickets
           set updated_at = now()
         where organization_id = ${organizationId}
           and id = ${ticketId}
      `);
    }

    // The reply is the only notification for a reopening reply: the status
    // audit above is a side effect and never gets status fan-out.
    await fanOutTicketNotifications(tx, {
      ticketId,
      kind: isStaff
        ? "ticket.reply_public_staff"
        : "ticket.reply_public_customer",
      eventId: message.id,
    });
  }

  const attachmentsByMessage =
    input.attachmentIds && input.attachmentIds.length > 0
      ? await getMessageAttachmentSummaries(tx, organizationId, [message.id])
      : null;
  return {
    message: toThreadMessage(
      {
        id: message.id,
        body: input.body,
        created_at: message.created_at,
        visibility: input.visibility,
        display_name: author.isDeleted ? null : author.displayName,
        is_deleted: author.isDeleted,
      },
      attachmentsByMessage?.get(message.id) ?? [],
    ),
    reopened,
  };
}

export async function createReply(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  ticketId: string,
  input: ReplyInput,
): Promise<PostedReply> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }

  const parsed = replyInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError({
      code: replyValidationCode(parsed.error.issues),
    });
  }

  try {
    return await withUserTransaction(verifiedClaims, (tx) =>
      insertReply(tx, {
        organizationId,
        ticketId,
        input: parsed.data,
      }),
    );
  } catch (error) {
    // Only the message's idempotency index proves a concurrent winner. The
    // ticket lock makes this backstop effectively unreachable, as it is for
    // ticket creation; the failed transaction is aborted, so the reread needs
    // a fresh one.
    // Attachment 23514 failures are mapped inside bindAttachmentsInTransaction;
    // other 23514s must surface as-is.
    const failure = postgresFailure(error);
    if (
      failure.code === "23505" &&
      failure.constraint === "messages_idempotency_idx"
    ) {
      const replay = await withUserTransaction(verifiedClaims, (tx) =>
        findReplay(tx, organizationId, ticketId, parsed.data.idempotencyKey),
      );
      if (replay) {
        return { message: replay, reopened: false };
      }
    }

    throw error;
  }
}
