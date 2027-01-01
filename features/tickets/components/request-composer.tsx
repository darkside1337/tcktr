import type { KeyboardEvent, ReactNode, Ref } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { attachmentAddAttachmentLabel } from "@/features/attachments/components/attachment-copy";
import {
  AttachmentField,
  HeldHelper,
} from "@/features/attachments/components/attachment-field";
import type { AttachmentFileState } from "@/features/attachments/components/attachment-state";

const HELD_HELPER_ID = "request-held-helper";
const EMPTY_ATTACHMENT_FILES: readonly AttachmentFileState[] = [];

export type RequestComposerProps = {
  draft?: string;
  pending?: boolean;
  held?: boolean;
  sendVariant?: "default" | "secondary";
  heldByUploads?: boolean;
  bodyError?: string;
  notice?: ReactNode;
  attachmentFiles?: readonly AttachmentFileState[];
  attachmentNotice?: string | null;
  attachmentsDisabled?: boolean;
  attachmentsOff?: boolean;
  attachmentsOffLabel?: string;
  onAddFiles?: (files: File[]) => void;
  onRemoveAttachment?: (key: string) => void | Promise<void>;
  onRetryAttachment?: (key: string) => void;
  onDraftChange?: (value: string) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  textareaRef?: Ref<HTMLTextAreaElement>;
};

// The customer's live composer at the foot of P-11. It is a footer section, not
// a card: a top border and the frame's padding around the bare field, the
// attachment control and the single action row. The client wrapper owns the
// draft, the idempotency key and the action state; this view is static so it
// can be rendered without a browser. The notice slot sits above the field so
// the conflict warning panel leads the composer (frame parity); the footer
// keeps limits + Add attachment on one line left and Send reply right on
// desktop, stacked with a full-width Send on phones.
export function RequestComposer({
  draft = "",
  pending = false,
  held = false,
  sendVariant = "default",
  heldByUploads = false,
  bodyError,
  notice,
  attachmentFiles = EMPTY_ATTACHMENT_FILES,
  attachmentNotice,
  attachmentsDisabled = false,
  attachmentsOff = false,
  attachmentsOffLabel,
  onAddFiles,
  onRemoveAttachment,
  onRetryAttachment,
  onDraftChange,
  onKeyDown,
  textareaRef,
}: RequestComposerProps) {
  const t = useTranslations();
  const uploadsHeld = heldByUploads && !attachmentsOff;
  return (
    <section
      data-request-composer
      aria-label={t("Tickets.composer.sectionLabel")}
      className="border-t border-border p-4 md:p-6"
    >
      {notice ? <div className="mb-3">{notice}</div> : null}
      <label
        htmlFor="reply-body"
        className="mb-2 flex items-center gap-2 text-[13px] leading-5 font-medium text-foreground select-none"
      >
        {t("Tickets.composer.replyLabel")}
      </label>
      <Textarea
        ref={textareaRef}
        id="reply-body"
        rows={4}
        value={draft}
        onChange={(event) => onDraftChange?.(event.target.value)}
        onKeyDown={onKeyDown}
        aria-invalid={bodyError ? true : undefined}
        aria-describedby={bodyError ? "request-reply-body-error" : undefined}
        placeholder={t("Tickets.composer.placeholder")}
        className="min-h-24 text-base"
      />
      {bodyError ? (
        <p
          id="request-reply-body-error"
          role="alert"
          className="mt-2 text-[13px] leading-5 text-error"
        >
          {bodyError}
        </p>
      ) : null}
      <div
        data-composer-actions
        className="mt-3 flex flex-col gap-3 md:flex-row md:items-start md:justify-between"
      >
        <div className="min-w-0 flex-1 [&_[data-attachment-field]]:flex-row [&_[data-attachment-field]]:flex-wrap [&_[data-attachment-field]]:items-center [&_[data-attachment-list]]:basis-full [&_[data-attachment-rejection]]:basis-full [&_[data-attachment-summary]]:basis-full">
          {attachmentsOff ? (
            attachmentsOffLabel ? (
              <p
                data-attachments-off
                className="text-[13px] leading-5 text-muted-foreground"
              >
                {attachmentsOffLabel}
              </p>
            ) : null
          ) : (
            <AttachmentField
              idPrefix="request-attachments"
              variant="composer"
              addLabel={attachmentAddAttachmentLabel(t)}
              showLimits
              files={attachmentFiles}
              draftNotice={attachmentNotice}
              disabled={attachmentsDisabled}
              onAddFiles={onAddFiles}
              onRemove={onRemoveAttachment}
              onRetry={onRetryAttachment}
            />
          )}
        </div>
        {uploadsHeld ? (
          <div className="md:pt-2">
            <HeldHelper id={HELD_HELPER_ID} />
          </div>
        ) : null}
        <Button
          type="submit"
          variant={held ? "held" : sendVariant}
          disabled={pending || held}
          aria-describedby={uploadsHeld ? HELD_HELPER_ID : undefined}
          className="shrink-0 [@media(pointer:coarse)]:h-11 [@media(max-width:900px)]:h-11 max-sm:w-full"
        >
          {pending && !held
            ? t("Tickets.composer.sending")
            : t("Tickets.composer.send")}
        </Button>
      </div>
    </section>
  );
}
