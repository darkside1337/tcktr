import type {
  AttachmentRejectionReason,
  ErrorParams,
} from "@/lib/observability/errors";
import type { MessageKey } from "@/lib/i18n/message-key";
import type { MessageTranslator } from "@/lib/i18n/error-message";

// Every stable code that can flow through attachment actions, mutations or
// domain validation. Keeping them in one union lets the catalog map below be
// exhaustive at compile time.
export type AttachmentErrorCode =
  | "attachment_rejected"
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "validation"
  | "quota_exceeded"
  | "session_expired"
  | "file_type"
  | "file_size"
  | "too_many"
  | "total_size"
  | "signature_mismatch"
  | "quota"
  | "upload_failed"
  | "remove_failed"
  | "remove_conflict"
  | "dropped"
  | "invalid_organization"
  | "invalid_attachment_id"
  | "not_available"
  | "already_sent"
  | "state_changed"
  | "duplicate_id"
  | "not_ready_to_bind"
  | "uploaded_file_not_found"
  | "removal_failed"
  | "invalid_input";

export const ATTACHMENT_MESSAGE_KEYS: Record<AttachmentErrorCode, MessageKey> =
  {
    attachment_rejected: "Attachments.Errors.fileType",
    unauthenticated: "Attachments.Errors.sessionExpired",
    forbidden: "Attachments.Errors.uploadFailed",
    not_found: "Attachments.Errors.uploadFailed",
    conflict: "Attachments.Errors.removeConflict",
    validation: "Attachments.Validation.invalidInput",
    quota_exceeded: "Attachments.Errors.quota",
    session_expired: "Attachments.Errors.sessionExpired",
    file_type: "Attachments.Errors.fileType",
    file_size: "Attachments.Errors.fileSize",
    too_many: "Attachments.Errors.tooMany",
    total_size: "Attachments.Errors.totalSize",
    signature_mismatch: "Attachments.Errors.signatureMismatch",
    quota: "Attachments.Errors.quota",
    upload_failed: "Attachments.Errors.uploadFailed",
    remove_failed: "Attachments.Errors.removeFailed",
    remove_conflict: "Attachments.Errors.removeConflict",
    dropped: "Attachments.Errors.dropped",
    invalid_organization: "Attachments.Errors.invalidOrganization",
    invalid_attachment_id: "Attachments.Errors.invalidAttachmentId",
    not_available: "Attachments.Errors.notAvailable",
    already_sent: "Attachments.Errors.alreadySent",
    state_changed: "Attachments.Errors.stateChanged",
    duplicate_id: "Attachments.Errors.duplicateId",
    not_ready_to_bind: "Attachments.Errors.notReadyToBind",
    uploaded_file_not_found: "Attachments.Errors.uploadedFileNotFound",
    removal_failed: "Attachments.Errors.removalFailed",
    invalid_input: "Attachments.Validation.invalidInput",
  };

export type AttachmentValidationCode = "invalid_input";

export const ATTACHMENT_VALIDATION_MESSAGE_KEYS: Record<
  AttachmentValidationCode,
  MessageKey
> = {
  invalid_input: "Attachments.Validation.invalidInput",
};

export const ATTACHMENT_REJECTION_CODES: Record<
  AttachmentRejectionReason,
  AttachmentErrorCode
> = {
  type: "file_type",
  size: "file_size",
  "too-many": "too_many",
  "total-size": "total_size",
  signature: "signature_mismatch",
};

export function attachmentRejectionCode(
  reason: AttachmentRejectionReason,
): AttachmentErrorCode {
  return ATTACHMENT_REJECTION_CODES[reason];
}

// Type-checked marker for domain/schema helpers that return a validation code.
export function attachmentValidationCode(
  code: AttachmentValidationCode,
): AttachmentValidationCode {
  return code;
}

export function attachmentMessage(
  t: MessageTranslator,
  code: AttachmentErrorCode,
  params?: ErrorParams,
): string {
  return t(ATTACHMENT_MESSAGE_KEYS[code], params);
}

export function attachmentValidationMessage(
  t: MessageTranslator,
  code: AttachmentValidationCode,
  params?: ErrorParams,
): string {
  return t(ATTACHMENT_VALIDATION_MESSAGE_KEYS[code], params);
}
