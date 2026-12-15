"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { InlineNotice } from "../../../components/shared/inline-notice";
import { AttachmentSessionNotice } from "../../attachments/components/attachment-session-notice";
import { useAttachmentUploads } from "../../attachments/components/use-attachment-uploads";
import { replyAction, type ReplyActionState } from "../actions";
import type { ReplyVisibility } from "../schemas";
import { submitsOnEnter } from "./enter-to-send";
import { ReplyComposer } from "./reply-composer";
import { ReplyComposerExpired } from "./reply-composer-saved";

const INITIAL_STATE: ReplyActionState = { status: "idle" };

const NOTICE_LINK =
  "font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function signInHrefForCurrentUrl(): string {
  const next = `${window.location.pathname}${window.location.search}`;
  return `/login?${new URLSearchParams({
    reason: "session-expired",
    next,
  }).toString()}`;
}

type ReplyComposerLiveProps = {
  orgSlug: string;
  ticketId: string;
  version: number;
  reviewHref: string;
  initialIdempotencyKey: string;
};

// The P-10 client wrapper. Each panel keeps its own draft and attachments, the
// key survives a failed send, and a success rotates it and moves focus to the
// new entry. A stale conflict holds the action, keeps the draft and offers a
// full reload.
export function ReplyComposerLive({
  orgSlug,
  ticketId,
  version,
  reviewHref,
  initialIdempotencyKey,
}: ReplyComposerLiveProps) {
  const [state, formAction, pending] = useActionState(
    replyAction,
    INITIAL_STATE,
  );
  const [active, setActive] = useState<ReplyVisibility>("public");
  const [drafts, setDrafts] = useState<Record<ReplyVisibility, string>>({
    public: "",
    internal: "",
  });
  const [idempotencyKey, setIdempotencyKey] = useState(initialIdempotencyKey);
  const [attachmentAnnouncement, setAttachmentAnnouncement] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const publicRef = useRef<HTMLTextAreaElement>(null);
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const handledState = useRef<ReplyActionState | null>(null);

  const publicUploads = useAttachmentUploads({
    orgSlug,
    onAnnounce: setAttachmentAnnouncement,
  });
  const internalUploads = useAttachmentUploads({
    orgSlug,
    onAnnounce: setAttachmentAnnouncement,
  });
  const activeUploads = active === "public" ? publicUploads : internalUploads;
  const activePanelUploading = activeUploads.uploading;
  const attachmentSessionExpired =
    publicUploads.sessionExpired || internalUploads.sessionExpired;

  const conflict = state.status === "error" && state.code === "conflict";
  const held = conflict || activePanelUploading;

  // The status renders straight from the action state, so it is announced as
  // soon as the action resolves.
  const sendAnnouncement =
    state.status === "sent"
      ? state.visibility === "internal"
        ? "Internal note added"
        : "Reply sent"
      : "";
  const announcement = sendAnnouncement || attachmentAnnouncement;

  useEffect(() => {
    if (state.status !== "sent" || handledState.current === state) {
      return;
    }
    handledState.current = state;
    const sentUploads =
      state.visibility === "public" ? publicUploads : internalUploads;
    sentUploads.clearLocal();
    setAttachmentAnnouncement("");
    setDrafts((current) => ({ ...current, [state.visibility]: "" }));
    setIdempotencyKey(crypto.randomUUID());
    const entries = document.querySelectorAll<HTMLElement>(
      "[data-message-entry]",
    );
    entries[entries.length - 1]?.focus();
  }, [state, publicUploads, internalUploads]);

  // The conflict's only exit is a full reload, so focus lands on that link.
  useEffect(() => {
    if (!conflict) {
      return;
    }
    formRef.current
      ?.querySelector<HTMLAnchorElement>("[data-reply-review]")
      ?.focus();
  }, [conflict]);

  const refs = {
    public: publicRef,
    internal: internalRef,
  };

  function handleActiveChange(visibility: ReplyVisibility) {
    setActive(visibility);
  }

  function handleDraftChange(visibility: ReplyVisibility, value: string) {
    setDrafts((current) => ({ ...current, [visibility]: value }));
  }

  async function handleCancel() {
    if (cancelling) return;
    const panel = active;
    const uploads = panel === "public" ? publicUploads : internalUploads;
    setCancelling(true);
    uploads.abortAll();
    try {
      await uploads.removeAllServerRows();
    } finally {
      setCancelling(false);
    }
    setDrafts((current) => ({ ...current, [panel]: "" }));
    uploads.clearLocal();
    refs[panel].current?.focus();
  }

  // Enter sends the active panel's draft through the same form as the button;
  // Shift+Enter falls through to the textarea's newline. While held, Enter is
  // swallowed so the draft stays byte-identical.
  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!submitsOnEnter(event)) {
      return;
    }
    event.preventDefault();
    if (pending || held) {
      return;
    }
    formRef.current?.requestSubmit();
  }

  const expired = state.status === "error" && state.code === "unauthenticated";

  const sendNotice =
    state.status === "error" ? (
      <InlineNotice
        tone={state.code === "closed" ? "warning" : "error"}
        title={state.notice}
      >
        {conflict ? (
          <>
            {state.body ? `${state.body} ` : null}
            <a data-reply-review href={reviewHref} className={NOTICE_LINK}>
              Review the latest
            </a>
          </>
        ) : undefined}
      </InlineNotice>
    ) : null;

  const sessionNotice = attachmentSessionExpired ? (
    <AttachmentSessionNotice signInHref={signInHrefForCurrentUrl()} />
  ) : null;

  return (
    <div data-reply-composer-live>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <form action={formAction} ref={formRef}>
        <input type="hidden" name="orgSlug" value={orgSlug} />
        <input type="hidden" name="ticketId" value={ticketId} />
        <input type="hidden" name="version" value={version} />
        <input type="hidden" name="visibility" value={active} />
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        <input
          type="hidden"
          name="body"
          value={expired ? state.values.body : drafts[active]}
        />
        {active === "public"
          ? publicUploads.hiddenIds.map((id) => (
              <input key={id} type="hidden" name="attachmentIds" value={id} />
            ))
          : internalUploads.hiddenIds.map((id) => (
              <input key={id} type="hidden" name="attachmentIds" value={id} />
            ))}
        {expired ? (
          <ReplyComposerExpired
            draft={state.values.body}
            signInHref={signInHrefForCurrentUrl()}
            destinationHref={`/o/${orgSlug}/tickets`}
            destinationLabel="Go to the queue"
          />
        ) : (
          <ReplyComposer
            active={active}
            drafts={drafts}
            pending={pending}
            held={held}
            heldByUploads={activePanelUploading}
            cancelDisabled={conflict || cancelling}
            bodyError={
              state.status === "error" ? state.fieldErrors.body : undefined
            }
            attachmentFiles={{
              public: publicUploads.files,
              internal: internalUploads.files,
            }}
            attachmentsDisabled={pending || cancelling}
            onAddFiles={(visibility, files) => {
              const uploads =
                visibility === "public" ? publicUploads : internalUploads;
              uploads.addFiles(files);
            }}
            onRemoveAttachment={(visibility, key) => {
              const uploads =
                visibility === "public" ? publicUploads : internalUploads;
              void uploads.remove(key);
            }}
            onRetryAttachment={(visibility, key) => {
              const uploads =
                visibility === "public" ? publicUploads : internalUploads;
              void uploads.retry(key);
            }}
            onActiveChange={handleActiveChange}
            onDraftChange={handleDraftChange}
            onCancel={handleCancel}
            onKeyDown={handleKeyDown}
            textareaRefs={refs}
            notice={sendNotice ?? sessionNotice}
          />
        )}
      </form>
    </div>
  );
}
