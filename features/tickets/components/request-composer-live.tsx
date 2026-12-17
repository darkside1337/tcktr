"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { InlineNotice } from "../../../components/shared/inline-notice";
import { buttonVariants } from "../../../components/ui/button";
import { AttachmentHiddenInputs } from "../../attachments/components/attachment-hidden-inputs";
import { AttachmentSessionNotice } from "../../attachments/components/attachment-session-notice";
import { useAttachmentUploads } from "../../attachments/components/use-attachment-uploads";
import {
  replyAction,
  type ReplyActionState,
} from "../../conversations/actions";
import { submitsOnEnter } from "../../conversations/components/enter-to-send";
import { ReplyComposerExpired } from "../../conversations/components/reply-composer-saved";
import { RequestComposer } from "./request-composer";

const INITIAL_STATE: ReplyActionState = { status: "idle" };

function signInHrefForCurrentUrl(): string {
  const next = `${window.location.pathname}${window.location.search}`;
  return `/login?${new URLSearchParams({
    reason: "session-expired",
    next,
  }).toString()}`;
}

type RequestComposerLiveProps = {
  orgSlug: string;
  ticketId: string;
  version: number;
  reviewHref: string;
  initialIdempotencyKey: string;
};

function sendAnnouncementFor(state: ReplyActionState): string {
  if (state.status !== "sent") {
    return "";
  }
  return state.reopened
    ? "Reply sent. Your request is open again."
    : "Reply sent";
}

function bodyErrorFor(state: ReplyActionState): string | undefined {
  return state.status === "error" ? state.fieldErrors.body : undefined;
}

function isConflictState(state: ReplyActionState): boolean {
  return state.status === "error" && state.code === "conflict";
}

function isExpiredState(
  state: ReplyActionState,
): state is Extract<ReplyActionState, { status: "error" }> {
  return state.status === "error" && state.code === "unauthenticated";
}

type RequestNoticesProps = {
  state: ReplyActionState;
  reviewHref: string;
  sessionExpired: boolean;
};

// Conflict is a warning panel above the composer whose solid primary is
// the screen's only primary while Send reply is held. Other send errors
// keep the plain notice in the same slot.
function requestNotices({
  state,
  reviewHref,
  sessionExpired,
}: RequestNoticesProps) {
  const sessionNotice = sessionExpired ? (
    <AttachmentSessionNotice signInHref={signInHrefForCurrentUrl()} />
  ) : null;
  if (state.status === "error") {
    if (state.code === "conflict") {
      return (
        <InlineNotice
          tone="error"
          panel
          title={state.notice}
          action={
            <a
              data-request-review
              href={reviewHref}
              className={buttonVariants()}
            >
              Review the latest
            </a>
          }
        >
          {state.body}
        </InlineNotice>
      );
    }
    return (
      <InlineNotice
        tone={state.code === "closed" ? "warning" : "error"}
        title={state.notice}
      />
    );
  }
  return sessionNotice;
}

// The P-11 client wrapper: it owns the draft, one attachment list and the
// idempotency key so a failed send keeps both, and it rotates the key only
// after the server accepts a reply. The pure view stays action-free. A stale
// conflict holds the action, keeps the draft and offers a full reload.
export function RequestComposerLive({
  orgSlug,
  ticketId,
  version,
  reviewHref,
  initialIdempotencyKey,
}: RequestComposerLiveProps) {
  const [state, formAction, pending] = useActionState(
    replyAction,
    INITIAL_STATE,
  );
  const [draft, setDraft] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(initialIdempotencyKey);
  const [attachmentAnnouncement, setAttachmentAnnouncement] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [expiredSeen, setExpiredSeen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const handledState = useRef<ReplyActionState | null>(null);

  const uploads = useAttachmentUploads({
    orgSlug,
    onAnnounce: setAttachmentAnnouncement,
  });

  const conflict = isConflictState(state);
  const held = conflict || uploads.uploading;

  // The status renders straight from the action state, so it is announced as
  // soon as the action resolves.
  const announcement = sendAnnouncementFor(state) || attachmentAnnouncement;

  useEffect(() => {
    if (state.status !== "sent" || handledState.current === state) {
      return;
    }
    handledState.current = state;
    uploads.clearLocal();
    setAttachmentAnnouncement("");
    setDraft("");
    setIdempotencyKey(crypto.randomUUID());
    const entries = document.querySelectorAll<HTMLElement>(
      "[data-message-entry]",
    );
    entries[entries.length - 1]?.focus();
  }, [state, uploads]);

  // The conflict's only exit is a full reload, so focus lands on that link.
  useEffect(() => {
    if (!conflict) {
      return;
    }
    formRef.current
      ?.querySelector<HTMLAnchorElement>("[data-request-review]")
      ?.focus();
  }, [conflict]);

  // Enter sends the active draft through the same form as the button;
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

  const expired = isExpiredState(state);

  // Capture the save time at the unauthenticated transition (adjusted
  // during render, per React's guidance) so the saved reply card shows
  // when the draft was kept; cleared once no longer expired.
  if (expired !== expiredSeen) {
    setExpiredSeen(expired);
    setSavedAt(expired ? new Date().toISOString() : null);
  }

  return (
    <div data-request-composer-live>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <form action={formAction} ref={formRef}>
        <input type="hidden" name="orgSlug" value={orgSlug} />
        <input type="hidden" name="ticketId" value={ticketId} />
        <input type="hidden" name="version" value={version} />
        <input type="hidden" name="visibility" value="public" />
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        <input
          type="hidden"
          name="body"
          value={expired ? state.values.body : draft}
        />
        <AttachmentHiddenInputs ids={uploads.hiddenIds} />
        {expired ? (
          <ReplyComposerExpired
            draft={state.values.body}
            savedAt={savedAt ?? undefined}
            signInHref={signInHrefForCurrentUrl()}
            destinationHref={`/o/${orgSlug}/tickets`}
            destinationLabel="Go to your requests"
          />
        ) : (
          <RequestComposer
            draft={draft}
            pending={pending}
            held={held}
            heldByUploads={uploads.uploading}
            bodyError={bodyErrorFor(state)}
            attachmentFiles={uploads.files}
            attachmentsDisabled={pending || conflict}
            onAddFiles={uploads.addFiles}
            onRemoveAttachment={(key) => uploads.remove(key)}
            onRetryAttachment={(key) => {
              void uploads.retry(key);
            }}
            onDraftChange={setDraft}
            onKeyDown={handleKeyDown}
            textareaRef={textareaRef}
            notice={requestNotices({
              state,
              reviewHref,
              sessionExpired: uploads.sessionExpired,
            })}
          />
        )}
      </form>
    </div>
  );
}
