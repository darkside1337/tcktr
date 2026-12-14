"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { InlineNotice } from "../../../components/shared/inline-notice";
import { Button } from "../../../components/ui/button";
import { updateTicketAction } from "../../tickets/actions";
import type {
  TicketMutationNotice,
  UpdateTicketActionState,
} from "../../tickets/schemas";
import { StaffClosedNotice } from "./staff-closed-notice";

const INITIAL_STATE: UpdateTicketActionState = { status: "idle" };

const NOTICE_LINK =
  "font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export type StaffClosedNoticeLiveProps = {
  closed: boolean;
  orgSlug: string;
  ticketId: string;
  version: number;
  reviewHref: string;
  children: ReactNode;
};

// The staff conversation footer. It stays mounted in the same slot whether the
// ticket is open or closed, so the closed notice, its Reopen action, the
// notice slot and the polite region survive the status flip. On reopen the
// announcement and composer focus wait for the server prop to flip.
export function StaffClosedNoticeLive({
  closed,
  orgSlug,
  ticketId,
  version,
  reviewHref,
  children,
}: StaffClosedNoticeLiveProps) {
  const [state, formAction, pending] = useActionState(
    updateTicketAction,
    INITIAL_STATE,
  );
  const [notice, setNotice] = useState<TicketMutationNotice | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const handledState = useRef<UpdateTicketActionState | null>(null);
  const pendingSuccess = useRef<"reopen" | null>(null);
  const previousClosed = useRef(closed);

  useEffect(() => {
    if (state.status === "idle" || handledState.current === state) {
      return;
    }
    handledState.current = state;
    setNotice(state.status === "error" ? state.notice : null);
    if (
      state.status === "updated" &&
      state.field === "status" &&
      state.ticketStatus === "open" &&
      state.changed
    ) {
      pendingSuccess.current = "reopen";
    }
  }, [state]);

  useEffect(() => {
    const wasClosed = previousClosed.current;
    previousClosed.current = closed;
    if (wasClosed && !closed && pendingSuccess.current === "reopen") {
      pendingSuccess.current = null;
      setAnnouncement("Status changed to Open");
      document.getElementById("reply-body-public")?.focus();
    } else if (!wasClosed && closed) {
      setAnnouncement("");
    }
  }, [closed]);

  useEffect(() => {
    if (notice?.action !== "review-latest") {
      return;
    }
    rootRef.current
      ?.querySelector<HTMLAnchorElement>("[data-staff-closed-notice-review]")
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
      data-staff-closed-notice-live
      ref={rootRef}
      className="shrink-0 bg-card"
    >
      {closed ? (
        <StaffClosedNotice>
          <form ref={formRef} onSubmit={handleSubmit}>
            <input type="hidden" name="orgSlug" value={orgSlug} />
            <input type="hidden" name="ticketId" value={ticketId} />
            <input type="hidden" name="field" value="status" />
            <input type="hidden" name="version" value={version} />
            <input type="hidden" name="status" value="open" />
            <Button
              type="submit"
              disabled={held || undefined}
              aria-busy={pending || undefined}
              className="[@media(pointer:coarse)]:h-11"
            >
              Reopen ticket
            </Button>
          </form>
        </StaffClosedNotice>
      ) : (
        children
      )}

      <div
        data-staff-closed-notice-notice
        className={closed && notice ? "bg-card px-4 pb-4 md:px-6" : undefined}
      >
        {notice ? (
          <InlineNotice title={notice.title}>
            {notice.body ? `${notice.body} ` : null}
            {notice.action === "review-latest" ? (
              <a
                data-staff-closed-notice-review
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
