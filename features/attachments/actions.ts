"use server";

import type {
  AttachmentRemoveActionResult,
  AttachmentUploadActionResult,
  AttachmentUploadIntentInput,
  AttachmentVerifyActionResult,
} from "./schemas";

const UPLOAD_FAILED_NOTICE = "The file could not be uploaded. Try again.";
const REMOVE_FAILED_NOTICE = "The file could not be removed. Try again.";

export async function requestAttachmentUploadAction(_input: {
  orgSlug: string;
  file: AttachmentUploadIntentInput;
}): Promise<AttachmentUploadActionResult> {
  return { status: "error", code: "failed", notice: UPLOAD_FAILED_NOTICE };
}

export async function verifyAttachmentUploadAction(_input: {
  orgSlug: string;
  attachmentId: string;
}): Promise<AttachmentVerifyActionResult> {
  return { status: "error", code: "failed", notice: UPLOAD_FAILED_NOTICE };
}

export async function removeAttachmentUploadAction(_input: {
  orgSlug: string;
  attachmentId: string;
}): Promise<AttachmentRemoveActionResult> {
  return { status: "error", code: "failed", notice: REMOVE_FAILED_NOTICE };
}
