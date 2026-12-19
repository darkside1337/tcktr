import type { AttachmentRejectionReason } from "../../lib/observability/errors";

export type AttachmentFailureReason = AttachmentRejectionReason | "quota";

export const ATTACHMENT_SESSION_EXPIRED_COPY =
  "Your session has expired. Sign in again and try again.";
export const ATTACHMENT_TYPE_COPY =
  "This file type is not supported. Use PNG, JPEG, WebP, GIF, PDF, TXT, CSV or MD.";
export const ATTACHMENT_SIZE_COPY = "Each file must be 10 MB or smaller.";
export const ATTACHMENT_TOO_MANY_COPY =
  "You can add up to 5 files per message.";
export const ATTACHMENT_TOTAL_SIZE_COPY =
  "Files on one message can total 25 MB at most.";
export const ATTACHMENT_SIGNATURE_COPY =
  "This file's contents do not match its type.";
export const ATTACHMENT_QUOTA_COPY =
  "The organisation has reached its 500 MB storage limit. You can send without this file.";
export const ATTACHMENT_UPLOAD_FAILED_COPY =
  "The file could not be uploaded. Try again.";
export const ATTACHMENT_REMOVE_FAILED_COPY =
  "The file could not be removed. Try again.";
export const ATTACHMENT_REMOVE_CONFLICT_COPY =
  "This file was already sent and can no longer be removed.";

export function attachmentDroppedNotice(count: number): string {
  return count === 1
    ? "1 attachment expired and was removed, please re-add it."
    : `${count} attachments expired and were removed, please re-add them.`;
}

export function attachmentRejectionNotice(
  reason: AttachmentFailureReason,
): string {
  switch (reason) {
    case "type":
      return ATTACHMENT_TYPE_COPY;
    case "size":
      return ATTACHMENT_SIZE_COPY;
    case "too-many":
      return ATTACHMENT_TOO_MANY_COPY;
    case "total-size":
      return ATTACHMENT_TOTAL_SIZE_COPY;
    case "signature":
      return ATTACHMENT_SIGNATURE_COPY;
    case "quota":
      return ATTACHMENT_QUOTA_COPY;
  }
}
