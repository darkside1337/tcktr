import type { KeyboardEvent, ReactNode, Ref } from "react";
import { Button } from "../../../components/ui/button";
import { Textarea } from "../../../components/ui/textarea";
import {
  AttachmentField,
  HeldHelper,
} from "../../attachments/components/attachment-field";
import type { AttachmentFileState } from "../../attachments/components/attachment-state";

const HELD_HELPER_ID = "request-held-helper";

export type RequestComposerProps = {
  draft?: string;
  pending?: boolean;
  held?: boolean;
  heldByUploads?: boolean;
  bodyError?: string;
  notice?: ReactNode;
  attachmentFiles?: readonly AttachmentFileState[];
  attachmentsDisabled?: boolean;
  onAddFiles?: (files: File[]) => void;
  onRemoveAttachment?: (key: string) => void;
  onRetryAttachment?: (key: string) => void;
  onDraftChange?: (value: string) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  textareaRef?: Ref<HTMLTextAreaElement>;
};

// The customer's live composer at the foot of P-11. It is a footer section, not
// a card: a top border and the frame's padding around the bare field, the
// attachment control and the single action row. The client wrapper owns the
// draft, the idempotency key and the action state; this view is static so it
// can be rendered without a browser.
export function RequestComposer({
  draft = "",
  pending = false,
  held = false,
  heldByUploads = false,
  bodyError,
  notice,
  attachmentFiles = [],
  attachmentsDisabled = false,
  onAddFiles,
  onRemoveAttachment,
  onRetryAttachment,
  onDraftChange,
  onKeyDown,
  textareaRef,
}: RequestComposerProps) {
  return (
    <section
      data-request-composer
      aria-label="Reply"
      className="border-t border-border p-4 md:p-6"
    >
      <Textarea
        ref={textareaRef}
        id="reply-body"
        rows={4}
        value={draft}
        onChange={(event) => onDraftChange?.(event.target.value)}
        onKeyDown={onKeyDown}
        aria-label="Write a reply"
        aria-invalid={bodyError ? true : undefined}
        aria-describedby={bodyError ? "request-reply-body-error" : undefined}
        placeholder="Write a reply…"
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
      <div className="mt-3">
        <AttachmentField
          idPrefix="request-attachments"
          showLimits
          files={attachmentFiles}
          disabled={attachmentsDisabled}
          onAddFiles={onAddFiles}
          onRemove={onRemoveAttachment}
          onRetry={onRetryAttachment}
        />
      </div>
      {notice ? <div className="mt-3">{notice}</div> : null}
      {heldByUploads ? (
        <div className="mt-3">
          <HeldHelper id={HELD_HELPER_ID} />
        </div>
      ) : null}
      <div
        data-composer-actions
        className="mt-3 flex flex-wrap items-center justify-end gap-2"
      >
        <Button
          type="submit"
          disabled={pending || held}
          aria-describedby={heldByUploads ? HELD_HELPER_ID : undefined}
          className="[@media(pointer:coarse)]:h-11 max-sm:w-full"
        >
          {pending && !held ? "Sending reply" : "Send reply"}
        </Button>
      </div>
    </section>
  );
}
