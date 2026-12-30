import { formatAttachmentSize } from "@/lib/i18n/format";
import { identityIsolate, type IsolateText } from "@/lib/i18n/bidi";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import {
  attachmentMessage,
  attachmentRejectionCode,
} from "@/features/attachments/messages";
import type { AttachmentFailureReason } from "@/features/attachments/notices";
import {
  ATTACHMENT_CONTENT_TYPES,
  ATTACHMENT_DOWNLOAD_HREF_PREFIX,
  ATTACHMENT_EXTENSION_CONTENT_TYPES,
} from "@/features/attachments/schemas";

export { formatAttachmentSize };
export type { AttachmentFailureReason };

// The two composer surfaces own their trigger wording, so each resolves its
// label from the catalog instead of passing an English constant.
export function attachmentAttachFileLabel(t: MessageTranslator): string {
  return t("Attachments.field.attachFile");
}

export function attachmentAddAttachmentLabel(t: MessageTranslator): string {
  return t("Attachments.field.addAttachment");
}

// The MIME list plus the extensions browsers sometimes leave untyped.
export const ATTACHMENT_INPUT_ACCEPT = [
  ...ATTACHMENT_CONTENT_TYPES,
  ...Object.keys(ATTACHMENT_EXTENSION_CONTENT_TYPES),
].join(",");

export function attachmentRejectionNotice(
  t: MessageTranslator,
  reason: AttachmentFailureReason,
): string {
  if (reason === "quota") {
    return attachmentMessage(t, "quota");
  }
  return attachmentMessage(t, attachmentRejectionCode(reason));
}

export function attachmentDroppedNotice(
  t: MessageTranslator,
  count: number,
): string {
  return attachmentMessage(t, "dropped", { count });
}

export function formatUploadingSummary(
  t: MessageTranslator,
  count: number,
): string {
  return t("Attachments.field.uploading", { count });
}

export function formatUploadProgress(
  t: MessageTranslator,
  loadedBytes: number,
  sizeBytes: number,
): string {
  const loaded =
    Number.isFinite(loadedBytes) && loadedBytes > 0 ? loadedBytes : 0;
  return t("Attachments.field.progress", {
    loaded: formatAttachmentSize(loaded),
    total: formatAttachmentSize(sizeBytes),
  });
}

export function attachmentSizeRejectionLine(
  t: MessageTranslator,
  name: string,
  sizeBytes: number,
  isolate: IsolateText = identityIsolate,
): string {
  return t("Attachments.field.sizeRejection", {
    name: isolate(name),
    size: formatAttachmentSize(sizeBytes),
  });
}

export function attachmentRejectionLine(
  t: MessageTranslator,
  reason: AttachmentFailureReason,
  name: string,
  sizeBytes: number,
  isolate: IsolateText = identityIsolate,
): string {
  if (reason === "size") {
    return attachmentSizeRejectionLine(t, name, sizeBytes, isolate);
  }
  return attachmentRejectionNotice(t, reason);
}

export function attachmentRejectionTag(
  t: MessageTranslator,
  reason: AttachmentFailureReason | undefined,
): string | undefined {
  return reason === "size" ? t("Attachments.field.tooLargeTag") : undefined;
}

export function attachmentUploadedAnnouncement(
  t: MessageTranslator,
  name: string,
  isolate: IsolateText = identityIsolate,
): string {
  return t("Attachments.announce.uploaded", { name: isolate(name) });
}

export function attachmentDownloadHref(
  id: string,
  mode: "real" | "demo" = "real",
): string {
  const prefix =
    mode === "demo" ? "/demo/api/attachments" : ATTACHMENT_DOWNLOAD_HREF_PREFIX;
  return `${prefix}/${id}/download`;
}

export function attachmentDownloadLabel(
  t: MessageTranslator,
  name: string,
  size: string,
  isolate: IsolateText = identityIsolate,
): string {
  return t("Attachments.download.label", { name: isolate(name), size });
}

export function clampProgress(progress: number | undefined): number {
  if (typeof progress !== "number" || !Number.isFinite(progress)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(progress)));
}
