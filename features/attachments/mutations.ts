import "server-only";
import type {
  DbTransaction,
  VerifiedClaims,
} from "../../lib/db/with-user-transaction";
import type {
  AttachmentSummary,
  AttachmentUploadIntentInput,
  AttachmentUploadTarget,
} from "./schemas";

export type AttachmentReapSummary = {
  attempted: number;
  reclaimed: number;
  failed: number;
};

export type AttachmentStorageDeps = {
  // Required by createAttachmentUpload; the action supplies a user-scoped
  // mintUploadTarget(client, path) with no secret-key fallback.
  mintUpload?: (path: string) => Promise<AttachmentUploadTarget>;
  inspectObject?: (input: {
    path: string;
    reservedSizeBytes: number;
    contentType: string;
  }) => Promise<import("../../lib/storage").StoredObjectInspection>;
  deleteObject?: (path: string) => Promise<void>;
};

export async function createAttachmentUpload(
  _verifiedClaims: VerifiedClaims | null,
  _organizationId: string,
  _input: AttachmentUploadIntentInput,
  _deps: AttachmentStorageDeps & {
    mintUpload: NonNullable<AttachmentStorageDeps["mintUpload"]>;
  },
): Promise<{ attachmentId: string; upload: AttachmentUploadTarget }> {
  throw new Error("not implemented");
}

export async function verifyAttachmentUpload(
  _verifiedClaims: VerifiedClaims | null,
  _organizationId: string,
  _attachmentId: string,
  _deps?: AttachmentStorageDeps,
): Promise<AttachmentSummary> {
  throw new Error("not implemented");
}

export async function removeAttachmentUpload(
  _verifiedClaims: VerifiedClaims | null,
  _organizationId: string,
  _attachmentId: string,
  _deps?: AttachmentStorageDeps,
): Promise<void> {
  throw new Error("not implemented");
}

export async function reapAttachments(
  _deps?: AttachmentStorageDeps,
): Promise<AttachmentReapSummary> {
  throw new Error("not implemented");
}

export async function bindAttachmentsInTransaction(
  _tx: DbTransaction,
  _input: {
    organizationId: string;
    messageId: string;
    attachmentIds: readonly string[];
  },
): Promise<void> {
  throw new Error("not implemented");
}
