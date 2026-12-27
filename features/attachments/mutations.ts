import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { CronMeter } from "@/lib/cron/meter";
import { z } from "zod";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import {
  AttachmentRejectedError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  QuotaExceededError,
  UnauthenticatedError,
  ValidationError,
  type AttachmentRejectionReason,
} from "@/lib/observability/errors";
import {
  ATTACHMENTS_BUCKET,
  deleteStoredObject,
  inspectStoredObject,
  type StoredObjectInspection,
} from "@/lib/storage";
import { organizationIdSchema } from "@/features/organizations/schemas";
import {
  parseAttachmentIntent,
  validateAttachmentBatch,
} from "./domain/validation";
import { uuidList } from "./queries";
import {
  ATTACHMENT_MAX_FILES_PER_MESSAGE,
  ATTACHMENT_PENDING_TTL_SECONDS,
  toAttachmentSummary,
  type AttachmentSummary,
  type AttachmentUploadIntentInput,
  type AttachmentUploadTarget,
} from "./schemas";

export const ATTACHMENT_INLINE_REAP_LIMIT = 5;
export const ATTACHMENT_CRON_REAP_LIMIT = 50;
export const ATTACHMENT_CRON_REAP_MAX_BATCHES = 10;

export type AttachmentReapSummary = {
  attempted: number;
  reclaimed: number;
  failed: number;
};

export type AttachmentReapOptions = {
  limit?: number;
  maxBatches?: number;
  respectLock?: boolean;
  deadlineAt?: number;
  now?: () => number;
  meter?: CronMeter;
};

export type AttachmentStorageDeps = {
  inspectObject?: (input: {
    path: string;
    reservedSizeBytes: number;
    contentType: string;
  }) => Promise<StoredObjectInspection>;
  deleteObject?: (path: string) => Promise<void>;
};

type PostgresFailure = {
  code?: string;
  constraint?: string;
  message?: string;
};

function postgresFailure(error: unknown): PostgresFailure {
  let current: unknown = error;
  let message: string | undefined;

  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (typeof current !== "object" || current === null) {
      break;
    }
    const record = current as {
      code?: unknown;
      constraint?: unknown;
      message?: unknown;
      cause?: unknown;
    };
    if (typeof record.message === "string" && !message) {
      message = record.message;
    }
    if (typeof record.code === "string") {
      return {
        code: record.code,
        constraint:
          typeof record.constraint === "string" ? record.constraint : undefined,
        message,
      };
    }
    current = record.cause;
  }

  return { message };
}

function requireClaims(verifiedClaims: VerifiedClaims | null): VerifiedClaims {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }
  return verifiedClaims;
}

function parseOrganizationId(organizationId: string): string {
  const parsed = organizationIdSchema.safeParse(organizationId);
  if (!parsed.success) {
    throw new ValidationError({ code: "invalid_organization" });
  }
  return parsed.data;
}

function parseAttachmentId(attachmentId: string): string {
  const parsed = z.uuid().safeParse(attachmentId);
  if (!parsed.success) {
    throw new ValidationError({ code: "invalid_attachment_id" });
  }
  return parsed.data;
}

async function activeUserId(
  tx: DbTransaction,
  organizationId: string,
): Promise<string> {
  const rows = await tx.execute<{ id: string | null }>(
    sql`select private.current_user_id()::text as id`,
    "objects",
  );
  const userId = rows[0]?.id;
  if (!userId) {
    throw new UnauthenticatedError();
  }
  const memberships = await tx.execute<{ role: string; status: string }>(
    sql`select m.role, m.status
          from public.memberships m
         where m.organization_id = ${organizationId}
           and m.user_id = ${userId}
         limit 1`,
    "objects",
  );
  const membership = memberships[0];
  if (!membership) {
    throw new ForbiddenError();
  }
  if (membership.status !== "active") {
    throw new ForbiddenError();
  }
  return userId;
}

type AttachmentRow = {
  id: string;
  organization_id: string;
  uploaded_by: string;
  storage_path: string;
  original_filename: string;
  content_type: string;
  size_bytes: string | number;
  status: string;
  verified_at: Date | string | null;
  created_at: Date | string;
  message_id: string | null;
};

type SelectedAttachmentRow = {
  id: string;
  original_filename: string;
  content_type: string;
  size_bytes: string | number;
  status: string;
  verified_at: Date | string | null;
};

function isStale(createdAt: Date | string): boolean {
  return (
    new Date(createdAt).getTime() <=
    Date.now() - ATTACHMENT_PENDING_TTL_SECONDS * 1000
  );
}

async function loadOwnedAttachment(
  claims: VerifiedClaims,
  organizationId: string,
  attachmentId: string,
): Promise<{ userId: string; row: AttachmentRow | null }> {
  return withUserTransaction(claims, async (tx) => {
    const userId = await activeUserId(tx, organizationId);
    const rows = await tx.execute<AttachmentRow>(
      sql`select id, organization_id, uploaded_by, storage_path,
                 original_filename, content_type, size_bytes, status,
                 verified_at, created_at, message_id
            from public.message_attachments
           where id = ${attachmentId}::uuid
             and organization_id = ${organizationId}::uuid
             and uploaded_by = ${userId}::uuid
           limit 1`,
      "objects",
    );
    return { userId, row: rows[0] ?? null };
  });
}

async function expireAndReclaim(options: {
  claims: VerifiedClaims;
  organizationId: string;
  userId: string;
  attachmentId: string;
  storagePath: string;
  expirePending: boolean;
  reclaim: boolean;
}): Promise<void> {
  await withUserTransaction(options.claims, async (tx) => {
    if (options.expirePending) {
      await tx.execute(sql`
          update public.message_attachments
             set status = 'expired'
           where id = ${options.attachmentId}::uuid
             and organization_id = ${options.organizationId}::uuid
             and uploaded_by = ${options.userId}::uuid
             and status = 'pending'
        `);
    }
    if (options.reclaim) {
      await tx.execute(
        sql`select private.reclaim_expired_attachment(${options.storagePath})`,
      );
    }
  });
}

export async function createAttachmentUpload(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  input: AttachmentUploadIntentInput,
  deps?: AttachmentStorageDeps,
): Promise<{
  attachmentId: string;
  upload: AttachmentUploadTarget;
  droppedAttachmentIds: string[];
}> {
  const claims = requireClaims(verifiedClaims);
  const orgId = parseOrganizationId(organizationId);

  // Lazy bounded reaping runs best-effort at the start of every intent.
  try {
    await reapAttachments({ deleteObject: deps?.deleteObject });
  } catch {
    // Reaping must never fail the user's intent.
  }

  const parsedIntent = parseAttachmentIntent(input);
  if (parsedIntent.status === "invalid") {
    throw new ValidationError({ code: parsedIntent.code });
  }
  if (parsedIntent.status === "rejected") {
    throw new AttachmentRejectedError(parsedIntent.reason);
  }
  const parsed = parsedIntent.data;
  const existingIds = Array.from(new Set(parsed.existingAttachmentIds));
  const attachmentId = randomUUID();
  let userId = "";
  let droppedAttachmentIds: string[] = [];

  try {
    await withUserTransaction(claims, async (tx) => {
      userId = await activeUserId(tx, orgId);

      let existingRows: { id: string; size_bytes: string | number }[] = [];
      if (existingIds.length > 0) {
        const rows = await tx.execute<{
          id: string;
          size_bytes: string | number;
          status: string;
          uploaded_by: string;
          organization_id: string;
          created_at: Date | string;
        }>(
          sql`select id, size_bytes, status, uploaded_by, organization_id,
                     created_at
                from public.message_attachments
               where id in (${uuidList(existingIds)})`,
          "objects",
        );
        const rowsById = new Map(rows.map((row) => [row.id, row]));
        const dropped: string[] = [];
        for (const id of existingIds) {
          const row = rowsById.get(id);
          // Missing and foreign rows stay fatal: a stale id is only safe to
          // drop when it is still this caller's row in this organisation.
          if (
            !row ||
            row.uploaded_by !== userId ||
            row.organization_id !== orgId
          ) {
            throw new ValidationError({ code: "not_available" });
          }
          if (row.status === "pending") {
            // A pending row past its TTL is stale even when the bounded reaper
            // has not touched it yet; it can never bind, so drop it too.
            if (isStale(row.created_at)) {
              dropped.push(id);
            } else {
              existingRows.push(row);
            }
            continue;
          }
          if (row.status === "expired" || row.status === "reclaimed") {
            dropped.push(id);
            continue;
          }
          throw new ValidationError({ code: "not_available" });
        }
        droppedAttachmentIds = dropped;
      }

      const batchRejection = validateAttachmentBatch(
        existingRows.map((row) => ({ sizeBytes: Number(row.size_bytes) })),
        parsed,
      );
      if (batchRejection) {
        throw new AttachmentRejectedError(batchRejection);
      }

      await tx.execute(sql`
        insert into public.message_attachments
          (id, organization_id, uploaded_by, storage_path, original_filename,
           content_type, size_bytes, status)
        values (
          ${attachmentId}::uuid,
          ${orgId}::uuid,
          ${userId}::uuid,
          ${attachmentId}::text,
          ${parsed.originalFilename},
          ${parsed.contentType},
          ${parsed.sizeBytes},
          'pending'
        )
        returning id
      `);
    });
  } catch (error) {
    if (
      error instanceof AttachmentRejectedError ||
      error instanceof ValidationError
    ) {
      throw error;
    }
    const failure = postgresFailure(error);
    if (failure.code === "53000") {
      throw new QuotaExceededError();
    }
    throw error;
  }

  return {
    attachmentId,
    upload: {
      bucket: ATTACHMENTS_BUCKET,
      path: attachmentId,
    },
    droppedAttachmentIds,
  };
}

export async function verifyAttachmentUpload(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  attachmentId: string,
  deps?: AttachmentStorageDeps,
): Promise<AttachmentSummary> {
  const claims = requireClaims(verifiedClaims);
  const orgId = parseOrganizationId(organizationId);
  const id = parseAttachmentId(attachmentId);
  const inspectObject = deps?.inspectObject ?? inspectStoredObject;
  const deleteObject = deps?.deleteObject ?? deleteStoredObject;

  const { userId, row } = await loadOwnedAttachment(claims, orgId, id);
  if (!row) {
    throw new NotFoundError();
  }
  if (row.status === "available") {
    return toAttachmentSummary(row);
  }
  if (row.status !== "pending") {
    throw new NotFoundError();
  }

  const discardAndThrow = async (error: Error): Promise<never> => {
    let deleted = false;
    try {
      await deleteObject(row.storage_path);
      deleted = true;
    } catch {
      deleted = false;
    }
    try {
      await expireAndReclaim({
        claims,
        organizationId: orgId,
        userId,
        attachmentId: id,
        storagePath: row.storage_path,
        expirePending: true,
        reclaim: deleted,
      });
    } catch {
      // Preserve the original verification failure.
    }
    throw error;
  };

  if (isStale(row.created_at)) {
    await discardAndThrow(new NotFoundError({ code: "not_found" }));
  }
  if (row.verified_at !== null) {
    return toAttachmentSummary(row);
  }

  const inspection = await inspectObject({
    path: row.storage_path,
    reservedSizeBytes: Number(row.size_bytes),
    contentType: row.content_type,
  });

  if (inspection.status === "type-mismatch") {
    return discardAndThrow(new AttachmentRejectedError("signature"));
  }
  if (inspection.status === "too-large") {
    return discardAndThrow(new AttachmentRejectedError("size"));
  }
  if (inspection.status === "missing") {
    return discardAndThrow(
      new NotFoundError({ code: "uploaded_file_not_found" }),
    );
  }

  const verified = await withUserTransaction(claims, async (tx) => {
    const updated = await tx.execute<SelectedAttachmentRow>(
      sql`update public.message_attachments
             set size_bytes = ${inspection.sizeBytes},
                 verified_at = coalesce(verified_at, now())
           where id = ${id}::uuid
             and organization_id = ${orgId}::uuid
             and uploaded_by = ${userId}::uuid
             and status = 'pending'
             and verified_at is null
           returning id, original_filename, content_type, size_bytes, status,
                     verified_at`,
      "objects",
    );
    if (updated[0]) {
      return toAttachmentSummary(updated[0]);
    }
    const existing = await tx.execute<SelectedAttachmentRow>(
      sql`select id, original_filename, content_type, size_bytes, status,
                 verified_at
            from public.message_attachments
           where id = ${id}::uuid
             and organization_id = ${orgId}::uuid
           limit 1`,
      "objects",
    );
    const current = existing[0];
    if (
      current &&
      (current.status === "available" ||
        (current.status === "pending" && current.verified_at !== null))
    ) {
      return toAttachmentSummary(current);
    }
    return null;
  });

  if (!verified) {
    throw new NotFoundError();
  }
  return verified;
}

export async function removeAttachmentUpload(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  attachmentId: string,
  deps?: AttachmentStorageDeps,
): Promise<void> {
  const claims = requireClaims(verifiedClaims);
  const orgId = parseOrganizationId(organizationId);
  const id = parseAttachmentId(attachmentId);
  const deleteObject = deps?.deleteObject ?? deleteStoredObject;

  // Take the row lock before touching storage and move the row out of the
  // bindable state in the same transaction. Binding takes the same row lock
  // (its status = 'pending' UPDATE), so a concurrent send either commits
  // first (we see 'available' and refuse) or waits and then sees 'expired'.
  const locked = await withUserTransaction(claims, async (tx) => {
    const userId = await activeUserId(tx, orgId);
    // The update policy only exposes pending/expired rows to FOR UPDATE, so
    // this locks exactly the rows this caller may still withdraw.
    const rows = await tx.execute<{ storage_path: string; status: string }>(
      sql`select storage_path, status
            from public.message_attachments
           where id = ${id}::uuid
             and organization_id = ${orgId}::uuid
             and uploaded_by = ${userId}::uuid
           for update`,
      "objects",
    );
    const row = rows[0];
    if (row) {
      if (row.status === "pending") {
        await tx.execute(sql`
          update public.message_attachments
             set status = 'expired'
           where id = ${id}::uuid
             and organization_id = ${orgId}::uuid
             and uploaded_by = ${userId}::uuid
             and status = 'pending'
        `);
      }
      return { storagePath: row.storage_path };
    }
    // Nothing was lockable: the row is missing, already reclaimed, or was
    // bound to a sent message (available rows are hidden from the update
    // policy). A fresh read classifies it; a concurrent bind has committed by
    // the time our FOR UPDATE gave up waiting, so this sees its final state.
    const current = await tx.execute<{ status: string }>(
      sql`select status
            from public.message_attachments
           where id = ${id}::uuid
             and organization_id = ${orgId}::uuid
             and uploaded_by = ${userId}::uuid
           limit 1`,
      "objects",
    );
    const status = current[0]?.status;
    if (!status) {
      throw new NotFoundError();
    }
    if (status === "reclaimed") {
      // Already gone: removal is idempotent.
      return null;
    }
    if (status === "available") {
      // A send bound it; never delete its object.
      throw new ConflictError({ code: "already_sent" });
    }
    // pending/expired are lockable, so the state changed under us; refusing is
    // safer than deleting an object a send might now reference.
    throw new ConflictError({ code: "state_changed" });
  });
  if (!locked) {
    return;
  }

  try {
    await deleteObject(locked.storagePath);
  } catch {
    // The row stays 'expired' with its quota held, so the reaper retries the
    // delete and reclaims it later.
    throw new ConflictError({ code: "removal_failed" });
  }

  await withUserTransaction(claims, async (tx) => {
    await tx.execute(
      sql`select private.reclaim_expired_attachment(${locked.storagePath})`,
    );
  });
}

async function claimExpiredBatch(limit: number, respectLock: boolean) {
  return withUserTransaction(null, async (tx) => {
    return tx.execute<{ storage_path: string; size_bytes: string | number }>(
      sql`select storage_path, size_bytes
            from private.expire_pending_attachments(${limit}::int, ${respectLock}::boolean)`,
      "objects",
    );
  });
}

export async function reapAttachments(
  deps?: AttachmentStorageDeps,
  options: AttachmentReapOptions = {},
): Promise<AttachmentReapSummary> {
  const deleteObject = deps?.deleteObject ?? deleteStoredObject;
  const limit = options.limit ?? ATTACHMENT_INLINE_REAP_LIMIT;
  const maxBatches = options.maxBatches ?? 1;
  const respectLock = options.respectLock ?? true;
  const now = options.now ?? Date.now;
  const deadlineAt = options.deadlineAt ?? Number.POSITIVE_INFINITY;
  let attempted = 0;
  let reclaimed = 0;
  let failed = 0;

  const meter = options.meter;
  for (let batch = 0; batch < maxBatches; batch += 1) {
    if (now() >= deadlineAt || meter?.isExpired()) break;
    if (meter?.isExhausted()) break;
    if (meter && !meter.tryExternalCall()) break;
    const rows = await claimExpiredBatch(limit, respectLock);
    if (rows.length === 0) break;

    let processed = 0;
    for (const row of rows) {
      if (now() >= deadlineAt || meter?.isExpired()) break;
      if (meter) {
        if (meter.isExhausted()) break;
        if (meter.remainingItems() < 1) {
          meter.tryItems(1);
          break;
        }
        if (!meter.tryExternalCall()) break;
        if (!meter.tryItems(1)) break;
      }
      processed += 1;
      try {
        await deleteObject(row.storage_path);
        if (!meter || meter.tryExternalCall()) {
          const reclaimedNow = await withUserTransaction(null, async (tx) => {
            const result = await tx.execute<{ reclaimed: boolean }>(
              sql`select private.reclaim_expired_attachment(${row.storage_path}) as reclaimed`,
              "objects",
            );
            return result[0]?.reclaimed === true;
          });
          // A concurrent uploader/reaper may have already reclaimed the row;
          // false is idempotent success, not a count.
          if (reclaimedNow) {
            reclaimed += 1;
          }
        }
      } catch {
        failed += 1;
        if (!meter || meter.tryExternalCall()) {
          try {
            await withUserTransaction(null, async (tx) => {
              await tx.execute(
                sql`select private.release_expired_attachment_claim(${row.storage_path})`,
              );
            });
          } catch {
            // Lease expiry (5 min) makes an unreleased claim retryable.
          }
        }
      }
    }
    attempted += processed;

    // A deadline stop leaves the unprocessed claims to lease expiry, which is
    // idempotent; the next run picks them up.
    if (processed < rows.length) break;
    if (rows.length < limit) break;
  }
  return { attempted, reclaimed, failed };
}

export async function bindAttachmentsInTransaction(
  tx: DbTransaction,
  input: {
    organizationId: string;
    messageId: string;
    attachmentIds: readonly string[];
  },
): Promise<void> {
  const orgId = parseOrganizationId(input.organizationId);
  const messageId = parseAttachmentId(input.messageId);
  const seen = new Set<string>();
  for (const attachmentId of input.attachmentIds) {
    const parsed = z.uuid().safeParse(attachmentId);
    if (!parsed.success) {
      throw new ValidationError({ code: "invalid_attachment_id" });
    }
    if (seen.has(parsed.data)) {
      throw new ValidationError({ code: "duplicate_id" });
    }
    seen.add(parsed.data);
  }
  if (seen.size > ATTACHMENT_MAX_FILES_PER_MESSAGE) {
    throw new AttachmentRejectedError("too-many");
  }
  if (seen.size === 0) {
    return;
  }

  // Sorted order keeps concurrent multi-attachment binds deadlock-free. Each
  // UPDATE locks its row (status = 'pending' re-checked after any wait), which
  // is the same row lock removeAttachmentUpload's SELECT ... FOR UPDATE takes.
  const sortedIds = [...seen].sort();
  for (const attachmentId of sortedIds) {
    try {
      const updated = await tx.execute<{ id: string }>(
        sql`update public.message_attachments
               set status = 'available',
                   message_id = ${messageId}::uuid
             where organization_id = ${orgId}::uuid
               and id = ${attachmentId}::uuid
               and uploaded_by = (select private.current_user_id())
               and status = 'pending'
               and verified_at is not null
               and created_at > now() - interval '24 hours'
             returning id`,
        "objects",
      );
      if (updated.length === 0) {
        throw new AttachmentRejectedError("signature", {
          code: "not_ready_to_bind",
        });
      }
    } catch (error) {
      if (error instanceof AttachmentRejectedError) {
        throw error;
      }
      const failure = postgresFailure(error);
      if (failure.code === "23514") {
        const reason = attachmentRejectionFromFailure(failure);
        throw new AttachmentRejectedError(reason);
      }
      throw error;
    }
  }
}

export function attachmentRejectionFromFailure(
  failure: PostgresFailure,
): AttachmentRejectionReason {
  if (
    failure.constraint === "message_attachments_count_limit" ||
    /count limit/i.test(failure.message ?? "")
  ) {
    return "too-many";
  }
  if (
    failure.constraint === "message_attachments_total_size_limit" ||
    /total size/i.test(failure.message ?? "")
  ) {
    return "total-size";
  }
  return "signature";
}
