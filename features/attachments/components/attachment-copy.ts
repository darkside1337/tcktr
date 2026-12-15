import type { AttachmentRejectionReason } from "../../../lib/observability/errors";
import { ATTACHMENT_CONTENT_TYPES } from "../schemas";

export type AttachmentFailureReason = AttachmentRejectionReason | "quota";

export const ATTACHMENT_LIMITS_COPY =
  "Up to 5 files, 10 MB each, 25 MB combined.";
export const ATTACHMENT_ADD_LABEL = "Add files";
export const ATTACHMENT_REMOVE_LABEL = "Remove";
export const ATTACHMENT_RETRY_LABEL = "Try again";
export const ATTACHMENT_UPLOADED_LABEL = "Uploaded";
export const ATTACHMENT_HELD_HELPER = "Wait for the uploads to finish.";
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

// The MIME list plus the extensions browsers sometimes leave untyped.
export const ATTACHMENT_INPUT_ACCEPT = [
  ...ATTACHMENT_CONTENT_TYPES,
  ".txt",
  ".csv",
  ".md",
].join(",");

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

function trimDecimal(value: number): string {
  return (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, "");
}

export function formatAttachmentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${trimDecimal(bytes / 1024)} KB`;
  }
  return `${trimDecimal(bytes / (1024 * 1024))} MB`;
}

export function formatUploadingSummary(count: number): string {
  return count === 1 ? "Uploading 1 file" : `Uploading ${count} files`;
}

export function attachmentUploadedAnnouncement(name: string): string {
  return `${name} uploaded`;
}

export function attachmentDownloadHref(id: string): string {
  return `/api/attachments/${id}/download`;
}

export function attachmentDownloadLabel(name: string, size: string): string {
  return `Download ${name} (${size})`;
}

export function clampProgress(progress: number | undefined): number {
  if (typeof progress !== "number" || !Number.isFinite(progress)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(progress)));
}
