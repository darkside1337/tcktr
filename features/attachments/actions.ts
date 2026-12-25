"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth/server";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import {
  AttachmentRejectedError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  QuotaExceededError,
  UnauthenticatedError,
  isCodedError,
} from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import { getActionTranslator } from "@/lib/i18n/server";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import { organizationSlugSchema } from "@/features/organizations/schemas";
import {
  resolveOrganizationForClaims,
  type ResolvedOrganization,
} from "@/lib/tenant/resolve-organization";
import { parseAttachmentIntent } from "./domain/validation";
import { isDemoEnabled, isDemoUploadsEnabled } from "@/lib/demo/config";
import {
  createAttachmentUpload,
  removeAttachmentUpload,
  verifyAttachmentUpload,
} from "./mutations";
import {
  attachmentMessage,
  attachmentRejectionCode,
  type AttachmentErrorCode,
} from "./messages";
import type {
  AttachmentRemoveActionResult,
  AttachmentUploadActionResult,
  AttachmentUploadIntentInput,
  AttachmentVerifyActionResult,
} from "./schemas";

function claimsForUser(user: { id: string }): VerifiedClaims {
  return { sub: user.id, claims: { sub: user.id } };
}

function rejectionNotice(
  t: MessageTranslator,
  error: AttachmentRejectedError,
): string {
  const code: AttachmentErrorCode =
    error.code === "not_ready_to_bind"
      ? "not_ready_to_bind"
      : attachmentRejectionCode(error.reason);
  return attachmentMessage(t, code);
}

function uploadsBlockedByDemo(): boolean {
  return isDemoEnabled() && !isDemoUploadsEnabled();
}

function uploadsBlockedResult(t: MessageTranslator): {
  status: "error";
  code: "forbidden";
  notice: string;
} {
  return {
    status: "error",
    code: "forbidden",
    notice: attachmentMessage(t, "upload_failed"),
  };
}

function uploadFailure(t: MessageTranslator): AttachmentUploadActionResult {
  return {
    status: "error",
    code: "failed",
    notice: attachmentMessage(t, "upload_failed"),
  };
}

function verifyFailure(t: MessageTranslator): AttachmentVerifyActionResult {
  return {
    status: "error",
    code: "failed",
    notice: attachmentMessage(t, "upload_failed"),
  };
}

function removeFailure(t: MessageTranslator): AttachmentRemoveActionResult {
  return {
    status: "error",
    code: "failed",
    notice: attachmentMessage(t, "remove_failed"),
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
  t: MessageTranslator,
  error: unknown,
  forbiddenCode: AttachmentErrorCode,
): CommonActionError | null {
  if (error instanceof UnauthenticatedError) {
    return {
      code: "unauthenticated",
      notice: attachmentMessage(t, "session_expired"),
    };
  }
  if (error instanceof ForbiddenError) {
    return { code: "forbidden", notice: attachmentMessage(t, forbiddenCode) };
  }
  return null;
}

function mapUploadError(
  t: MessageTranslator,
  error: unknown,
): AttachmentUploadActionResult {
  if (error instanceof AttachmentRejectedError) {
    return {
      status: "error",
      code: "rejected",
      reason: error.reason,
      notice: rejectionNotice(t, error),
    };
  }
  if (error instanceof QuotaExceededError) {
    return {
      status: "error",
      code: "quota",
      notice: attachmentMessage(t, "quota"),
    };
  }
  const common = mapCommonError(t, error, "upload_failed");
  if (common) {
    return { status: "error", ...common };
  }
  return uploadFailure(t);
}

function mapVerifyError(
  t: MessageTranslator,
  error: unknown,
): AttachmentVerifyActionResult {
  if (error instanceof AttachmentRejectedError) {
    return {
      status: "error",
      code: "rejected",
      reason: error.reason,
      notice: rejectionNotice(t, error),
    };
  }
  const common = mapCommonError(t, error, "upload_failed");
  if (common) {
    return { status: "error", ...common };
  }
  if (error instanceof NotFoundError) {
    return {
      status: "error",
      code: "not-found",
      notice: attachmentMessage(t, "upload_failed"),
    };
  }
  return verifyFailure(t);
}

function mapRemoveError(
  t: MessageTranslator,
  error: unknown,
): AttachmentRemoveActionResult {
  const common = mapCommonError(t, error, "remove_failed");
  if (common) {
    return { status: "error", ...common };
  }
  if (error instanceof NotFoundError) {
    return {
      status: "error",
      code: "not-found",
      notice: attachmentMessage(t, "remove_failed"),
    };
  }
  if (error instanceof ConflictError) {
    if (error.code === "removal_failed") {
      return {
        status: "error",
        code: "failed",
        notice: attachmentMessage(t, "remove_failed"),
      };
    }
    return {
      status: "error",
      code: "conflict",
      notice: attachmentMessage(t, "remove_conflict"),
    };
  }
  return removeFailure(t);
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
  const t = await getActionTranslator();
  try {
    if (uploadsBlockedByDemo()) {
      return uploadsBlockedResult(t);
    }
    if (!input || typeof input !== "object") {
      return uploadFailure(t);
    }
    const raw = input as unknown as Record<string, unknown>;
    const parsedSlug = organizationSlugSchema.safeParse(raw.orgSlug);
    if (!parsedSlug.success) {
      return uploadFailure(t);
    }
    const parsedIntent = parseAttachmentIntent(raw.file);
    if (parsedIntent.status === "invalid") {
      return uploadFailure(t);
    }
    if (parsedIntent.status === "rejected") {
      return {
        status: "error",
        code: "rejected",
        reason: parsedIntent.reason,
        notice: attachmentMessage(
          t,
          attachmentRejectionCode(parsedIntent.reason),
        ),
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
    if (!isCodedError(error)) {
      await logError("action.attachments.upload_request.failed", error, {
        action: "requestAttachmentUploadAction",
      });
    }
    return mapUploadError(t, error);
  }
}

export async function verifyAttachmentUploadAction(input: {
  orgSlug: string;
  attachmentId: string;
}): Promise<AttachmentVerifyActionResult> {
  const t = await getActionTranslator();
  try {
    if (uploadsBlockedByDemo()) {
      return uploadsBlockedResult(t);
    }
    const resolved = await resolveAttachmentCaller(input);
    if (!resolved) {
      return verifyFailure(t);
    }
    const summary = await verifyAttachmentUpload(
      resolved.claims,
      resolved.organizationId,
      resolved.attachmentId,
    );
    return { status: "uploaded", attachment: summary };
  } catch (error) {
    if (!isCodedError(error)) {
      await logError("action.attachments.upload_verify.failed", error, {
        action: "verifyAttachmentUploadAction",
      });
    }
    return mapVerifyError(t, error);
  }
}

export async function removeAttachmentUploadAction(input: {
  orgSlug: string;
  attachmentId: string;
}): Promise<AttachmentRemoveActionResult> {
  const t = await getActionTranslator();
  try {
    const resolved = await resolveAttachmentCaller(input);
    if (!resolved) {
      return removeFailure(t);
    }
    await removeAttachmentUpload(
      resolved.claims,
      resolved.organizationId,
      resolved.attachmentId,
    );
    return { status: "removed" };
  } catch (error) {
    if (!isCodedError(error)) {
      await logError("action.attachments.upload_remove.failed", error, {
        action: "removeAttachmentUploadAction",
      });
    }
    return mapRemoveError(t, error);
  }
}
