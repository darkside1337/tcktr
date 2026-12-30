"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import {
  demoUpdateTicketAction,
  updateTicketAction,
} from "@/features/tickets/actions";
import type {
  TicketMutationNotice,
  UpdateTicketActionState,
} from "@/features/tickets/schemas";
import { sessionExpiredLoginHref } from "@/lib/auth/session-expired-login";

const INITIAL_STATE: UpdateTicketActionState = { status: "idle" };

type UseTicketStatusActionOptions = {
  closed: boolean;
  targetStatus: "closed" | "open";
  successAnnouncement: string;
  focusTargetId: string;
  reviewHref: string;
  reviewSelector: string;
};

// Owns one status-transition action's lifecycle: the action result and its
// notice, the announcement and focus held until the server prop flips, and the
// held submit shared by the phone Close action and the footer Reopen action.
export function useTicketStatusAction({
  closed,
  targetStatus,
  successAnnouncement,
  focusTargetId,
  reviewHref,
  reviewSelector,
}: UseTicketStatusActionOptions) {
  const mode = useWorkspaceMode();
  const [state, formAction, pending] = useActionState(
    mode === "demo" ? demoUpdateTicketAction : updateTicketAction,
    INITIAL_STATE,
  );
  const [notice, setNotice] = useState<TicketMutationNotice | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const handledState = useRef<UpdateTicketActionState | null>(null);
  const pendingSuccess = useRef(false);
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
      state.ticketStatus === targetStatus &&
      state.changed
    ) {
      pendingSuccess.current = true;
    }
  }, [state, targetStatus]);

  useEffect(() => {
    const wasClosed = previousClosed.current;
    previousClosed.current = closed;
    const targetFlip =
      targetStatus === "closed" ? !wasClosed && closed : wasClosed && !closed;
    const oppositeFlip =
      targetStatus === "closed" ? wasClosed && !closed : !wasClosed && closed;
    if (targetFlip && pendingSuccess.current) {
      pendingSuccess.current = false;
      setAnnouncement(successAnnouncement);
      document.getElementById(focusTargetId)?.focus();
    } else if (oppositeFlip) {
      setAnnouncement("");
    }
  }, [closed, targetStatus, successAnnouncement, focusTargetId]);

  useEffect(() => {
    if (notice?.action !== "review-latest") {
      return;
    }
    rootRef.current?.querySelector<HTMLAnchorElement>(reviewSelector)?.focus();
  }, [notice, reviewSelector]);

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
  const signInHref = sessionExpiredLoginHref(reviewHref);

  return {
    rootRef,
    formRef,
    notice,
    pending,
    announcement,
    held,
    signInHref,
    handleSubmit,
  };
}
