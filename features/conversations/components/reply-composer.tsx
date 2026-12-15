import type { KeyboardEvent, ReactNode, Ref } from "react";
import { Lock } from "lucide-react";
import { cn } from "cn";
import { Button } from "../../../components/ui/button";
import { Textarea } from "../../../components/ui/textarea";
import {
  AttachmentField,
  HeldHelper,
} from "../../attachments/components/attachment-field";
import type { AttachmentFileState } from "../../attachments/components/attachment-state";
import type { ReplyVisibility } from "../schemas";

const HELD_HELPER_ID = "reply-held-helper";

export type ReplyComposerProps = {
  active?: ReplyVisibility;
  drafts?: Record<ReplyVisibility, string>;
  pending?: boolean;
  held?: boolean;
  heldByUploads?: boolean;
  cancelDisabled?: boolean;
  bodyError?: string;
  notice?: ReactNode;
  attachmentFiles?: Partial<Record<ReplyVisibility, AttachmentFileState[]>>;
  attachmentsDisabled?: boolean;
  onAddFiles?: (visibility: ReplyVisibility, files: File[]) => void;
  onRemoveAttachment?: (visibility: ReplyVisibility, key: string) => void;
  onRetryAttachment?: (visibility: ReplyVisibility, key: string) => void;
  onActiveChange?: (visibility: ReplyVisibility) => void;
  onDraftChange?: (visibility: ReplyVisibility, value: string) => void;
  onCancel?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  textareaRefs?: Partial<Record<ReplyVisibility, Ref<HTMLTextAreaElement>>>;
};

const TABS: { value: ReplyVisibility; label: string }[] = [
  { value: "public", label: "Public reply" },
  { value: "internal", label: "Internal note" },
];

// P-10's composer. One labelled tablist, one controlled textarea per panel and
// one draft per visibility, so an internal draft can never become a public
// reply. It is the thread's footer, not a card: a top border and the frame's
// padding, with the action row below the panels. The client wrapper owns the
// action state and the focus moves.
export function ReplyComposer({
  active = "public",
  drafts = { public: "", internal: "" },
  pending = false,
  held = false,
  heldByUploads = false,
  cancelDisabled,
  bodyError,
  notice,
  attachmentFiles = {},
  attachmentsDisabled = false,
  onAddFiles,
  onRemoveAttachment,
  onRetryAttachment,
  onActiveChange,
  onDraftChange,
  onCancel,
  onKeyDown,
  textareaRefs,
}: ReplyComposerProps) {
  function moveTab(
    event: KeyboardEvent<HTMLButtonElement>,
    current: ReplyVisibility,
  ) {
    if (
      event.key !== "ArrowRight" &&
      event.key !== "ArrowLeft" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }

    event.preventDefault();
    const index = TABS.findIndex((tab) => tab.value === current);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % TABS.length;
    if (event.key === "ArrowLeft")
      next = (index - 1 + TABS.length) % TABS.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = TABS.length - 1;

    onActiveChange?.(TABS[next].value);
    document.getElementById(`reply-tab-${TABS[next].value}`)?.focus();
  }

  return (
    <section
      data-reply-composer
      aria-label="Reply"
      className="border-t border-border p-4 md:p-6"
    >
      <div
        role="tablist"
        aria-label="Reply"
        className="flex items-center gap-6"
      >
        {TABS.map((tab) => {
          const selected = active === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              id={`reply-tab-${tab.value}`}
              aria-selected={selected}
              aria-controls={`reply-panel-${tab.value}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onActiveChange?.(tab.value)}
              onKeyDown={(event) => moveTab(event, tab.value)}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 border-b-2 text-[13px] leading-5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11",
                selected
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.value === "internal" ? (
                <Lock
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className="size-3.5"
                />
              ) : null}
              {tab.label}
            </button>
          );
        })}
      </div>

      {TABS.map((tab) => {
        const selected = active === tab.value;
        return (
          <div
            key={tab.value}
            role="tabpanel"
            id={`reply-panel-${tab.value}`}
            aria-labelledby={`reply-tab-${tab.value}`}
            hidden={!selected}
            className="mt-2"
          >
            <Textarea
              ref={textareaRefs?.[tab.value]}
              id={`reply-body-${tab.value}`}
              rows={4}
              value={drafts[tab.value]}
              onChange={(event) =>
                onDraftChange?.(tab.value, event.target.value)
              }
              onKeyDown={onKeyDown}
              aria-label="Write a reply"
              aria-invalid={bodyError ? true : undefined}
              aria-describedby={
                bodyError ? `reply-body-error-${tab.value}` : undefined
              }
              placeholder="Write a reply…"
              className={cn(
                "min-h-24 text-base",
                tab.value === "internal" && "bg-muted",
              )}
            />
            {bodyError ? (
              <p
                id={`reply-body-error-${tab.value}`}
                role="alert"
                className="mt-2 text-[13px] leading-5 text-error"
              >
                {bodyError}
              </p>
            ) : null}
            <div className="mt-3">
              <AttachmentField
                idPrefix={`reply-attachments-${tab.value}`}
                showLimits
                files={attachmentFiles[tab.value] ?? []}
                disabled={attachmentsDisabled}
                onAddFiles={(files) => onAddFiles?.(tab.value, files)}
                onRemove={(key) => onRemoveAttachment?.(tab.value, key)}
                onRetry={(key) => onRetryAttachment?.(tab.value, key)}
              />
            </div>
          </div>
        );
      })}

      {notice ? <div className="mt-3">{notice}</div> : null}
      {heldByUploads ? (
        <div className="mt-3">
          <HeldHelper id={HELD_HELPER_ID} />
        </div>
      ) : null}

      <div
        data-composer-actions
        className="mt-3 flex flex-wrap items-center justify-between gap-2"
      >
        <Button
          type="button"
          variant="ghost"
          disabled={cancelDisabled ?? held}
          onClick={onCancel}
          className="[@media(pointer:coarse)]:h-11"
        >
          Cancel
        </Button>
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
