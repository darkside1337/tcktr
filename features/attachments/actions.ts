"use server";

import { z } from "zod";
import { requireUser } from "../../lib/auth/server";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import {
  AttachmentRejectedError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  QuotaExceededError,
  UnauthenticatedError,
} from "../../lib/observability/errors";
import { organizationSlugSchema } from "../organizations/schemas";
import {
  resolveOrganizationForClaims,
  type ResolvedOrganization,
} from "../../lib/tenant/resolve-organization";
import { parseAttachmentIntent } from "./domain/validation";
import {
  createAttachmentUpload,
  removeAttachmentUpload,
  verifyAttachmentUpload,
} from "./mutations";
import {
  ATTACHMENT_QUOTA_COPY,
  ATTACHMENT_REMOVE_CONFLICT_COPY,
  ATTACHMENT_REMOVE_FAILED_COPY,
  ATTACHMENT_SESSION_EXPIRED_COPY,
  ATTACHMENT_UPLOAD_FAILED_COPY,
  attachmentRejectionNotice,
} from "./notices";
import type {
  AttachmentRemoveActionResult,
  AttachmentUploadActionResult,
  AttachmentUploadIntentInput,
  AttachmentVerifyActionResult,
} from "./schemas";

function claimsForUser(user: { id: string }): VerifiedClaims {
  return { sub: user.id, claims: { sub: user.id } };
}

function uploadFailure(): AttachmentUploadActionResult {
  return {
    status: "error",
    code: "failed",
    notice: ATTACHMENT_UPLOAD_FAILED_COPY,
  };
}

function verifyFailure(): AttachmentVerifyActionResult {
  return {
    status: "error",
    code: "failed",
    notice: ATTACHMENT_UPLOAD_FAILED_COPY,
  };
}

function removeFailure(): AttachmentRemoveActionResult {
  return {
    status: "error",
    code: "failed",
    notice: ATTACHMENT_REMOVE_FAILED_COPY,
  };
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

type CommonActionError =
  | { code: "unauthenticated"; notice: string }
  | { code: "forbidden"; notice: string };

function mapCommonError(
  error: unknown,
  forbiddenNotice: string,
): CommonActionError | null {
  if (error instanceof UnauthenticatedError) {
    return { code: "unauthenticated", notice: ATTACHMENT_SESSION_EXPIRED_COPY };
  }
  if (error instanceof ForbiddenError) {
    return { code: "forbidden", notice: forbiddenNotice };
  }
  return null;
}

function mapUploadError(error: unknown): AttachmentUploadActionResult {
  if (error instanceof AttachmentRejectedError) {
    return {
      status: "error",
      code: "rejected",
      reason: error.reason,
      notice: attachmentRejectionNotice(error.reason),
    };
  }
  if (error instanceof QuotaExceededError) {
    return { status: "error", code: "quota", notice: ATTACHMENT_QUOTA_COPY };
  }
  const common = mapCommonError(error, ATTACHMENT_UPLOAD_FAILED_COPY);
  if (common) {
    return { status: "error", ...common };
  }
  return uploadFailure();
}

function mapVerifyError(error: unknown): AttachmentVerifyActionResult {
  if (error instanceof AttachmentRejectedError) {
    return {
      status: "error",
      code: "rejected",
      reason: error.reason,
      notice: attachmentRejectionNotice(error.reason),
    };
  }
  const common = mapCommonError(error, ATTACHMENT_UPLOAD_FAILED_COPY);
  if (common) {
    return { status: "error", ...common };
  }
  if (error instanceof NotFoundError) {
    return {
      status: "error",
      code: "not-found",
      notice: ATTACHMENT_UPLOAD_FAILED_COPY,
    };
  }
  return verifyFailure();
}

function mapRemoveError(error: unknown): AttachmentRemoveActionResult {
  const common = mapCommonError(error, ATTACHMENT_REMOVE_FAILED_COPY);
  if (common) {
    return { status: "error", ...common };
  }
  if (error instanceof NotFoundError) {
    return {
      status: "error",
      code: "not-found",
      notice: ATTACHMENT_REMOVE_FAILED_COPY,
    };
  }
  if (error instanceof ConflictError) {
    return {
      status: "error",
      code: "conflict",
      notice: ATTACHMENT_REMOVE_CONFLICT_COPY,
    };
  }
  return removeFailure();
}

async function resolveAttachmentCaller(input: unknown): Promise<{
  claims: VerifiedClaims;
  organizationId: string;
  attachmentId: string;
} | null> {
  if (!input || typeof input !== "object") {
    return null;
  }
  const raw = input as Record<string, unknown>;
  const parsedSlug = organizationSlugSchema.safeParse(raw.orgSlug);
  const parsedId = z.uuid().safeParse(raw.attachmentId);
  if (!parsedSlug.success || !parsedId.success) {
    return null;
  }

  const user = await requireUser();
  const claims = claimsForUser(user);
  const organization = await requireActiveOrganization(claims, parsedSlug.data);
  return {
    claims,
    organizationId: organization.organization.id,
    attachmentId: parsedId.data,
  };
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
    const parsedIntent = parseAttachmentIntent(raw.file);
    if (parsedIntent.status === "invalid") {
      return uploadFailure();
    }
    if (parsedIntent.status === "rejected") {
      return {
        status: "error",
        code: "rejected",
        reason: parsedIntent.reason,
        notice: attachmentRejectionNotice(parsedIntent.reason),
      };
    }

    const user = await requireUser();
    const claims = claimsForUser(user);
    const organization = await requireActiveOrganization(
      claims,
      parsedSlug.data,
    );

    const created = await createAttachmentUpload(
      claims,
      organization.organization.id,
      parsedIntent.data,
    );
    return {
      status: "upload",
      attachmentId: created.attachmentId,
      upload: created.upload,
      droppedAttachmentIds: created.droppedAttachmentIds,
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
    const resolved = await resolveAttachmentCaller(input);
    if (!resolved) {
      return verifyFailure();
    }
    const summary = await verifyAttachmentUpload(
      resolved.claims,
      resolved.organizationId,
      resolved.attachmentId,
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
    const resolved = await resolveAttachmentCaller(input);
    if (!resolved) {
      return removeFailure();
    }
    await removeAttachmentUpload(
      resolved.claims,
      resolved.organizationId,
      resolved.attachmentId,
    );
    return { status: "removed" };
  } catch (error) {
    return mapRemoveError(error);
  }
}
