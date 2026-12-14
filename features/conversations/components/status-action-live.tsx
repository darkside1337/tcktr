"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { InlineNotice } from "../../../components/shared/inline-notice";
import { updateTicketAction } from "../../tickets/actions";
import type {
  TicketMutationNotice,
  TicketStatus,
  UpdateTicketActionState,
} from "../../tickets/schemas";

const INITIAL_STATE: UpdateTicketActionState = { status: "idle" };

// The same treatment as components/shared/quiet-action.tsx, plus the phone
// block's 44px height on a real submit button.
const QUIET_ACTION =
  "inline-flex min-h-6 items-center rounded-md text-[13px] leading-5 font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:text-disabled [@media(pointer:coarse)]:min-h-11 h-11";

const NOTICE_LINK =
  "font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export type StatusActionLiveProps = {
  status: TicketStatus;
  orgSlug: string;
  ticketId: string;
  version: number;
  reviewHref: string;
};

// The phone Close ticket action. The wrapper stays mounted in a full-width
// container in every status; only a resolved ticket shows Close ticket, while
// the notice slot and polite region survive the status flip. On close the
// announcement and closed-notice focus wait for the server prop to flip.
export function StatusActionLive({
  status,
  orgSlug,
  ticketId,
  version,
  reviewHref,
}: StatusActionLiveProps) {
  const [state, formAction, pending] = useActionState(
    updateTicketAction,
    INITIAL_STATE,
  );
  const [notice, setNotice] = useState<TicketMutationNotice | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const handledState = useRef<UpdateTicketActionState | null>(null);
  const pendingSuccess = useRef<"close" | null>(null);
  const previousStatus = useRef(status);

  useEffect(() => {
    if (state.status === "idle" || handledState.current === state) {
      return;
    }
    handledState.current = state;
    setNotice(state.status === "error" ? state.notice : null);
    if (
      state.status === "updated" &&
      state.field === "status" &&
      state.ticketStatus === "closed" &&
      state.changed
    ) {
      pendingSuccess.current = "close";
    }
  }, [state]);

  useEffect(() => {
    const wasClosed = previousStatus.current === "closed";
    previousStatus.current = status;
    if (
      !wasClosed &&
      status === "closed" &&
      pendingSuccess.current === "close"
    ) {
      pendingSuccess.current = null;
      setAnnouncement("Status changed to Closed");
      document.getElementById("staff-closed-title")?.focus();
    } else if (wasClosed && status !== "closed") {
      setAnnouncement("");
    }
  }, [status]);

  useEffect(() => {
    if (notice?.action !== "review-latest") {
      return;
    }
    rootRef.current
      ?.querySelector<HTMLAnchorElement>("[data-status-action-review]")
      ?.focus();
  }, [notice]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || notice?.action === "review-latest") {
      return;
    }
    const form = formRef.current;
    if (!form) {
      return;
    }
    const data = new FormData(form);
    startTransition(() => formAction(data));
  }

  const held = notice?.action === "review-latest";
  const signInHref = `/login?reason=session-expired&next=${encodeURIComponent(
    reviewHref,
  )}`;

  return (
    <div
      data-status-action-live
      ref={rootRef}
      className="flex w-full flex-col items-end px-4 md:hidden"
    >
      {status === "resolved" ? (
        <form ref={formRef} onSubmit={handleSubmit}>
          <input type="hidden" name="orgSlug" value={orgSlug} />
          <input type="hidden" name="ticketId" value={ticketId} />
          <input type="hidden" name="field" value="status" />
          <input type="hidden" name="version" value={version} />
          <input type="hidden" name="status" value="closed" />
          <button
            type="submit"
            disabled={held || undefined}
            aria-busy={pending || undefined}
            className={QUIET_ACTION}
          >
            Close ticket
          </button>
        </form>
      ) : null}

      <div className={notice ? "mt-2 w-full" : "w-full"}>
        {notice ? (
          <InlineNotice title={notice.title}>
            {notice.body ? `${notice.body} ` : null}
            {notice.action === "review-latest" ? (
              <a
                data-status-action-review
                href={reviewHref}
                className={NOTICE_LINK}
              >
                Review the latest
              </a>
            ) : null}
            {notice.action === "sign-in" ? (
              <a href={signInHref} className={NOTICE_LINK}>
                Sign in
              </a>
            ) : null}
          </InlineNotice>
        ) : null}
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
