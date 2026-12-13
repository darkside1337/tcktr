"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { InlineNotice } from "../../../components/shared/inline-notice";
import { replyAction, type ReplyActionState } from "../actions";
import type { ReplyVisibility } from "../schemas";
import { ReplyComposer } from "./reply-composer";

const INITIAL_STATE: ReplyActionState = { status: "idle" };

type ReplyComposerLiveProps = {
  orgSlug: string;
  ticketId: string;
  initialIdempotencyKey: string;
};

// The P-10 client wrapper. Each panel keeps its own draft, the key survives a
// failed send, and a success rotates it and moves focus to the new entry.
export function ReplyComposerLive({
  orgSlug,
  ticketId,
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
  const publicRef = useRef<HTMLTextAreaElement>(null);
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const keyInputRef = useRef<HTMLInputElement>(null);
  const handledState = useRef<ReplyActionState | null>(null);

  // The status renders straight from the action state, so it is announced as
  // soon as the action resolves and survives a progressive-enhancement submit.
  const announcement =
    state.status === "sent"
      ? state.visibility === "internal"
        ? "Internal note added"
        : "Reply sent"
      : "";

  useEffect(() => {
    if (state.status !== "sent" || handledState.current === state) {
      return;
    }
    handledState.current = state;
    setDrafts((current) => ({ ...current, [state.visibility]: "" }));
    if (keyInputRef.current) {
      keyInputRef.current.value = crypto.randomUUID();
    }
    const entries = document.querySelectorAll<HTMLElement>(
      "[data-message-entry]",
    );
    entries[entries.length - 1]?.focus();
  }, [state]);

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

  function handleCancel() {
    setDrafts((current) => ({ ...current, [active]: "" }));
    refs[active].current?.focus();
  }

  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <form action={formAction}>
        <input type="hidden" name="orgSlug" value={orgSlug} />
        <input type="hidden" name="ticketId" value={ticketId} />
        <input type="hidden" name="visibility" value={active} />
        <input
          ref={keyInputRef}
          type="hidden"
          name="idempotencyKey"
          defaultValue={initialIdempotencyKey}
        />
        <input type="hidden" name="body" value={drafts[active]} />
        <ReplyComposer
          active={active}
          drafts={drafts}
          pending={pending}
          bodyError={
            state.status === "error" ? state.fieldErrors.body : undefined
          }
          onActiveChange={handleActiveChange}
          onDraftChange={handleDraftChange}
          onCancel={handleCancel}
          textareaRefs={refs}
          notice={
            state.status === "error" ? (
              <InlineNotice
                tone={state.code === "closed" ? "warning" : "error"}
                title={state.notice}
              />
            ) : null
          }
        />
      </form>
    </>
  );
}
