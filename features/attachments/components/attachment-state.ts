import type { MessageTranslator } from "@/lib/i18n/error-message";
import type { AttachmentSummary } from "@/features/attachments/schemas";
import {
  attachmentRejectionNotice,
  type AttachmentFailureReason,
} from "./attachment-copy";

export type AttachmentFileStatus = "uploading" | "uploaded" | "rejected";

export type AttachmentFileState = {
  key: string;
  name: string;
  sizeBytes: number;
  status: AttachmentFileStatus;
  progress?: number;
  loadedBytes?: number;
  reason?: AttachmentFailureReason;
  notice?: string;
  retryable?: boolean;
  busy?: boolean;
  attachmentId?: string;
};

// Deterministic rejections keep no server id and only offer Remove.
export function rejectedRow(
  t: MessageTranslator,
  row: AttachmentFileState,
  reason: AttachmentFailureReason,
): AttachmentFileState {
  return rejectedRowWithNotice(
    row,
    attachmentRejectionNotice(t, reason),
    reason,
  );
}

export function rejectedRowWithNotice(
  row: AttachmentFileState,
  notice: string,
  reason?: AttachmentFailureReason,
): AttachmentFileState {
  return {
    ...row,
    status: "rejected",
    progress: 0,
    loadedBytes: 0,
    reason,
    notice,
    retryable: false,
    busy: false,
    attachmentId: undefined,
  };
}

// Transient failures keep a pending server id so Remove or Try again can
// clean it up before re-uploading.
export function transientFailureRow(
  t: MessageTranslator,
  row: AttachmentFileState,
  attachmentId: string | undefined = row.attachmentId,
): AttachmentFileState {
  return {
    ...row,
    status: "rejected",
    progress: 0,
    loadedBytes: 0,
    reason: undefined,
    notice: t("Attachments.Errors.uploadFailed"),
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
    loadedBytes: summary.sizeBytes,
    reason: undefined,
    notice: undefined,
    retryable: false,
    busy: false,
    attachmentId: summary.id,
  };
}

// A failed removal leaves the row's status, size and server id untouched.
export function removeFailedRow(
  t: MessageTranslator,
  row: AttachmentFileState,
): AttachmentFileState {
  return {
    ...row,
    reason: undefined,
    notice: t("Attachments.Errors.removeFailed"),
    busy: false,
  };
}

// Removing an in-flight upload aborts its XHR, so a failed removal cannot stay
// uploading; it becomes a retryable failure keeping any pending server id.
export function removeFailedUploadingRow(
  t: MessageTranslator,
  row: AttachmentFileState,
): AttachmentFileState {
  return {
    ...row,
    status: "rejected",
    progress: 0,
    loadedBytes: 0,
    reason: undefined,
    notice: t("Attachments.Errors.removeFailed"),
    retryable: true,
    busy: false,
  };
}

function collectAttachmentIds(
  rows: readonly AttachmentFileState[],
  include: (row: AttachmentFileState) => boolean,
  excludeKey?: string,
): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.key === excludeKey) continue;
    if (!include(row) || !row.attachmentId || seen.has(row.attachmentId)) {
      continue;
    }
    seen.add(row.attachmentId);
    ids.push(row.attachmentId);
  }
  return ids;
}

export function hiddenAttachmentIds(
  rows: readonly AttachmentFileState[],
): string[] {
  return collectAttachmentIds(rows, (row) => row.status === "uploaded");
}

// The draft's own server rows: uploading or uploaded, never rejected rows.
export function serverAttachmentIds(
  rows: readonly AttachmentFileState[],
  excludeKey?: string,
): string[] {
  return collectAttachmentIds(
    rows,
    (row) => row.status === "uploading" || row.status === "uploaded",
    excludeKey,
  );
}

export type AttachmentPruneResult<T extends AttachmentFileState> = {
  rows: T[];
  removedKeys: string[];
};

// The server drops draft ids it can no longer accept. Prune every row that
// still points at one (uploading, uploaded or failed) so hidden ids and size
// counts stop carrying it; the caller aborts their in-flight work.
export function pruneDroppedAttachmentRows<T extends AttachmentFileState>(
  rows: readonly T[],
  droppedIds: readonly string[],
): AttachmentPruneResult<T> {
  if (droppedIds.length === 0) {
    return { rows: [...rows], removedKeys: [] };
  }
  const dropped = new Set(droppedIds);
  const removedKeys: string[] = [];
  const kept = rows.filter((row) => {
    if (!row.attachmentId || !dropped.has(row.attachmentId)) {
      return true;
    }
    removedKeys.push(row.key);
    return false;
  });
  return { rows: kept, removedKeys };
}

export function attachmentDraftSummary(rows: readonly AttachmentFileState[]): {
  uploading: boolean;
  uploadingCount: number;
  hiddenIds: string[];
} {
  let uploadingCount = 0;
  for (const row of rows) {
    if (row.status === "uploading") {
      uploadingCount += 1;
    }
  }
  return {
    uploading: uploadingCount > 0,
    uploadingCount,
    hiddenIds: hiddenAttachmentIds(rows),
  };
}
