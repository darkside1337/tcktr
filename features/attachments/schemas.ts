import { z } from "zod";
import type { AttachmentRejectionReason } from "../../lib/observability/errors";

export const ATTACHMENT_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "text/csv",
  "text/markdown",
] as const;
export type AttachmentContentType = (typeof ATTACHMENT_CONTENT_TYPES)[number];

export const ATTACHMENT_MAX_FILE_BYTES = 10_485_760;
export const ATTACHMENT_MAX_FILES_PER_MESSAGE = 5;
export const ATTACHMENT_MAX_MESSAGE_BYTES = 26_214_400;
export const ORGANIZATION_STORAGE_QUOTA_BYTES = 524_288_000;
export const ATTACHMENT_PENDING_TTL_SECONDS = 86_400;
export const ATTACHMENT_FILENAME_MAX = 255;
export const ATTACHMENT_DOWNLOAD_HREF_PREFIX = "/api/attachments";

export type AttachmentSummary = {
  id: string;
  originalFilename: string;
  contentType: AttachmentContentType;
  sizeBytes: number;
};

export type AttachmentFileMetadata = {
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
};

export type AttachmentUploadIntentInput = {
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  existingAttachmentIds: string[];
};

export const attachmentIntentInputSchema: z.ZodType<AttachmentUploadIntentInput> =
  z.object({
    originalFilename: z.string().trim().min(1).max(ATTACHMENT_FILENAME_MAX),
    contentType: z.string().trim().min(1),
    sizeBytes: z.coerce.number().int().positive(),
    existingAttachmentIds: z
      .array(z.uuid())
      .max(ATTACHMENT_MAX_FILES_PER_MESSAGE),
  });

export function isExistingAttachmentIdsTooMany(
  error: {
    issues: readonly { code: string; path: readonly PropertyKey[] }[];
  },
  existingAttachmentIds: unknown,
): boolean {
  return (
    Array.isArray(existingAttachmentIds) &&
    existingAttachmentIds.every(
      (id) => typeof id === "string" && z.uuid().safeParse(id).success,
    ) &&
    error.issues.length > 0 &&
    error.issues.every(
      (issue) =>
        issue.code === "too_big" &&
        issue.path.length === 1 &&
        issue.path[0] === "existingAttachmentIds",
    )
  );
}

export type AttachmentUploadTarget = {
  bucket: string;
  path: string;
  token: string;
  signedUrl: string; // absolute URL; UI uploads to signedUrl only
};

export type AttachmentUploadActionResult =
  | {
      status: "upload";
      attachmentId: string;
      upload: AttachmentUploadTarget;
    }
  | {
      status: "error";
      code: "rejected" | "quota" | "unauthenticated" | "forbidden" | "failed";
      reason?: AttachmentRejectionReason;
      notice: string;
    };

export type AttachmentVerifyActionResult =
  | { status: "uploaded"; attachment: AttachmentSummary }
  | {
      status: "error";
      code:
        "rejected" | "unauthenticated" | "forbidden" | "not-found" | "failed";
      reason?: AttachmentRejectionReason;
      notice: string;
    };

export type AttachmentRemoveActionResult =
  | { status: "removed" }
  | {
      status: "error";
      code: "unauthenticated" | "forbidden" | "not-found" | "failed";
      notice: string;
    };
