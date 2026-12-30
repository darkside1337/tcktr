"use client";

import {
  useActionState,
  useEffect,
  useMemo,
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
import {
  useAttachmentUploads,
  type AttachmentUploads,
} from "@/features/attachments/components/use-attachment-uploads";
import {
  demoReplyAction,
  replyAction,
  type ReplyActionState,
} from "@/features/conversations/actions";
import {
  REPLY_BODY_MAX,
  type ReplyVisibility,
} from "@/features/conversations/schemas";
import { submitsOnEnter } from "./enter-to-send";
import { ReplyComposer } from "./reply-composer";
import { ReplyComposerExpired } from "./reply-composer-saved";

const INITIAL_STATE: ReplyActionState = { status: "idle" };

type ReplyComposerLiveProps = {
  orgSlug: string;
  ticketId: string;
  viewerId: string;
  version: number;
  reviewHref: string;
  initialIdempotencyKeys: Record<ReplyVisibility, string>;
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
  return state.visibility === "internal"
    ? t("Conversations.composer.internalAdded")
    : t("Conversations.composer.sent");
}

function bodyErrorFor(state: ReplyActionState): string | undefined {
  return state.status === "error" ? state.fieldErrors.body : undefined;
}

export function replyBodyErrorVisibility(
  state: ReplyActionState,
): ReplyVisibility | undefined {
  return state.status === "error" ? state.values.visibility : undefined;
}

function isConflictState(state: ReplyActionState): boolean {
  return state.status === "error" && state.code === "conflict";
}

function isExpiredState(
  state: ReplyActionState,
): state is Extract<ReplyActionState, { status: "error" }> {
  return state.status === "error" && state.code === "unauthenticated";
}

export function showReplyAttachmentSessionNotice(
  state: ReplyActionState,
  sessionExpired: boolean,
  sentHandled: boolean,
): boolean {
  return sessionExpired && (state.status !== "sent" || sentHandled);
}

type ReplyNoticesProps = {
  state: ReplyActionState;
  reviewHref: string;
  sessionExpired: boolean;
  sentHandled: boolean;
  t: MessageTranslator;
};

export function hasAnyPanelUploading(uploads: {
  public: boolean;
  internal: boolean;
}): boolean {
  return uploads.public || uploads.internal;
}

export function shouldHoldReplySend(input: {
  conflict: boolean;
  publicUploading: boolean;
  internalUploading: boolean;
}): boolean {
  return (
    input.conflict ||
    hasAnyPanelUploading({
      public: input.publicUploading,
      internal: input.internalUploading,
    })
  );
}

// Conflict is a warning panel above the composer whose solid primary is
// the screen's only primary while Send reply is held. Other send errors
// keep the plain notice in the same slot. Status/priority conflict
// notices stay in their controls, not here.
function replyNotices({
  state,
  reviewHref,
  sessionExpired,
  sentHandled,
  t,
}: ReplyNoticesProps) {
  const sessionNotice = showReplyAttachmentSessionNotice(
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
            <a data-reply-review href={reviewHref} className={buttonVariants()}>
              {t("Conversations.composer.reviewLatest")}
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

// The P-10 client wrapper. Each panel keeps its own draft, attachments and
// idempotency key, a key survives a failed send, and a success rotates only
// that panel's key and moves focus to the new entry. A stale conflict holds the
// action, keeps the draft and offers a full reload.
export function ReplyComposerLive({
  orgSlug,
  ticketId,
  viewerId,
  version,
  reviewHref,
  initialIdempotencyKeys,
  attachmentsOff = false,
  attachmentsOffLabel,
  sendVariant = "default",
}: ReplyComposerLiveProps) {
  const mode = useWorkspaceMode();
  const [state, formAction, pending] = useActionState(
    mode === "demo" ? demoReplyAction : replyAction,
    INITIAL_STATE,
  );
  const t = useTranslations();
  const [active, setActive] = useState<ReplyVisibility>("public");
  const [drafts, setDrafts] = useState<Record<ReplyVisibility, string>>({
    public: "",
    internal: "",
  });
  const [idempotencyKeys, setIdempotencyKeys] = useState(
    initialIdempotencyKeys,
  );
  const [attachmentAnnouncement, setAttachmentAnnouncement] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [expiredSeen, setExpiredSeen] = useState(false);
  const publicRef = useRef<HTMLTextAreaElement>(null);
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const handledState = useRef<ReplyActionState | null>(null);
  const [handledSentState, setHandledSentState] =
    useState<ReplyActionState | null>(null);
  const expiredSaved = useRef(false);
  const draftsRef = useRef(drafts);

  useEffect(() => {
    draftsRef.current = drafts;
  }, [drafts]);

  const publicUploads = useAttachmentUploads({
    orgSlug,
    onAnnounce: setAttachmentAnnouncement,
  });
  const internalUploads = useAttachmentUploads({
    orgSlug,
    onAnnounce: setAttachmentAnnouncement,
  });
  const uploadsByVisibility = useMemo<
    Record<ReplyVisibility, AttachmentUploads>
  >(
    () => ({ public: publicUploads, internal: internalUploads }),
    [publicUploads, internalUploads],
  );
  const activeUploads = uploadsByVisibility[active];
  const anyPanelUploading = hasAnyPanelUploading({
    public: publicUploads.uploading,
    internal: internalUploads.uploading,
  });
  const attachmentSessionExpired =
    !attachmentsOff &&
    (publicUploads.sessionExpired || internalUploads.sessionExpired);

  // Restore drafts saved before the sign-in round trip. This runs after mount,
  // so the server render and first paint never touch storage, and the existing
  // panel state wins over an older saved copy. A pending send keeps its key
  // only while the restored body still hashes to what was sent: the server
  // replays any body on the same key, so a changed body needs a fresh one.
  useEffect(() => {
    const scopeFor = (visibility: ReplyVisibility) => ({
      viewerId,
      orgSlug,
      ticketId,
      visibility,
    });
    const saved = {
      public: readDraft(scopeFor("public")),
      internal: readDraft(scopeFor("internal")),
    };
    const current = draftsRef.current;
    const restored: Record<ReplyVisibility, string> = {
      public: current.public || saved.public?.body || "",
      internal: current.internal || saved.internal?.body || "",
    };
    const keyOverrides: Partial<Record<ReplyVisibility, string>> = {};
    for (const visibility of ["public", "internal"] as const) {
      const scope = scopeFor(visibility);
      const pending = readPendingSend(scope);
      if (!pending) {
        continue;
      }
      if (pending.bodyHash === hashBody(restored[visibility])) {
        keyOverrides[visibility] = pending.key;
      } else {
        clearPendingSend(scope);
        keyOverrides[visibility] = createIdempotencyKey();
      }
    }
    setDrafts(restored);
    setIdempotencyKeys((keys) => ({ ...keys, ...keyOverrides }));
  }, [viewerId, orgSlug, ticketId]);

  const conflict = isConflictState(state);
  const held = shouldHoldReplySend({
    conflict,
    publicUploading: !attachmentsOff && publicUploads.uploading,
    internalUploading: !attachmentsOff && internalUploads.uploading,
  });

  // The status renders straight from the action state, so it is announced as
  // soon as the action resolves.
  const announcement = sendAnnouncementFor(state, t) || attachmentAnnouncement;

  useEffect(() => {
    if (state.status !== "sent" || handledState.current === state) {
      return;
    }
    handledState.current = state;
    setHandledSentState(state);
    const sentUploads = uploadsByVisibility[state.visibility];
    sentUploads.clearLocal();
    setAttachmentAnnouncement("");
    setDrafts((current) => ({ ...current, [state.visibility]: "" }));
    clearDraft({
      viewerId,
      orgSlug,
      ticketId,
      visibility: state.visibility,
    });
    clearPendingSend({
      viewerId,
      orgSlug,
      ticketId,
      visibility: state.visibility,
    });
    setIdempotencyKeys((current) => ({
      ...current,
      [state.visibility]: createIdempotencyKey(),
    }));
    const entries = document.querySelectorAll<HTMLElement>(
      "[data-message-entry]",
    );
    entries[entries.length - 1]?.focus();
  }, [state, uploadsByVisibility, viewerId, orgSlug, ticketId]);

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
    // Tab switching is never blocked by upload rows. Per-panel drafts and
    // attachment rows stay mounted in component state; a panel's files are
    // only submitted/cleared when that panel sends.
    setActive(visibility);
  }

  function handleDraftChange(visibility: ReplyVisibility, value: string) {
    setDrafts((current) => ({ ...current, [visibility]: value }));
    const scope = { viewerId, orgSlug, ticketId, visibility };
    writeDraft(scope, value);
    const pending = readPendingSend(scope);
    if (pending && pending.bodyHash !== hashBody(value)) {
      clearPendingSend(scope);
      setIdempotencyKeys((current) => ({
        ...current,
        [visibility]: createIdempotencyKey(),
      }));
    }
  }

  // Record what is about to be sent before the response can be lost. No
  // preventDefault: React's form action still runs. An empty or over-long body
  // fails validation on the server, so it creates no pending record.
  function handleSubmit() {
    const body = drafts[active];
    const trimmed = body.trim();
    if (trimmed.length === 0 || trimmed.length > REPLY_BODY_MAX) {
      return;
    }
    writePendingSend(
      { viewerId, orgSlug, ticketId, visibility: active },
      { key: idempotencyKeys[active], bodyHash: hashBody(body) },
    );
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

  const expired = isExpiredState(state);

  // Capture the save time at the unauthenticated transition (adjusted
  // during render, per React's guidance) so the saved reply card shows
  // when the draft was kept; cleared once no longer expired.
  if (expired !== expiredSeen) {
    setExpiredSeen(expired);
    setSavedAt(expired ? new Date().toISOString() : null);
  }

  // The saved-reply card shows the submitted values, not the panel state, so
  // persist exactly what it shows at the unauthenticated transition.
  useEffect(() => {
    if (!isExpiredState(state) || expiredSaved.current) {
      return;
    }
    expiredSaved.current = true;
    writeDraft(
      {
        viewerId,
        orgSlug,
        ticketId,
        visibility: state.values.visibility,
      },
      state.values.body,
      savedAt ?? undefined,
    );
  }, [state, savedAt, viewerId, orgSlug, ticketId]);

  return (
    <div data-reply-composer-live>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <form action={formAction} ref={formRef} onSubmit={handleSubmit}>
        <input type="hidden" name="orgSlug" value={orgSlug} />
        <input type="hidden" name="ticketId" value={ticketId} />
        <input type="hidden" name="version" value={version} />
        <input type="hidden" name="visibility" value={active} />
        <input
          type="hidden"
          name="idempotencyKey"
          value={idempotencyKeys[active]}
        />
        <input
          type="hidden"
          name="body"
          value={expired ? state.values.body : drafts[active]}
        />
        <AttachmentHiddenInputs ids={activeUploads.hiddenIds} />
        {expired ? (
          <ReplyComposerExpired
            draft={state.values.body}
            savedAt={savedAt ?? undefined}
            signInHref={currentSessionExpiredLoginHref()}
            destinationHref={workspacePath(mode, orgSlug, "/tickets")}
            destinationLabel={t("Conversations.saved.goToQueue")}
          />
        ) : (
          <ReplyComposer
            active={active}
            drafts={drafts}
            pending={pending}
            held={held}
            sendVariant={sendVariant}
            heldByUploads={!attachmentsOff && anyPanelUploading}
            bodyError={bodyErrorFor(state)}
            bodyErrorVisibility={replyBodyErrorVisibility(state)}
            attachmentsOff={attachmentsOff}
            attachmentsOffLabel={attachmentsOffLabel}
            attachmentFiles={{
              public: publicUploads.files,
              internal: internalUploads.files,
            }}
            attachmentNotices={{
              public: publicUploads.draftNotice,
              internal: internalUploads.draftNotice,
            }}
            attachmentsDisabled={pending || conflict}
            onAddFiles={(visibility, files) => {
              uploadsByVisibility[visibility].addFiles(files);
            }}
            onRemoveAttachment={(visibility, key) =>
              uploadsByVisibility[visibility].remove(key)
            }
            onRetryAttachment={(visibility, key) => {
              void uploadsByVisibility[visibility].retry(key);
            }}
            onActiveChange={handleActiveChange}
            onDraftChange={handleDraftChange}
            onKeyDown={handleKeyDown}
            textareaRefs={refs}
            notice={replyNotices({
              state,
              reviewHref,
              sessionExpired: attachmentSessionExpired,
              sentHandled: handledSentState === state,
              t,
            })}
          />
        )}
      </form>
    </div>
  );
}
