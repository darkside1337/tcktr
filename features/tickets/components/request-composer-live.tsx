"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { InlineNotice } from "../../../components/shared/inline-notice";
import {
  replyAction,
  type ReplyActionState,
} from "../../conversations/actions";
import { submitsOnEnter } from "../../conversations/components/enter-to-send";
import { RequestComposer } from "./request-composer";

const INITIAL_STATE: ReplyActionState = { status: "idle" };

type RequestComposerLiveProps = {
  orgSlug: string;
  ticketId: string;
  initialIdempotencyKey: string;
};

// The P-11 client wrapper: it owns the draft and the idempotency key so a
// failed send keeps both, and it rotates the key only after the server accepts
// a reply. The pure view stays action-free.
export function RequestComposerLive({
  orgSlug,
  ticketId,
  initialIdempotencyKey,
}: RequestComposerLiveProps) {
  const [state, formAction, pending] = useActionState(
    replyAction,
    INITIAL_STATE,
  );
  const [draft, setDraft] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const keyInputRef = useRef<HTMLInputElement>(null);
  const handledState = useRef<ReplyActionState | null>(null);

  // The status renders straight from the action state, so it is announced as
  // soon as the action resolves.
  const announcement =
    state.status === "sent"
      ? state.reopened
        ? "Reply sent. Your request is open again."
        : "Reply sent"
      : "";

  useEffect(() => {
    if (state.status !== "sent" || handledState.current === state) {
      return;
    }
    handledState.current = state;
    setDraft("");
    if (keyInputRef.current) {
      keyInputRef.current.value = crypto.randomUUID();
    }
    const entries = document.querySelectorAll<HTMLElement>(
      "[data-message-entry]",
    );
    entries[entries.length - 1]?.focus();
  }, [state]);

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (pending || !submitsOnEnter(event)) {
      return;
    }
    event.preventDefault();
    formRef.current?.requestSubmit();
  }

  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <form action={formAction} ref={formRef}>
        <input type="hidden" name="orgSlug" value={orgSlug} />
        <input type="hidden" name="ticketId" value={ticketId} />
        <input type="hidden" name="visibility" value="public" />
        <input
          ref={keyInputRef}
          type="hidden"
          name="idempotencyKey"
          defaultValue={initialIdempotencyKey}
        />
        <input type="hidden" name="body" value={draft} />
        <RequestComposer
          draft={draft}
          pending={pending}
          bodyError={
            state.status === "error" ? state.fieldErrors.body : undefined
          }
          onDraftChange={setDraft}
          onKeyDown={handleKeyDown}
          textareaRef={textareaRef}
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
