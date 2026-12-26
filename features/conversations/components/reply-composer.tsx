import type { KeyboardEvent, ReactNode, Ref } from "react";
import { useDirection } from "@base-ui/react/direction-provider";
import { cn } from "cn";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { attachmentAttachFileLabel } from "@/features/attachments/components/attachment-copy";
import {
  AttachmentField,
  HeldHelper,
} from "@/features/attachments/components/attachment-field";
import type { AttachmentFileState } from "@/features/attachments/components/attachment-state";
import type { ReplyVisibility } from "@/features/conversations/schemas";
import type { MessageKey } from "@/lib/i18n/message-key";

const HELD_HELPER_ID = "reply-held-helper";

export type ReplyComposerProps = {
  active?: ReplyVisibility;
  drafts?: Record<ReplyVisibility, string>;
  pending?: boolean;
  held?: boolean;
  sendVariant?: "default" | "secondary";
  heldByUploads?: boolean;
  bodyError?: string;
  bodyErrorVisibility?: ReplyVisibility;
  notice?: ReactNode;
  attachmentFiles?: Partial<Record<ReplyVisibility, AttachmentFileState[]>>;
  attachmentNotices?: Partial<Record<ReplyVisibility, string | null>>;
  attachmentsDisabled?: boolean;
  attachmentsOff?: boolean;
  attachmentsOffLabel?: string;
  onAddFiles?: (visibility: ReplyVisibility, files: File[]) => void;
  onRemoveAttachment?: (
    visibility: ReplyVisibility,
    key: string,
  ) => void | Promise<void>;
  onRetryAttachment?: (visibility: ReplyVisibility, key: string) => void;
  onActiveChange?: (visibility: ReplyVisibility) => void;
  onDraftChange?: (visibility: ReplyVisibility, value: string) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  textareaRefs?: Partial<Record<ReplyVisibility, Ref<HTMLTextAreaElement>>>;
};

export function bodyErrorForPanelVisibility(
  bodyError: string | undefined,
  bodyErrorVisibility: ReplyVisibility | undefined,
  panel: ReplyVisibility,
): string | undefined {
  if (!bodyError) {
    return undefined;
  }
  if (bodyErrorVisibility && bodyErrorVisibility !== panel) {
    return undefined;
  }
  return bodyError;
}

const TABS: { value: ReplyVisibility; labelKey: MessageKey }[] = [
  { value: "public", labelKey: "Conversations.composer.tabs.public" },
  { value: "internal", labelKey: "Conversations.composer.tabs.internal" },
];

// Arrow keys follow the reading direction: in RTL the tab row runs right to
// left, so ArrowLeft is "next" and ArrowRight is "previous".
export function nextReplyTab(
  key: string,
  current: ReplyVisibility,
  direction: "ltr" | "rtl",
): ReplyVisibility | null {
  const index = TABS.findIndex((tab) => tab.value === current);
  if (index < 0) return null;

  const forward = direction === "rtl" ? "ArrowLeft" : "ArrowRight";
  const backward = direction === "rtl" ? "ArrowRight" : "ArrowLeft";

  if (key === forward) return TABS[(index + 1) % TABS.length].value;
  if (key === backward)
    return TABS[(index - 1 + TABS.length) % TABS.length].value;
  if (key === "Home") return TABS[0].value;
  if (key === "End") return TABS[TABS.length - 1].value;
  return null;
}

// P-10's composer. One labelled tablist, one controlled textarea per panel and
// one draft (and attachment list) per visibility, so an internal draft can
// never become a public reply. It is the thread's footer, not a card: a top
// border and the frame's padding, with the notice slot above the tabs and the
// action row below the panels. Frame parity: tabs Reply / Internal note, a
// visible Message label, ghost Attach file left and Send reply right on one
// footer row (full-width Send on phones), and no Cancel control — drafts are
// cleared by sending, per-row Remove, or leaving the page. Both visibility
// attachment fields stay mounted in the footer (the inactive one hidden) so
// each panel keeps its own upload list and unique input ids.
export function ReplyComposer({
  active = "public",
  drafts = { public: "", internal: "" },
  pending = false,
  held = false,
  sendVariant = "default",
  heldByUploads = false,
  bodyError,
  bodyErrorVisibility,
  notice,
  attachmentFiles = {},
  attachmentNotices = {},
  attachmentsDisabled = false,
  attachmentsOff = false,
  attachmentsOffLabel,
  onAddFiles,
  onRemoveAttachment,
  onRetryAttachment,
  onActiveChange,
  onDraftChange,
  onKeyDown,
  textareaRefs,
}: ReplyComposerProps) {
  const direction = useDirection();
  const t = useTranslations();
  const uploadsHeld = heldByUploads && !attachmentsOff;

  function moveTab(
    event: KeyboardEvent<HTMLButtonElement>,
    current: ReplyVisibility,
  ) {
    const next = nextReplyTab(event.key, current, direction);
    if (!next) return;

    event.preventDefault();
    onActiveChange?.(next);
    document.getElementById(`reply-tab-${next}`)?.focus();
  }

  return (
    <section
      data-reply-composer
      aria-label={t("Conversations.composer.sectionLabel")}
      className="border-t border-border p-4 md:p-6"
    >
      {notice ? <div className="mb-3">{notice}</div> : null}
      <div
        role="tablist"
        aria-label={t("Conversations.composer.tablistLabel")}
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
                "inline-flex h-9 items-center gap-1.5 border-b-2 text-[13px] leading-5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11 [@media(max-width:900px)]:h-11",
                selected
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t(tab.labelKey)}
            </button>
          );
        })}
      </div>

      {TABS.map((tab) => {
        const selected = active === tab.value;
        const panelBodyError = bodyErrorForPanelVisibility(
          bodyError,
          bodyErrorVisibility,
          tab.value,
        );
        return (
          <div
            key={tab.value}
            role="tabpanel"
            id={`reply-panel-${tab.value}`}
            aria-labelledby={`reply-tab-${tab.value}`}
            hidden={!selected}
            className="mt-2"
          >
            <label
              htmlFor={`reply-body-${tab.value}`}
              className="mb-2 flex items-center gap-2 text-[13px] leading-5 font-medium text-foreground select-none"
            >
              {t("Conversations.composer.messageLabel")}
            </label>
            <Textarea
              ref={textareaRefs?.[tab.value]}
              id={`reply-body-${tab.value}`}
              rows={4}
              value={drafts[tab.value]}
              onChange={(event) =>
                onDraftChange?.(tab.value, event.target.value)
              }
              onKeyDown={onKeyDown}
              aria-invalid={panelBodyError ? true : undefined}
              aria-describedby={
                panelBodyError ? `reply-body-error-${tab.value}` : undefined
              }
              placeholder={t("Conversations.composer.placeholder")}
              className={cn(
                "min-h-24 text-base",
                tab.value === "internal" && "bg-muted",
              )}
            />
            {panelBodyError ? (
              <p
                id={`reply-body-error-${tab.value}`}
                role="alert"
                className="mt-2 text-[13px] leading-5 text-error"
              >
                {panelBodyError}
              </p>
            ) : null}
          </div>
        );
      })}

      <div
        data-composer-actions
        className="mt-3 flex flex-col gap-3 md:flex-row md:items-start md:justify-between"
      >
        <div className="min-w-0 flex-1">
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
            TABS.map((tab) => (
              <div key={tab.value} hidden={active !== tab.value}>
                <AttachmentField
                  idPrefix={`reply-attachments-${tab.value}`}
                  variant="composer"
                  addLabel={attachmentAttachFileLabel(t)}
                  showLimits={false}
                  files={attachmentFiles[tab.value] ?? []}
                  draftNotice={attachmentNotices[tab.value]}
                  disabled={attachmentsDisabled}
                  onAddFiles={(files) => onAddFiles?.(tab.value, files)}
                  onRemove={(key) => onRemoveAttachment?.(tab.value, key)}
                  onRetry={(key) => onRetryAttachment?.(tab.value, key)}
                />
              </div>
            ))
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
            ? t("Conversations.composer.sending")
            : t("Conversations.composer.send")}
        </Button>
      </div>
    </section>
  );
}
