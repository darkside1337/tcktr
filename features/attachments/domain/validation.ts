import type { AttachmentRejectionReason } from "@/lib/observability/errors";
import {
  attachmentValidationCode,
  type AttachmentValidationCode,
} from "@/features/attachments/messages";
import {
  ATTACHMENT_CONTENT_TYPES,
  ATTACHMENT_FILENAME_MAX,
  ATTACHMENT_MAX_FILE_BYTES,
  ATTACHMENT_MAX_FILES_PER_MESSAGE,
  ATTACHMENT_MAX_MESSAGE_BYTES,
  attachmentIntentInputSchema,
  isExistingAttachmentIdsTooMany,
  type AttachmentContentType,
  type AttachmentUploadIntentInput,
} from "@/features/attachments/schemas";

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

export type ParseAttachmentIntentResult =
  | { status: "ok"; data: AttachmentUploadIntentInput }
  | { status: "rejected"; reason: AttachmentRejectionReason }
  | { status: "invalid"; code: AttachmentValidationCode };

export function parseAttachmentIntent(
  raw: unknown,
): ParseAttachmentIntentResult {
  if (!raw || typeof raw !== "object") {
    return {
      status: "invalid",
      code: attachmentValidationCode("invalid_input"),
    };
  }
  const intent = raw as {
    originalFilename: string;
    contentType: string;
    sizeBytes: number;
    existingAttachmentIds: unknown[];
  };
  if (
    typeof intent.originalFilename !== "string" ||
    typeof intent.contentType !== "string" ||
    typeof intent.sizeBytes !== "number" ||
    !Array.isArray(intent.existingAttachmentIds)
  ) {
    return {
      status: "invalid",
      code: attachmentValidationCode("invalid_input"),
    };
  }
  const domainRejection = validateAttachmentFile({
    originalFilename: intent.originalFilename,
    contentType: intent.contentType,
    sizeBytes: intent.sizeBytes,
  });
  if (domainRejection) {
    return { status: "rejected", reason: domainRejection };
  }
  const parsed = attachmentIntentInputSchema.safeParse(raw);
  if (!parsed.success) {
    if (
      isExistingAttachmentIdsTooMany(parsed.error, intent.existingAttachmentIds)
    ) {
      return { status: "rejected", reason: "too-many" };
    }
    // Zod messages are English prose; only the stable code leaves the domain.
    return {
      status: "invalid",
      code: attachmentValidationCode("invalid_input"),
    };
  }
  return { status: "ok", data: parsed.data };
}

export function validateAttachmentBatch(
  existing: readonly { sizeBytes: number }[],
  incoming: { sizeBytes: number },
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
