import type { AttachmentRejectionReason } from "../../../lib/observability/errors";
import {
  ATTACHMENT_CONTENT_TYPES,
  type AttachmentContentType,
} from "../schemas";

export function isAttachmentContentType(
  value: string,
): value is AttachmentContentType {
  return (ATTACHMENT_CONTENT_TYPES as readonly string[]).includes(value);
}

// Stub returns null (the domain red). P2 implements in order type -> size.
export function validateAttachmentFile(_input: {
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
}): AttachmentRejectionReason | null {
  return null;
}

// Incoming metadata plus the current draft's supplied existing attachments.
export function validateAttachmentBatch(
  _existing: readonly { sizeBytes: number }[],
  _incoming: { contentType: string; sizeBytes: number },
): AttachmentRejectionReason | null {
  return null;
}
