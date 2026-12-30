"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { InlineNotice } from "@/components/shared/inline-notice";
import { buttonVariants } from "@/components/ui/button";
import { useTranslations } from "next-intl";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import { workspacePath } from "@/lib/routing/workspace-mode";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import {
  clearDraft,
  clearPendingSend,
  hashBody,
  readDraft,
  readPendingSend,
  writeDraft,
  writePendingSend,
} from "@/lib/drafts/session-drafts";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { currentSessionExpiredLoginHref } from "@/lib/auth/session-expired-login-browser";
import { AttachmentHiddenInputs } from "@/features/attachments/components/attachment-hidden-inputs";
import { AttachmentSessionNotice } from "@/features/attachments/components/attachment-session-notice";
import { useAttachmentUploads } from "@/features/attachments/components/use-attachment-uploads";
import {
  demoReplyAction,
  replyAction,
  type ReplyActionState,
} from "@/features/conversations/actions";
import { submitsOnEnter } from "@/features/conversations/components/enter-to-send";
import { ReplyComposerExpired } from "@/features/conversations/components/reply-composer-saved";
import { REPLY_BODY_MAX } from "@/features/conversations/schemas";
import { RequestComposer } from "./request-composer";

const INITIAL_STATE: ReplyActionState = { status: "idle" };

type RequestComposerLiveProps = {
  orgSlug: string;
  ticketId: string;
  viewerId: string;
  version: number;
  reviewHref: string;
  initialIdempotencyKey: string;
  attachmentsOff?: boolean;
  attachmentsOffLabel?: string;
  sendVariant?: "default" | "secondary";
};

function sendAnnouncementFor(
  state: ReplyActionState,
  t: MessageTranslator,
): string {
  if (state.status !== "sent") {
    return "";
  }
  return state.reopened
    ? t("Tickets.composer.sentReopened")
    : t("Tickets.composer.sent");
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

export function showRequestAttachmentSessionNotice(
  state: ReplyActionState,
  sessionExpired: boolean,
  sentHandled: boolean,
): boolean {
  return sessionExpired && (state.status !== "sent" || sentHandled);
}

type RequestNoticesProps = {
  state: ReplyActionState;
  reviewHref: string;
  sessionExpired: boolean;
  sentHandled: boolean;
  t: MessageTranslator;
};

// Conflict is a warning panel above the composer whose solid primary is
// the screen's only primary while Send reply is held. Other send errors
// keep the plain notice in the same slot.
function requestNotices({
  state,
  reviewHref,
  sessionExpired,
  sentHandled,
  t,
}: RequestNoticesProps) {
  const sessionNotice = showRequestAttachmentSessionNotice(
    state,
    sessionExpired,
    sentHandled,
  ) ? (
    <AttachmentSessionNotice signInHref={currentSessionExpiredLoginHref()} />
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
              {t("Tickets.composer.reviewLatest")}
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
  viewerId,
  version,
  reviewHref,
  initialIdempotencyKey,
  attachmentsOff = false,
  attachmentsOffLabel,
  sendVariant = "default",
}: RequestComposerLiveProps) {
  const mode = useWorkspaceMode();
  const [state, formAction, pending] = useActionState(
    mode === "demo" ? demoReplyAction : replyAction,
    INITIAL_STATE,
  );
  const t = useTranslations();
  const [draft, setDraft] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(initialIdempotencyKey);
  const [attachmentAnnouncement, setAttachmentAnnouncement] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [expiredSeen, setExpiredSeen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const handledState = useRef<ReplyActionState | null>(null);
  const [handledSentState, setHandledSentState] =
    useState<ReplyActionState | null>(null);
  const expiredSaved = useRef(false);
  const draftRef = useRef(draft);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const uploads = useAttachmentUploads({
    orgSlug,
    onAnnounce: setAttachmentAnnouncement,
  });

  // Restore a draft saved before the sign-in round trip after mount, so the
  // server render never touches storage and typed state wins over an old copy.
  // A pending send keeps its key only while the restored body still hashes to
  // what was sent; a changed body gets a fresh key.
  useEffect(() => {
    const scope = {
      viewerId,
      orgSlug,
      ticketId,
      visibility: "public" as const,
    };
    const saved = readDraft(scope);
    const restored = draftRef.current || saved?.body || "";
    let keyOverride: string | undefined;
    const pending = readPendingSend(scope);
    if (pending) {
      if (pending.bodyHash === hashBody(restored)) {
        keyOverride = pending.key;
      } else {
        clearPendingSend(scope);
        keyOverride = createIdempotencyKey();
      }
    }
    setDraft(restored);
    if (keyOverride) {
      setIdempotencyKey(keyOverride);
    }
  }, [viewerId, orgSlug, ticketId]);

  const conflict = isConflictState(state);
  const uploading = !attachmentsOff && uploads.uploading;
  const held = conflict || uploading;

  // The status renders straight from the action state, so it is announced as
  // soon as the action resolves.
  const announcement = sendAnnouncementFor(state, t) || attachmentAnnouncement;

  useEffect(() => {
    if (state.status !== "sent" || handledState.current === state) {
      return;
    }
    handledState.current = state;
    setHandledSentState(state);
    uploads.clearLocal();
    setAttachmentAnnouncement("");
    setDraft("");
    clearDraft({
      viewerId,
      orgSlug,
      ticketId,
      visibility: "public",
    });
    clearPendingSend({
      viewerId,
      orgSlug,
      ticketId,
      visibility: "public",
    });
    setIdempotencyKey(createIdempotencyKey());
    const entries = document.querySelectorAll<HTMLElement>(
      "[data-message-entry]",
    );
    entries[entries.length - 1]?.focus();
  }, [state, uploads, viewerId, orgSlug, ticketId]);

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

  function handleDraftChange(value: string) {
    setDraft(value);
    const scope = {
      viewerId,
      orgSlug,
      ticketId,
      visibility: "public" as const,
    };
    writeDraft(scope, value);
    const pending = readPendingSend(scope);
    if (pending && pending.bodyHash !== hashBody(value)) {
      clearPendingSend(scope);
      setIdempotencyKey(createIdempotencyKey());
    }
  }

  // Record what is about to be sent before the response can be lost. No
  // preventDefault: React's form action still runs. An empty or over-long body
  // fails validation on the server, so it creates no pending record.
  function handleSubmit() {
    const trimmed = draft.trim();
    if (trimmed.length === 0 || trimmed.length > REPLY_BODY_MAX) {
      return;
    }
    writePendingSend(
      { viewerId, orgSlug, ticketId, visibility: "public" },
      { key: idempotencyKey, bodyHash: hashBody(draft) },
    );
  }

  const expired = isExpiredState(state);

  // Capture the save time at the unauthenticated transition (adjusted
  // during render, per React's guidance) so the saved reply card shows
  // when the draft was kept; cleared once no longer expired.
  if (expired !== expiredSeen) {
    setExpiredSeen(expired);
    setSavedAt(expired ? new Date().toISOString() : null);
  }

  // The saved-reply card shows the submitted values, not the draft state, so
  // persist exactly what it shows at the unauthenticated transition.
  useEffect(() => {
    if (!isExpiredState(state) || expiredSaved.current) {
      return;
    }
    expiredSaved.current = true;
    writeDraft(
      { viewerId, orgSlug, ticketId, visibility: "public" },
      state.values.body,
      savedAt ?? undefined,
    );
  }, [state, savedAt, viewerId, orgSlug, ticketId]);

  return (
    <div data-request-composer-live>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <form action={formAction} ref={formRef} onSubmit={handleSubmit}>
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
            surface="request"
            draft={state.values.body}
            savedAt={savedAt ?? undefined}
            signInHref={currentSessionExpiredLoginHref()}
            destinationHref={workspacePath(mode, orgSlug, "/tickets")}
            destinationLabel={t("Tickets.composer.goToRequests")}
          />
        ) : (
          <RequestComposer
            draft={draft}
            pending={pending}
            held={held}
            sendVariant={sendVariant}
            heldByUploads={uploading}
            bodyError={bodyErrorFor(state)}
            attachmentsOff={attachmentsOff}
            attachmentsOffLabel={attachmentsOffLabel}
            attachmentFiles={uploads.files}
            attachmentNotice={uploads.draftNotice}
            attachmentsDisabled={pending || conflict}
            onAddFiles={uploads.addFiles}
            onRemoveAttachment={(key) => uploads.remove(key)}
            onRetryAttachment={(key) => {
              void uploads.retry(key);
            }}
            onDraftChange={handleDraftChange}
            onKeyDown={handleKeyDown}
            textareaRef={textareaRef}
            notice={requestNotices({
              state,
              reviewHref,
              sessionExpired: !attachmentsOff && uploads.sessionExpired,
              sentHandled: handledSentState === state,
              t,
            })}
          />
        )}
      </form>
    </div>
  );
}
