import type { AttachmentRejectionReason } from "../../../lib/observability/errors";
import type { AttachmentSummary } from "../schemas";
import {
  ATTACHMENT_REMOVE_FAILED_COPY,
  ATTACHMENT_UPLOAD_FAILED_COPY,
  attachmentRejectionNotice,
} from "./attachment-copy";

export type AttachmentFileStatus = "uploading" | "uploaded" | "rejected";

export type AttachmentFileState = {
  key: string;
  name: string;
  sizeBytes: number;
  status: AttachmentFileStatus;
  progress?: number;
  notice?: string;
  retryable?: boolean;
  busy?: boolean;
  attachmentId?: string;
};

export type AttachmentDeterministicReason = AttachmentRejectionReason | "quota";

// Deterministic rejections keep no server id and only offer Remove.
export function rejectedRow(
  row: AttachmentFileState,
  reason: AttachmentDeterministicReason,
): AttachmentFileState {
  return {
    ...row,
    status: "rejected",
    progress: 0,
    notice: attachmentRejectionNotice(reason),
    retryable: false,
    busy: false,
    attachmentId: undefined,
  };
}

export function rejectedRowWithNotice(
  row: AttachmentFileState,
  notice: string,
): AttachmentFileState {
  return {
    ...row,
    status: "rejected",
    progress: 0,
    notice,
    retryable: false,
    busy: false,
    attachmentId: undefined,
  };
}

// Transient failures keep a pending server id so Remove or Try again can
// clean it up before re-uploading.
export function transientFailureRow(
  row: AttachmentFileState,
  attachmentId: string | undefined = row.attachmentId,
): AttachmentFileState {
  return {
    ...row,
    status: "rejected",
    progress: 0,
    notice: ATTACHMENT_UPLOAD_FAILED_COPY,
    retryable: true,
    busy: false,
    attachmentId,
  };
}

export function uploadedRow(
  row: AttachmentFileState,
  summary: AttachmentSummary,
): AttachmentFileState {
  return {
    ...row,
    name: summary.originalFilename,
    sizeBytes: summary.sizeBytes,
    status: "uploaded",
    progress: 100,
    notice: undefined,
    retryable: false,
    busy: false,
    attachmentId: summary.id,
  };
}

// A failed removal leaves the row's status, size and server id untouched.
export function removeFailedRow(row: AttachmentFileState): AttachmentFileState {
  return {
    ...row,
    notice: ATTACHMENT_REMOVE_FAILED_COPY,
    busy: false,
  };
}

// Removing an in-flight upload aborts its XHR, so a failed removal cannot stay
// uploading; it becomes a retryable failure keeping any pending server id.
export function removeFailedUploadingRow(
  row: AttachmentFileState,
): AttachmentFileState {
  return {
    ...row,
    status: "rejected",
    progress: 0,
    notice: ATTACHMENT_REMOVE_FAILED_COPY,
    retryable: true,
    busy: false,
  };
}

export function hiddenAttachmentIds(
  rows: readonly AttachmentFileState[],
): string[] {
  const ids: string[] = [];
  for (const row of rows) {
    if (row.status === "uploaded" && row.attachmentId) {
      if (!ids.includes(row.attachmentId)) {
        ids.push(row.attachmentId);
      }
    }
  }
  return ids;
}

// The draft's own server rows: uploading or uploaded, never rejected rows.
export function serverAttachmentIds(
  rows: readonly AttachmentFileState[],
  excludeKey?: string,
): string[] {
  const ids: string[] = [];
  for (const row of rows) {
    if (row.key === excludeKey) continue;
    if (
      (row.status === "uploading" || row.status === "uploaded") &&
      row.attachmentId &&
      !ids.includes(row.attachmentId)
    ) {
      ids.push(row.attachmentId);
    }
  }
  return ids;
}

export function attachmentDraftSummary(rows: readonly AttachmentFileState[]): {
  uploading: boolean;
  uploadingCount: number;
  hiddenIds: string[];
  nonRejectedSizes: number[];
} {
  let uploadingCount = 0;
  const nonRejectedSizes: number[] = [];
  for (const row of rows) {
    if (row.status === "uploading") {
      uploadingCount += 1;
    }
    if (row.status !== "rejected") {
      nonRejectedSizes.push(row.sizeBytes);
    }
  }
  return {
    uploading: uploadingCount > 0,
    uploadingCount,
    hiddenIds: hiddenAttachmentIds(rows),
    nonRejectedSizes,
  };
}
