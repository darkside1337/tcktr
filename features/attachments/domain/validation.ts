import type { AttachmentRejectionReason } from "../../../lib/observability/errors";
import {
  ATTACHMENT_CONTENT_TYPES,
  ATTACHMENT_FILENAME_MAX,
  ATTACHMENT_MAX_FILE_BYTES,
  ATTACHMENT_MAX_FILES_PER_MESSAGE,
  ATTACHMENT_MAX_MESSAGE_BYTES,
  type AttachmentContentType,
} from "../schemas";

export function isAttachmentContentType(
  value: string,
): value is AttachmentContentType {
  return (ATTACHMENT_CONTENT_TYPES as readonly string[]).includes(value);
}

export function validateAttachmentFile(input: {
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
}): AttachmentRejectionReason | null {
  if (!isAttachmentContentType(input.contentType)) {
    return "type";
  }
  const filename = input.originalFilename.trim();
  if (filename.length < 1 || filename.length > ATTACHMENT_FILENAME_MAX) {
    return "type";
  }
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes <= 0 ||
    input.sizeBytes > ATTACHMENT_MAX_FILE_BYTES
  ) {
    return "size";
  }
  return null;
}

export function validateAttachmentBatch(
  existing: readonly { sizeBytes: number }[],
  incoming: { contentType: string; sizeBytes: number },
): AttachmentRejectionReason | null {
  if (existing.length + 1 > ATTACHMENT_MAX_FILES_PER_MESSAGE) {
    return "too-many";
  }
  const combined =
    existing.reduce((total, item) => total + item.sizeBytes, 0) +
    incoming.sizeBytes;
  if (combined > ATTACHMENT_MAX_MESSAGE_BYTES) {
    return "total-size";
  }
  return null;
}
