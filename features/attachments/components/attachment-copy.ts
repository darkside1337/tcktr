import {
  ATTACHMENT_CONTENT_TYPES,
  ATTACHMENT_DOWNLOAD_HREF_PREFIX,
  ATTACHMENT_EXTENSION_CONTENT_TYPES,
} from "../schemas";

export {
  ATTACHMENT_QUOTA_COPY,
  ATTACHMENT_REMOVE_FAILED_COPY,
  ATTACHMENT_SESSION_EXPIRED_COPY,
  ATTACHMENT_SIGNATURE_COPY,
  ATTACHMENT_SIZE_COPY,
  ATTACHMENT_TOO_MANY_COPY,
  ATTACHMENT_TOTAL_SIZE_COPY,
  ATTACHMENT_TYPE_COPY,
  ATTACHMENT_UPLOAD_FAILED_COPY,
  attachmentRejectionNotice,
} from "../notices";
export type { AttachmentFailureReason } from "../notices";

export const ATTACHMENT_LIMITS_COPY =
  "Up to 5 files, 10 MB each, 25 MB combined.";
export const ATTACHMENT_ADD_LABEL = "Add files";
export const ATTACHMENT_REMOVE_LABEL = "Remove";
export const ATTACHMENT_RETRY_LABEL = "Try again";
export const ATTACHMENT_UPLOADED_LABEL = "Uploaded";
export const ATTACHMENT_HELD_HELPER = "Wait for the uploads to finish.";

// The MIME list plus the extensions browsers sometimes leave untyped.
export const ATTACHMENT_INPUT_ACCEPT = [
  ...ATTACHMENT_CONTENT_TYPES,
  ...Object.keys(ATTACHMENT_EXTENSION_CONTENT_TYPES),
].join(",");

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
  return `${ATTACHMENT_DOWNLOAD_HREF_PREFIX}/${id}/download`;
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
