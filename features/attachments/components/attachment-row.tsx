import type { ReactNode } from "react";
import {
  attachmentDownloadHref,
  attachmentDownloadLabel,
  formatAttachmentSize,
} from "./attachment-copy";
import type { AttachmentSummary } from "../schemas";

export function AttachmentRow({
  attachment,
}: {
  attachment: AttachmentSummary;
}): ReactNode {
  const size = formatAttachmentSize(attachment.sizeBytes);
  return (
    <a
      data-attachment-row
      href={attachmentDownloadHref(attachment.id)}
      aria-label={attachmentDownloadLabel(attachment.originalFilename, size)}
      className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-[13px] leading-5 text-foreground transition-colors outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus [@media(pointer:coarse)]:min-h-11"
    >
      <span className="min-w-0 break-all font-medium">
        {attachment.originalFilename}
      </span>{" "}
      <span className="shrink-0 text-muted-foreground">({size})</span>
    </a>
  );
}
