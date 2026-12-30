import type { ReactNode } from "react";
import { Download, File as FileIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { bidiIsolatorsFor, BIDI_ISOLATE } from "@/lib/i18n/bidi";
import { isRtlLocale } from "@/lib/i18n/locale";
import {
  attachmentDownloadHref,
  attachmentDownloadLabel,
  formatAttachmentSize,
} from "./attachment-copy";
import type { AttachmentSummary } from "@/features/attachments/schemas";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";

export function AttachmentRow({
  attachment,
}: {
  attachment: AttachmentSummary;
}): ReactNode {
  const t = useTranslations();
  const mode = useWorkspaceMode();
  const isolate = bidiIsolatorsFor(isRtlLocale(useLocale())).ltr;
  const size = formatAttachmentSize(attachment.sizeBytes);
  return (
    <a
      data-attachment-row
      href={attachmentDownloadHref(attachment.id, mode)}
      aria-label={attachmentDownloadLabel(
        t,
        attachment.originalFilename,
        size,
        isolate,
      )}
      className="group flex w-full min-w-0 items-center gap-2 py-2 text-[13px] leading-5 text-foreground outline-none hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus [@media(pointer:coarse)]:min-h-11"
    >
      <FileIcon
        aria-hidden="true"
        focusable={false}
        className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground"
      />
      <span
        title={attachment.originalFilename}
        dir="ltr"
        className={`min-w-0 flex-1 truncate font-medium ${BIDI_ISOLATE}`}
      >
        {attachment.originalFilename}
      </span>{" "}
      <span
        data-testid="attachment-size"
        className="shrink-0 tabular-nums text-muted-foreground"
      >
        {size}
      </span>
      <Download
        aria-hidden="true"
        focusable={false}
        className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground"
      />
    </a>
  );
}
