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
import { QUEUE_STATUS } from "../../tickets/components/queue-labels";
import { nextStatusesForStaff } from "../../tickets/domain/transitions";
import type {
  TicketMutationNotice,
  TicketStatus,
  UpdateTicketActionState,
} from "../../tickets/schemas";
import { StatusControl, type StatusOption } from "./status-control";

const INITIAL_STATE: UpdateTicketActionState = { status: "idle" };

// The current status is always present; the rest follow the seeded transition
// table's staff rows in table order.
function statusOptions(status: TicketStatus): StatusOption[] {
  return [status, ...nextStatusesForStaff(status)].map((value) => ({
    value,
    label: QUEUE_STATUS[value].label,
  }));
}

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

function successAnnouncement(
  state: UpdateTicketActionState,
  version: number,
  accepted: TicketStatus,
): string {
  if (
    state.status !== "updated" ||
    state.field !== "status" ||
    !state.changed
  ) {
    return "";
  }
  if (state.version < version) {
    return "";
  }
  if (state.version === version && state.ticketStatus !== accepted) {
    return "";
  }
  return `Status changed to ${QUEUE_STATUS[state.ticketStatus].label}`;
}

export type StatusControlLiveProps = {
  idPrefix: string;
  orgSlug: string;
  ticketId: string;
  version: number;
  status: TicketStatus;
  reviewHref: string;
};

// The P-10 status client half. The rail and the sheet each mount one instance;
// both start from the server's status and converge whenever the version or the
// status changes, so a change in either surface reaches the other on
// revalidation.
export function StatusControlLive({
  idPrefix,
  orgSlug,
  ticketId,
  version,
  status,
  reviewHref,
}: StatusControlLiveProps) {
  const [state, formAction, pending] = useActionState(
    updateTicketAction,
    INITIAL_STATE,
  );
  const accepted = status;
  const [value, setValue] = useState(accepted);
  const [notice, setNotice] = useState<TicketMutationNotice | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const navigating = useRef(false);
  const pointerSelecting = useRef(false);
  const handledState = useRef<UpdateTicketActionState | null>(null);
  const lastServer = useRef({ version, status: accepted });

  // Newer server props are the truth: adopt the accepted status and drop a
  // stale failure notice. A conflict and an expired session stay until the
  // person reloads or signs in.
  useEffect(() => {
    if (
      lastServer.current.version === version &&
      lastServer.current.status === accepted
    ) {
      return;
    }
    lastServer.current = { version, status: accepted };
    setValue(accepted);
    setNotice((current) => (current?.action ? current : null));
  }, [version, accepted]);

  // One action result is handled once. A success adopts the server-accepted
  // status, so the control shows it before the page's props catch up; any
  // error resets the control to the last server-accepted status instead, so
  // the same choice can be retried.
  useEffect(() => {
    if (state.status === "idle" || handledState.current === state) {
      return;
    }
    handledState.current = state;
    setValue((current) => {
      if (state.status === "updated") {
        return state.ticketStatus;
      }
      if (state.status === "error" && state.code === "conflict") {
        return current;
      }
      return accepted;
    });
    setNotice(state.status === "error" ? state.notice : null);
  }, [state, accepted]);

  // React resets a form when its action is dispatched, and a native reset puts
  // a select back on its mount-time default without any value-prop change, so
  // the checked option could silently disagree with the state above. Re-assert
  // the controlled value after every commit that can follow a submit.
  useLayoutEffect(() => {
    const select = formRef.current?.querySelector<HTMLSelectElement>(
      'select[name="status"]',
    );
    if (select && select.value !== value) {
      select.value = value;
    }
  }, [value, state, pending]);

  // The conflict's only exit is a full reload, so focus lands on that link.
  useEffect(() => {
    if (notice?.action !== "review-latest") {
      return;
    }
    formRef.current
      ?.querySelector<HTMLAnchorElement>("[data-status-review]")
      ?.focus();
  }, [notice]);

  const lastAccepted =
    state.status === "updated" &&
    state.field === "status" &&
    state.version > version
      ? state.ticketStatus
      : accepted;

  // Submitting builds the payload from the form's hidden fields and the
  // selected value we were given, never from the select's DOM state. A target
  // equal to the last server-accepted status is never submitted, so a status
  // self-transition cannot leave the control.
  function submit(next: TicketStatus) {
    if (pending || next === lastAccepted) {
      return;
    }
    const form = formRef.current;
    if (!form) {
      return;
    }
    const data = new FormData(form);
    data.set("status", next);
    startTransition(() => formAction(data));
  }

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    if (pending) {
      return;
    }
    const selected = event.target.value as TicketStatus;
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

  const announcement = notice
    ? ""
    : successAnnouncement(state, version, accepted);

  const signInHref = `/login?reason=session-expired&next=${encodeURIComponent(
    reviewHref,
  )}`;

  return (
    <form
      action={formAction}
      ref={formRef}
      onSubmit={(event) => event.preventDefault()}
      onPointerDownCapture={() => {
        pointerSelecting.current = true;
      }}
      onKeyDownCapture={() => {
        pointerSelecting.current = false;
      }}
    >
      <input type="hidden" name="orgSlug" value={orgSlug} />
      <input type="hidden" name="ticketId" value={ticketId} />
      <input type="hidden" name="field" value="status" />
      <input type="hidden" name="version" value={version} />
      <StatusControl
        idPrefix={idPrefix}
        value={value}
        options={statusOptions(status)}
        pending={pending}
        error={notice}
        reviewHref={reviewHref}
        signInHref={signInHref}
        announcement={announcement}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
      />
    </form>
  );
}
