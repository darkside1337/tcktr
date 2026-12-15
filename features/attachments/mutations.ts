import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "../../lib/db/with-user-transaction";
import {
  AttachmentRejectedError,
  ForbiddenError,
  NotFoundError,
  QuotaExceededError,
  UnauthenticatedError,
  ValidationError,
  type AttachmentRejectionReason,
} from "../../lib/observability/errors";
import {
  deleteStoredObject,
  inspectStoredObject,
  type StoredObjectInspection,
} from "../../lib/storage";
import { organizationIdSchema } from "../organizations/schemas";
import {
  validateAttachmentBatch,
  validateAttachmentFile,
} from "./domain/validation";
import {
  attachmentIntentInputSchema,
  isExistingAttachmentIdsTooMany,
  type AttachmentContentType,
  type AttachmentSummary,
  type AttachmentUploadIntentInput,
  type AttachmentUploadTarget,
} from "./schemas";

export type AttachmentReapSummary = {
  attempted: number;
  reclaimed: number;
  failed: number;
};

export type AttachmentStorageDeps = {
  // Required by createAttachmentUpload; the action supplies a user-scoped
  // mintUploadTarget(client, path) with no secret-key fallback.
  mintUpload?: (path: string) => Promise<AttachmentUploadTarget>;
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
    throw new ValidationError("Invalid organisation");
  }
  return parsed.data;
}

function parseAttachmentId(attachmentId: string): string {
  const parsed = z.uuid().safeParse(attachmentId);
  if (!parsed.success) {
    throw new ValidationError("Invalid attachment id");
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

function summaryOf(row: {
  id: string;
  original_filename: string;
  content_type: string;
  size_bytes: string | number;
}): AttachmentSummary {
  return {
    id: row.id,
    originalFilename: row.original_filename,
    contentType: row.content_type as AttachmentContentType,
    sizeBytes: Number(row.size_bytes),
  };
}

function isStale(createdAt: Date | string): boolean {
  return new Date(createdAt).getTime() <= Date.now() - 24 * 60 * 60 * 1000;
}

function uuidList(ids: readonly string[]) {
  return sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
}

export async function createAttachmentUpload(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  input: AttachmentUploadIntentInput,
  deps: AttachmentStorageDeps & {
    mintUpload: NonNullable<AttachmentStorageDeps["mintUpload"]>;
  },
): Promise<{ attachmentId: string; upload: AttachmentUploadTarget }> {
  const claims = requireClaims(verifiedClaims);
  const orgId = parseOrganizationId(organizationId);
  if (typeof deps?.mintUpload !== "function") {
    throw new Error("mintUpload dependency is required");
  }

  // Lazy bounded reaping runs best-effort at the start of every intent.
  try {
    await reapAttachments({ deleteObject: deps.deleteObject });
  } catch {
    // Reaping must never fail the user's intent.
  }

  const raw = input as unknown as Record<string, unknown> | null;
  if (
    !raw ||
    typeof raw !== "object" ||
    typeof raw.originalFilename !== "string" ||
    typeof raw.contentType !== "string" ||
    typeof raw.sizeBytes !== "number" ||
    !Array.isArray(raw.existingAttachmentIds)
  ) {
    throw new ValidationError("Invalid attachment input");
  }
  const fileRejection = validateAttachmentFile({
    originalFilename: raw.originalFilename,
    contentType: raw.contentType,
    sizeBytes: raw.sizeBytes,
  });
  if (fileRejection) {
    throw new AttachmentRejectedError(fileRejection);
  }
  const parsed = attachmentIntentInputSchema.safeParse(input);
  if (!parsed.success) {
    if (
      isExistingAttachmentIdsTooMany(parsed.error, raw.existingAttachmentIds)
    ) {
      throw new AttachmentRejectedError("too-many");
    }
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid attachment input",
    );
  }
  const existingIds = Array.from(new Set(parsed.data.existingAttachmentIds));
  const attachmentId = randomUUID();
  let userId = "";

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
        }>(
          sql`select id, size_bytes, status, uploaded_by, organization_id
                from public.message_attachments
               where id in (${uuidList(existingIds)})`,
          "objects",
        );
        if (rows.length !== existingIds.length) {
          throw new ValidationError(
            "Attachment is not available for this draft",
          );
        }
        for (const row of rows) {
          if (
            row.status !== "pending" ||
            row.uploaded_by !== userId ||
            row.organization_id !== orgId
          ) {
            throw new ValidationError(
              "Attachment is not available for this draft",
            );
          }
        }
        existingRows = rows;
      }

      const batchRejection = validateAttachmentBatch(
        existingRows.map((row) => ({ sizeBytes: Number(row.size_bytes) })),
        parsed.data,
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
          ${parsed.data.originalFilename},
          ${parsed.data.contentType},
          ${parsed.data.sizeBytes},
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

  try {
    const upload = await deps.mintUpload(attachmentId);
    return { attachmentId, upload };
  } catch (error) {
    // No object exists when minting fails: compensate pending -> expired ->
    // reclaimed in one transaction so the reservation is released.
    try {
      await withUserTransaction(claims, async (tx) => {
        await tx.execute(sql`
          update public.message_attachments
             set status = 'expired'
           where id = ${attachmentId}::uuid
             and organization_id = ${orgId}::uuid
             and uploaded_by = ${userId}::uuid
             and status = 'pending'
        `);
        await tx.execute(
          sql`select private.reclaim_expired_attachment(${attachmentId}::text)`,
        );
      });
    } catch {
      // Preserve the mint failure; a later reaper can resolve an orphan row.
    }
    throw error;
  }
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

  const loaded = await withUserTransaction(claims, async (tx) => {
    const userId = await activeUserId(tx, orgId);
    const rows = await tx.execute<AttachmentRow>(
      sql`select id, organization_id, uploaded_by, storage_path,
                 original_filename, content_type, size_bytes, status,
                 verified_at, created_at, message_id
            from public.message_attachments
           where id = ${id}::uuid
             and organization_id = ${orgId}::uuid
             and uploaded_by = ${userId}::uuid
           limit 1`,
      "objects",
    );
    return { userId, row: rows[0] ?? null };
  });
  const { userId, row } = loaded;
  if (!row) {
    throw new NotFoundError();
  }
  if (row.status === "available") {
    return summaryOf(row);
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
      await withUserTransaction(claims, async (tx) => {
        await tx.execute(sql`
          update public.message_attachments
             set status = 'expired'
           where id = ${id}::uuid
             and organization_id = ${orgId}::uuid
             and uploaded_by = ${userId}::uuid
             and status = 'pending'
        `);
        if (deleted) {
          await tx.execute(
            sql`select private.reclaim_expired_attachment(${row.storage_path})`,
          );
        }
      });
    } catch {
      // Preserve the original verification failure.
    }
    throw error;
  };

  if (isStale(row.created_at)) {
    await discardAndThrow(new NotFoundError("Attachment upload expired"));
  }
  if (row.verified_at !== null) {
    return summaryOf(row);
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
    return discardAndThrow(new Error("The uploaded file could not be found"));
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
      return summaryOf(updated[0]);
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
      return summaryOf(current);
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

  const loaded = await withUserTransaction(claims, async (tx) => {
    const userId = await activeUserId(tx, orgId);
    const rows = await tx.execute<AttachmentRow>(
      sql`select id, organization_id, uploaded_by, storage_path,
                 original_filename, content_type, size_bytes, status,
                 verified_at, created_at, message_id
            from public.message_attachments
           where id = ${id}::uuid
             and organization_id = ${orgId}::uuid
             and uploaded_by = ${userId}::uuid
           limit 1`,
      "objects",
    );
    return { userId, row: rows[0] ?? null };
  });
  const { userId, row } = loaded;
  if (!row || row.status === "available") {
    throw new NotFoundError();
  }
  if (row.status === "reclaimed") {
    return;
  }

  try {
    await deleteObject(row.storage_path);
  } catch {
    throw new Error("Attachment removal failed");
  }

  await withUserTransaction(claims, async (tx) => {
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
    await tx.execute(
      sql`select private.reclaim_expired_attachment(${row.storage_path})`,
    );
  });
}

export async function reapAttachments(
  deps?: AttachmentStorageDeps,
): Promise<AttachmentReapSummary> {
  const deleteObject = deps?.deleteObject ?? deleteStoredObject;
  const rows = await withUserTransaction(null, async (tx) => {
    return tx.execute<{ storage_path: string; size_bytes: string | number }>(
      sql`select storage_path, size_bytes from private.expire_pending_attachments()`,
      "objects",
    );
  });

  let reclaimed = 0;
  let failed = 0;
  let attempted = 0;
  for (const row of rows) {
    attempted += 1;
    try {
      await deleteObject(row.storage_path);
      const reclaimedNow = await withUserTransaction(null, async (tx) => {
        const result = await tx.execute<{ reclaimed: boolean }>(
          sql`select private.reclaim_expired_attachment(${row.storage_path}) as reclaimed`,
          "objects",
        );
        return result[0]?.reclaimed === true;
      });
      // A concurrent reaper may have already reclaimed the row after its
      // object delete; that false result is idempotent success, not a count.
      if (reclaimedNow) {
        reclaimed += 1;
      }
    } catch {
      failed += 1;
    }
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
      throw new ValidationError("Invalid attachment id");
    }
    if (seen.has(parsed.data)) {
      throw new ValidationError("Duplicate attachment id");
    }
    seen.add(parsed.data);
  }
  if (seen.size > 5) {
    throw new AttachmentRejectedError("too-many");
  }
  if (seen.size === 0) {
    return;
  }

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
        throw new AttachmentRejectedError(
          "signature",
          "Attachment is not ready to bind",
        );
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
