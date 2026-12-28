import "server-only";
import { sql } from "drizzle-orm";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import { deleteAuthUser } from "@/lib/auth/admin";
import { matchesMagicBytes } from "@/lib/storage/magic-bytes";
import { removeAvatarObject, uploadAvatarObject } from "@/lib/storage";
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from "@/lib/observability/errors";
import {
  AccountDeletionIncompleteError,
  matchesDeletionConfirmation,
  versionedAvatarUrl,
} from "./domain";
import {
  AVATAR_MAX_BYTES,
  AVATAR_MIME_TYPES,
  deleteAccountInputSchema,
  updateProfileInputSchema,
  type AvatarMimeType,
  type DeleteAccountInput,
  type UpdateProfileInput,
} from "./schemas";

export type UpdatedProfile = { displayName: string };
export type AvatarUploadResult = { avatarUrl: string };
export type DeleteAccountResult =
  | { status: "deleted" }
  | { status: "owner_blocked"; organizationNames: string[] };

type PostgresFailure = { code?: string; message?: string };

function postgresFailure(error: unknown): PostgresFailure {
  let current: unknown = error;
  let code: string | undefined;
  const messages: string[] = [];

  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (typeof current === "object" && current !== null) {
      const record = current as { code?: unknown; message?: unknown };
      if (code === undefined && typeof record.code === "string") {
        code = record.code;
      }
      if (typeof record.message === "string") {
        messages.push(record.message);
      }
      current = (current as Error).cause;
    } else {
      break;
    }
  }

  return { code, message: messages.join(" | ") };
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

async function requireClaims(
  verifiedClaims: VerifiedClaims | null,
): Promise<VerifiedClaims> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }
  return verifiedClaims;
}

async function profileStateForUpdate(
  tx: DbTransaction,
  userId: string,
): Promise<{ avatarPath: string | null }> {
  // Lock order: caller profile row first; no earlier row locks (same rule as
  // private.ensure_profile and private.delete_account). The lock makes each
  // avatar write read the path it actually replaces, so concurrent uploads and
  // removals serialise instead of both deleting the same old object.
  const rows = await tx.execute<{
    avatar_path: string | null;
    is_deleted: boolean;
  }>(
    sql`select p.avatar_path, p.is_deleted
          from public.profiles p
         where p.id = ${userId}::uuid
         limit 1
         for update`,
    "objects",
  );
  const row = rows[0];
  if (!row) {
    // SELECT ... FOR UPDATE also applies the UPDATE policy, which hides an
    // anonymised profile. Re-read without the lock to keep the deleted profile
    // forbidden rather than missing; nothing is written on this path.
    const existing = await tx.execute<{ is_deleted: boolean }>(
      sql`select p.is_deleted
            from public.profiles p
           where p.id = ${userId}::uuid
           limit 1`,
      "objects",
    );
    if (existing[0]?.is_deleted) {
      throw new ForbiddenError();
    }
    throw new NotFoundError();
  }
  if (row.is_deleted) {
    throw new ForbiddenError();
  }
  return { avatarPath: row.avatar_path };
}

async function validateAvatar(file: File): Promise<{
  bytes: Uint8Array;
  contentType: AvatarMimeType;
}> {
  if (file.size > AVATAR_MAX_BYTES) {
    throw new ValidationError({ code: "avatar_too_large" });
  }
  if (file.size <= 0) {
    throw new ValidationError({ code: "avatar_invalid_type" });
  }
  const normalizedType = (file.type.split(";")[0] ?? "").trim().toLowerCase();
  if (!(AVATAR_MIME_TYPES as readonly string[]).includes(normalizedType)) {
    throw new ValidationError({ code: "avatar_invalid_type" });
  }
  const contentType = normalizedType as AvatarMimeType;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > AVATAR_MAX_BYTES) {
    throw new ValidationError({ code: "avatar_too_large" });
  }
  if (bytes.length === 0 || !matchesMagicBytes(contentType, bytes)) {
    throw new ValidationError({ code: "avatar_signature_mismatch" });
  }
  return { bytes, contentType };
}

async function removeObjectBestEffort(path: string): Promise<void> {
  try {
    await removeAvatarObject(path);
  } catch {
    // Best-effort cleanup; the committed DB state is authoritative.
  }
}

export async function updateOwnProfile(
  verifiedClaims: VerifiedClaims | null,
  input: UpdateProfileInput,
): Promise<UpdatedProfile> {
  const claims = await requireClaims(verifiedClaims);
  const parsed = updateProfileInputSchema.safeParse(input);
  if (!parsed.success) {
    const required = parsed.error.issues.some(
      (issue) => issue.code === "too_small",
    );
    throw new ValidationError({
      code: required ? "display_name_required" : "display_name_invalid",
    });
  }

  return withUserTransaction(claims, async (tx) => {
    const userId = await currentUserId(tx);
    const updated = await tx.execute<{ display_name: string }>(
      sql`update public.profiles
             set display_name = ${parsed.data.displayName}
           where id = ${userId}::uuid
             and is_deleted = false
           returning display_name`,
      "objects",
    );
    const row = updated[0];
    if (!row) {
      const existing = await tx.execute<{ is_deleted: boolean }>(
        sql`select p.is_deleted from public.profiles p
             where p.id = ${userId}::uuid
             limit 1`,
        "objects",
      );
      if (existing[0]?.is_deleted) {
        throw new ForbiddenError();
      }
      throw new NotFoundError();
    }
    return { displayName: row.display_name };
  });
}

// Storage never runs inside the profile FOR UPDATE transaction: the upload
// happens before the lock, and old/new object deletion after commit.
export async function uploadOwnAvatar(
  verifiedClaims: VerifiedClaims | null,
  file: File,
): Promise<AvatarUploadResult> {
  const claims = await requireClaims(verifiedClaims);
  const { bytes, contentType } = await validateAvatar(file);

  const uploaded = await uploadAvatarObject({
    userId: claims.sub,
    bytes,
    contentType,
  });

  let previousPath: string | null;
  let userId: string;
  try {
    const result = await withUserTransaction(claims, async (tx) => {
      const currentId = await currentUserId(tx);
      const current = await profileStateForUpdate(tx, currentId);
      const updated = await tx.execute<{ avatar_path: string | null }>(
        sql`update public.profiles
               set avatar_path = ${uploaded.path}
             where id = ${currentId}::uuid
               and is_deleted = false
             returning avatar_path`,
        "objects",
      );
      if (!updated[0]) {
        throw new ForbiddenError();
      }
      return { userId: currentId, previousPath: current.avatarPath };
    });
    userId = result.userId;
    previousPath = result.previousPath;
  } catch (error) {
    await removeObjectBestEffort(uploaded.path);
    throw error;
  }

  if (previousPath && previousPath !== uploaded.path) {
    await removeObjectBestEffort(previousPath);
  }

  return { avatarUrl: versionedAvatarUrl(userId, uploaded.path) };
}

export async function removeOwnAvatar(
  verifiedClaims: VerifiedClaims | null,
): Promise<void> {
  const claims = await requireClaims(verifiedClaims);

  const previousPath = await withUserTransaction(claims, async (tx) => {
    const userId = await currentUserId(tx);
    const current = await profileStateForUpdate(tx, userId);
    const updated = await tx.execute<{ id: string }>(
      sql`update public.profiles
             set avatar_path = null
           where id = ${userId}::uuid
             and is_deleted = false
           returning id`,
      "objects",
    );
    if (!updated[0]) {
      throw new ForbiddenError();
    }
    return current.avatarPath;
  });

  if (previousPath) {
    await removeObjectBestEffort(previousPath);
  }
}

export async function deleteOwnAccount(
  verifiedClaims: VerifiedClaims | null,
  input: DeleteAccountInput,
  verifiedEmail: string,
): Promise<DeleteAccountResult> {
  const claims = await requireClaims(verifiedClaims);
  const parsed = deleteAccountInputSchema.safeParse(input);
  if (!parsed.success) {
    const required = parsed.error.issues.some(
      (issue) => issue.code === "too_small",
    );
    throw new ValidationError({
      code: required ? "confirmation_required" : "confirmation_too_long",
    });
  }
  if (!matchesDeletionConfirmation(parsed.data.confirmation, verifiedEmail)) {
    throw new ValidationError({ code: "confirmation_mismatch" });
  }

  let row:
    | {
        outcome: string;
        blocking_organizations: string[] | null;
        previous_avatar_path: string | null;
      }
    | undefined;
  try {
    const rows = await withUserTransaction(claims, (tx) =>
      tx.execute<{
        outcome: string;
        blocking_organizations: string[] | null;
        previous_avatar_path: string | null;
      }>(
        sql`select outcome, blocking_organizations, previous_avatar_path
              from private.delete_account()`,
        "objects",
      ),
    );
    row = rows[0];
  } catch (error) {
    const failure = postgresFailure(error);
    if (failure.code === "28000") {
      throw new UnauthenticatedError();
    }
    if (failure.code === "P0002") {
      throw new NotFoundError();
    }
    throw error;
  }

  if (!row) {
    throw new Error("delete_account returned no row");
  }
  if (row.outcome === "owner_blocked") {
    return {
      status: "owner_blocked",
      organizationNames: row.blocking_organizations ?? [],
    };
  }
  if (row.outcome !== "deleted") {
    throw new Error(`delete_account returned unknown outcome ${row.outcome}`);
  }

  // The P-7 transaction has committed. Remove the previous avatar object
  // best-effort, then remove the auth identity; auth failure leaves only the
  // identity retry residual because P-7 is idempotent.
  if (row.previous_avatar_path) {
    await removeObjectBestEffort(row.previous_avatar_path);
  }
  try {
    await deleteAuthUser(claims.sub);
  } catch {
    // P-7 committed, so this is not a clean failure. A retry re-runs the
    // idempotent P-7 no-op and only attempts the identity removal again.
    throw new AccountDeletionIncompleteError();
  }

  return { status: "deleted" };
}
