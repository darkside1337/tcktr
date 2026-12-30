"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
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

type TicketSelectField = "status" | "priority";

export type UpdatedTicketState = Extract<
  UpdateTicketActionState,
  { status: "updated" }
>;

type UseTicketSelectLiveOptions<T extends string> = {
  field: TicketSelectField;
  accepted: T;
  version: number;
  // Priority also converges when the ticket's status changes (for example a
  // closed ticket disables the tiles), so it passes ticketStatus here.
  serverKey?: string;
  successValue: (state: UpdatedTicketState) => T;
  announcement: (value: T) => string;
  reviewSelector: string;
  reviewHref: string;
};

function successAnnouncement<T extends string>(
  state: UpdateTicketActionState,
  version: number,
  accepted: T,
  field: TicketSelectField,
  successValue: (state: UpdatedTicketState) => T,
  announcement: (value: T) => string,
): string {
  if (state.status !== "updated" || state.field !== field || !state.changed) {
    return "";
  }
  if (state.version < version) {
    return "";
  }
  const value = successValue(state);
  if (state.version === version && value !== accepted) {
    return "";
  }
  return announcement(value);
}

// The radiogroup live half shared by the status and priority tiles. Radio
// semantics replace the old native-select ones: a change event (pointer
// click, arrow-key or space selection, which all check the tile) commits
// immediately, and there is no unsubmitted navigated selection to commit on
// Enter or blur. Escape resets the checked tile to the last server-accepted
// value without submitting. Pending keeps `aria-busy` and ignores changes
// without disabling the tiles or losing focus; the CAS payload is built from
// the hidden fields plus the value we were given, never from DOM state, and
// a target equal to the last server-accepted value is never submitted.
export function useTicketSelectLive<T extends string>({
  field,
  accepted,
  version,
  serverKey,
  successValue,
  announcement: formatAnnouncement,
  reviewSelector,
  reviewHref,
}: UseTicketSelectLiveOptions<T>) {
  const mode = useWorkspaceMode();
  const [state, formAction, pending] = useActionState(
    mode === "demo" ? demoUpdateTicketAction : updateTicketAction,
    INITIAL_STATE,
  );
  const [value, setValue] = useState(accepted);
  const [notice, setNotice] = useState<TicketMutationNotice | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const handledState = useRef<UpdateTicketActionState | null>(null);
  const lastServer = useRef({ version, serverKey, accepted });

  // Newer server props are the truth: adopt the accepted value and drop a
  // stale failure notice. A conflict and an expired session stay until the
  // person reloads or signs in.
  useEffect(() => {
    if (
      lastServer.current.version === version &&
      lastServer.current.serverKey === serverKey &&
      lastServer.current.accepted === accepted
    ) {
      return;
    }
    lastServer.current = { version, serverKey, accepted };
    setValue(accepted);
    setNotice((current) => (current?.action ? current : null));
  }, [version, serverKey, accepted]);

  // One action result is handled once. A success adopts the server-accepted
  // value, so the tiles show it before the page's props catch up; any error
  // resets the checked tile to the last server-accepted value instead, so
  // the same choice can be retried (a conflict keeps the attempted tile
  // checked while the group is held for the reload link).
  useEffect(() => {
    if (state.status === "idle" || handledState.current === state) {
      return;
    }
    handledState.current = state;
    setValue((current) => {
      if (state.status === "updated") {
        return successValue(state);
      }
      if (state.status === "error" && state.code === "conflict") {
        return current;
      }
      return accepted;
    });
    setNotice(state.status === "error" ? state.notice : null);
  }, [state, accepted, successValue]);

  // React resets a form when its action is dispatched, and a native reset
  // puts the radios back on their mount-time checked defaults without any
  // value-prop change, so the checked tile would silently disagree with the
  // state above. Re-assert the controlled checked tile after every commit
  // that can follow a submit.
  useLayoutEffect(() => {
    const inputs = formRef.current?.querySelectorAll<HTMLInputElement>(
      `input[type="radio"][name="${field}"]`,
    );
    inputs?.forEach((input) => {
      input.checked = input.value === value;
    });
  }, [value, state, pending, field]);

  // The conflict's only exit is a full reload, so focus lands on that link.
  useEffect(() => {
    if (notice?.action !== "review-latest") {
      return;
    }
    formRef.current?.querySelector<HTMLAnchorElement>(reviewSelector)?.focus();
  }, [notice, reviewSelector]);

  const lastAccepted =
    state.status === "updated" &&
    state.field === field &&
    state.version > version
      ? successValue(state)
      : accepted;

  // Submitting builds the payload from the form's hidden fields and the
  // selected value we were given, never from the radios' DOM state. A target
  // equal to the last server-accepted value is never submitted, so a no-op
  // self-selection cannot leave the control.
  function submit(next: T) {
    if (pending || next === lastAccepted) {
      return;
    }
    const form = formRef.current;
    if (!form) {
      return;
    }
    const data = new FormData(form);
    data.set(field, next);
    startTransition(() => formAction(data));
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    if (pending) {
      return;
    }
    const selected = event.target.value as T;
    setValue(selected);
    submit(selected);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (pending) {
      return;
    }
    if (event.key === "Escape") {
      setValue(lastAccepted);
    }
  }

  const liveAnnouncement = notice
    ? ""
    : successAnnouncement(
        state,
        version,
        accepted,
        field,
        successValue,
        formatAnnouncement,
      );

  const signInHref = sessionExpiredLoginHref(reviewHref);

  return {
    formAction,
    formRef,
    pending,
    value,
    notice,
    announcement: liveAnnouncement,
    signInHref,
    handleChange,
    handleKeyDown,
  };
}
