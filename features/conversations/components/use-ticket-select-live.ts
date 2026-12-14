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
import { updateTicketAction } from "../../tickets/actions";
import type {
  TicketMutationNotice,
  UpdateTicketActionState,
} from "../../tickets/schemas";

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
  // closed ticket disables the select), so it passes ticketStatus here.
  serverKey?: string;
  successValue: (state: UpdatedTicketState) => T;
  announcement: (value: T) => string;
  reviewSelector: string;
  reviewHref: string;
};

// A letter, an arrow or Home/End moves the native select's value without
// committing it; Enter or blur is the commit. PageUp/PageDown too.
function navigates(event: KeyboardEvent<HTMLSelectElement>): boolean {
  return (
    event.key.startsWith("Arrow") ||
    event.key === "Home" ||
    event.key === "End" ||
    event.key === "PageUp" ||
    event.key === "PageDown" ||
    (event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey)
  );
}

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
  const [state, formAction, pending] = useActionState(
    updateTicketAction,
    INITIAL_STATE,
  );
  const [value, setValue] = useState(accepted);
  const [notice, setNotice] = useState<TicketMutationNotice | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const navigating = useRef(false);
  const pointerSelecting = useRef(false);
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
  // value, so the control shows it before the page's props catch up; any
  // error resets the control to the last server-accepted value instead, so
  // the same choice can be retried.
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

  // React resets a form when its action is dispatched, and a native reset puts
  // a select back on its mount-time default without any value-prop change, so
  // the checked option could silently disagree with the state above. Re-assert
  // the controlled value after every commit that can follow a submit.
  useLayoutEffect(() => {
    const select = formRef.current?.querySelector<HTMLSelectElement>(
      `select[name="${field}"]`,
    );
    if (select && select.value !== value) {
      select.value = value;
    }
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
  // selected value we were given, never from the select's DOM state. A target
  // equal to the last server-accepted value is never submitted, so a no-op
  // self-transition cannot leave the control.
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

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    if (pending) {
      return;
    }
    const selected = event.target.value as T;
    setValue(selected);
    if (navigating.current && !pointerSelecting.current) {
      return;
    }
    navigating.current = false;
    pointerSelecting.current = false;
    submit(selected);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLSelectElement>) {
    if (pending) {
      return;
    }
    if (navigates(event)) {
      navigating.current = true;
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      navigating.current = false;
      submit(value);
      return;
    }
    if (event.key === "Escape") {
      if (navigating.current) {
        navigating.current = false;
        setValue(lastAccepted);
      }
      return;
    }
  }

  function handleBlur() {
    if (pending || !navigating.current) {
      return;
    }
    navigating.current = false;
    submit(value);
  }

  function handlePointerDownCapture() {
    pointerSelecting.current = true;
  }

  function handleKeyDownCapture() {
    pointerSelecting.current = false;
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

  const signInHref = `/login?reason=session-expired&next=${encodeURIComponent(
    reviewHref,
  )}`;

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
    handleBlur,
    handlePointerDownCapture,
    handleKeyDownCapture,
  };
}
