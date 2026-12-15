"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { createServerSupabaseClient, requireUser } from "../../lib/auth/server";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import {
  AttachmentRejectedError,
  ForbiddenError,
  NotFoundError,
  QuotaExceededError,
  UnauthenticatedError,
  type AttachmentRejectionReason,
} from "../../lib/observability/errors";
import { mintUploadTarget } from "../../lib/storage";
import { organizationSlugSchema } from "../organizations/schemas";
import {
  resolveOrganizationForClaims,
  type ResolvedOrganization,
} from "../../lib/tenant/resolve-organization";
import { validateAttachmentFile } from "./domain/validation";
import {
  createAttachmentUpload,
  removeAttachmentUpload,
  verifyAttachmentUpload,
} from "./mutations";
import {
  attachmentIntentInputSchema,
  isExistingAttachmentIdsTooMany,
  type AttachmentRemoveActionResult,
  type AttachmentUploadActionResult,
  type AttachmentUploadIntentInput,
  type AttachmentVerifyActionResult,
} from "./schemas";

const TYPE_NOTICE =
  "This file type is not supported. Use PNG, JPEG, WebP, GIF, PDF, TXT, CSV or MD.";
const SIZE_NOTICE = "Each file must be 10 MB or smaller.";
const TOO_MANY_NOTICE = "You can add up to 5 files per message.";
const TOTAL_SIZE_NOTICE = "Files on one message can total 25 MB at most.";
const SIGNATURE_NOTICE = "This file's contents do not match its type.";
const QUOTA_NOTICE =
  "The organisation has reached its 500 MB storage limit. You can send without this file.";
const UPLOAD_FAILED_NOTICE = "The file could not be uploaded. Try again.";
const REMOVE_FAILED_NOTICE = "The file could not be removed. Try again.";
const SESSION_EXPIRED_NOTICE =
  "Your session has expired. Sign in again and try again.";

function reasonNotice(reason: AttachmentRejectionReason): string {
  switch (reason) {
    case "type":
      return TYPE_NOTICE;
    case "size":
      return SIZE_NOTICE;
    case "too-many":
      return TOO_MANY_NOTICE;
    case "total-size":
      return TOTAL_SIZE_NOTICE;
    case "signature":
      return SIGNATURE_NOTICE;
  }
}

function claimsForUser(user: { id: string }): VerifiedClaims {
  return { sub: user.id, claims: { sub: user.id } };
}

function uploadFailure(): AttachmentUploadActionResult {
  return { status: "error", code: "failed", notice: UPLOAD_FAILED_NOTICE };
}

function verifyFailure(): AttachmentVerifyActionResult {
  return { status: "error", code: "failed", notice: UPLOAD_FAILED_NOTICE };
}

function removeFailure(): AttachmentRemoveActionResult {
  return { status: "error", code: "failed", notice: REMOVE_FAILED_NOTICE };
}

async function requireActiveOrganization(
  claims: VerifiedClaims,
  slug: string,
): Promise<ResolvedOrganization> {
  const organization = await resolveOrganizationForClaims(claims, slug);
  if (!organization || organization.membership.status !== "active") {
    throw new ForbiddenError();
  }
  return organization;
}

function mapUploadError(error: unknown): AttachmentUploadActionResult {
  if (error instanceof AttachmentRejectedError) {
    return {
      status: "error",
      code: "rejected",
      reason: error.reason,
      notice: reasonNotice(error.reason),
    };
  }
  if (error instanceof QuotaExceededError) {
    return { status: "error", code: "quota", notice: QUOTA_NOTICE };
  }
  if (error instanceof UnauthenticatedError) {
    return {
      status: "error",
      code: "unauthenticated",
      notice: SESSION_EXPIRED_NOTICE,
    };
  }
  if (error instanceof ForbiddenError) {
    return {
      status: "error",
      code: "forbidden",
      notice: UPLOAD_FAILED_NOTICE,
    };
  }
  return uploadFailure();
}

function mapVerifyError(error: unknown): AttachmentVerifyActionResult {
  if (error instanceof AttachmentRejectedError) {
    return {
      status: "error",
      code: "rejected",
      reason: error.reason,
      notice: reasonNotice(error.reason),
    };
  }
  if (error instanceof UnauthenticatedError) {
    return {
      status: "error",
      code: "unauthenticated",
      notice: SESSION_EXPIRED_NOTICE,
    };
  }
  if (error instanceof ForbiddenError) {
    return {
      status: "error",
      code: "forbidden",
      notice: UPLOAD_FAILED_NOTICE,
    };
  }
  if (error instanceof NotFoundError) {
    return {
      status: "error",
      code: "not-found",
      notice: UPLOAD_FAILED_NOTICE,
    };
  }
  return verifyFailure();
}

function mapRemoveError(error: unknown): AttachmentRemoveActionResult {
  if (error instanceof UnauthenticatedError) {
    return {
      status: "error",
      code: "unauthenticated",
      notice: SESSION_EXPIRED_NOTICE,
    };
  }
  if (error instanceof ForbiddenError) {
    return {
      status: "error",
      code: "forbidden",
      notice: REMOVE_FAILED_NOTICE,
    };
  }
  if (error instanceof NotFoundError) {
    return {
      status: "error",
      code: "not-found",
      notice: REMOVE_FAILED_NOTICE,
    };
  }
  return removeFailure();
}

export async function requestAttachmentUploadAction(input: {
  orgSlug: string;
  file: AttachmentUploadIntentInput;
}): Promise<AttachmentUploadActionResult> {
  try {
    if (!input || typeof input !== "object") {
      return uploadFailure();
    }
    const raw = input as unknown as Record<string, unknown>;
    const parsedSlug = organizationSlugSchema.safeParse(raw.orgSlug);
    if (!parsedSlug.success) {
      return uploadFailure();
    }
    const file = raw.file as unknown as Record<string, unknown> | null;
    if (
      !file ||
      typeof file !== "object" ||
      typeof file.originalFilename !== "string" ||
      typeof file.contentType !== "string" ||
      typeof file.sizeBytes !== "number" ||
      !Array.isArray(file.existingAttachmentIds)
    ) {
      return uploadFailure();
    }
    const domainRejection = validateAttachmentFile({
      originalFilename: file.originalFilename,
      contentType: file.contentType,
      sizeBytes: file.sizeBytes,
    });
    if (domainRejection) {
      return {
        status: "error",
        code: "rejected",
        reason: domainRejection,
        notice: reasonNotice(domainRejection),
      };
    }
    const parsedFile = attachmentIntentInputSchema.safeParse(file);
    if (!parsedFile.success) {
      if (
        isExistingAttachmentIdsTooMany(
          parsedFile.error,
          file.existingAttachmentIds,
        )
      ) {
        return {
          status: "error",
          code: "rejected",
          reason: "too-many",
          notice: TOO_MANY_NOTICE,
        };
      }
      return uploadFailure();
    }

    const user = await requireUser();
    const claims = claimsForUser(user);
    const organization = await requireActiveOrganization(
      claims,
      parsedSlug.data,
    );
    const cookieStore = await cookies();
    const client = createServerSupabaseClient(cookieStore);

    const created = await createAttachmentUpload(
      claims,
      organization.organization.id,
      parsedFile.data,
      {
        mintUpload: (path) => mintUploadTarget(client, path),
      },
    );
    return {
      status: "upload",
      attachmentId: created.attachmentId,
      upload: created.upload,
    };
  } catch (error) {
    return mapUploadError(error);
  }
}

export async function verifyAttachmentUploadAction(input: {
  orgSlug: string;
  attachmentId: string;
}): Promise<AttachmentVerifyActionResult> {
  try {
    if (!input || typeof input !== "object") {
      return verifyFailure();
    }
    const raw = input as unknown as Record<string, unknown>;
    const parsedSlug = organizationSlugSchema.safeParse(raw.orgSlug);
    const parsedId = z.uuid().safeParse(raw.attachmentId);
    if (!parsedSlug.success || !parsedId.success) {
      return verifyFailure();
    }

    const user = await requireUser();
    const claims = claimsForUser(user);
    const organization = await requireActiveOrganization(
      claims,
      parsedSlug.data,
    );
    const summary = await verifyAttachmentUpload(
      claims,
      organization.organization.id,
      parsedId.data,
    );
    return { status: "uploaded", attachment: summary };
  } catch (error) {
    return mapVerifyError(error);
  }
}

export async function removeAttachmentUploadAction(input: {
  orgSlug: string;
  attachmentId: string;
}): Promise<AttachmentRemoveActionResult> {
  try {
    if (!input || typeof input !== "object") {
      return removeFailure();
    }
    const raw = input as unknown as Record<string, unknown>;
    const parsedSlug = organizationSlugSchema.safeParse(raw.orgSlug);
    const parsedId = z.uuid().safeParse(raw.attachmentId);
    if (!parsedSlug.success || !parsedId.success) {
      return removeFailure();
    }

    const user = await requireUser();
    const claims = claimsForUser(user);
    const organization = await requireActiveOrganization(
      claims,
      parsedSlug.data,
    );
    await removeAttachmentUpload(
      claims,
      organization.organization.id,
      parsedId.data,
    );
    return { status: "removed" };
  } catch (error) {
    return mapRemoveError(error);
  }
}
