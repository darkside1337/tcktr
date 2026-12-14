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
import type { StaffRole } from "../../../lib/permissions/roles";
import { assignTicketAction } from "../../tickets/actions";
import {
  ASSIGNEE_UNASSIGNED,
  type AssigneeOption,
  type AssignTicketActionState,
  type AssignmentNotice,
} from "../../tickets/schemas";
import { AssigneeControl } from "./assignee-control";

const INITIAL_STATE: AssignTicketActionState = { status: "idle" };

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

// A success announces only when it belongs to this ticket, is at least as new
// as the props on screen, and either is newer or shows the accepted assignee.
// A notice takes the status slot instead, so it is checked at the call site.
function successAnnouncement(
  state: AssignTicketActionState,
  version: number,
  accepted: string,
): string {
  if (state.status !== "updated") {
    return "";
  }
  if (!state.changed) {
    return "";
  }
  if (state.version < version) {
    return "";
  }
  const shownAssignee = state.assignee?.userId ?? ASSIGNEE_UNASSIGNED;
  if (state.version === version && shownAssignee !== accepted) {
    return "";
  }
  return state.assignee
    ? `Assigned to ${state.assignee.displayName}`
    : "Ticket unassigned";
}

export type AssigneeControlLiveProps = {
  idPrefix: string;
  orgSlug: string;
  ticketId: string;
  version: number;
  currentAssignee: AssigneeOption | null;
  assignableStaff: AssigneeOption[];
  staffListFailed: boolean;
  currentUserId: string;
  role: StaffRole;
  reviewHref: string;
};

// The P-10 client half. The rail and the sheet each mount one instance; both
// start from the server's assignee and converge whenever the version or the
// assignee changes, so a change in either surface reaches the other on
// revalidation. Local state only bridges the gap until the props catch up.
export function AssigneeControlLive({
  idPrefix,
  orgSlug,
  ticketId,
  version,
  currentAssignee,
  assignableStaff,
  staffListFailed,
  currentUserId,
  role,
  reviewHref,
}: AssigneeControlLiveProps) {
  const [state, formAction, pending] = useActionState(
    assignTicketAction,
    INITIAL_STATE,
  );
  const accepted = currentAssignee?.userId ?? ASSIGNEE_UNASSIGNED;
  const [value, setValue] = useState(accepted);
  const [notice, setNotice] = useState<AssignmentNotice | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const navigating = useRef(false);
  const pointerSelecting = useRef(false);
  const handledState = useRef<AssignTicketActionState | null>(null);
  const lastServer = useRef({ version, assignee: accepted });

  // Newer server props are the truth: adopt the accepted assignee and drop a
  // stale failure notice. A conflict and an expired session stay until the
  // person reloads or signs in.
  useEffect(() => {
    if (
      lastServer.current.version === version &&
      lastServer.current.assignee === accepted
    ) {
      return;
    }
    lastServer.current = { version, assignee: accepted };
    setValue(accepted);
    setNotice((current) => (current?.action ? current : null));
  }, [version, accepted]);

  // One action result is handled once. A success adopts the server-accepted
  // assignee, so the control shows it before the page's props catch up; any
  // error resets the control to the last server-accepted assignee instead, so
  // the same choice can be retried.
  useEffect(() => {
    if (state.status === "idle" || handledState.current === state) {
      return;
    }
    handledState.current = state;
    setValue(
      state.status === "error"
        ? accepted
        : (state.assignee?.userId ?? ASSIGNEE_UNASSIGNED),
    );
    setNotice(state.status === "error" ? state.notice : null);
  }, [state, accepted]);

  // React resets a form when its action is dispatched, and a native reset puts
  // a select back on its mount-time default without any value-prop change, so
  // the checked option would silently disagree with the state above. Re-assert
  // the controlled value after every commit that can follow a submit.
  useLayoutEffect(() => {
    const select = formRef.current?.querySelector<HTMLSelectElement>(
      'select[name="assigneeUserId"]',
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
      ?.querySelector<HTMLAnchorElement>("[data-assignee-review]")
      ?.focus();
  }, [notice]);

  // Submitting builds the payload from the form's hidden fields and the
  // selected value we were given, never from the select's DOM state: a
  // controlled select can be restored or reset around submission, so reading
  // it back at submit time can deliver the pre-change value. Calling the
  // action inside a transition keeps pending and the returned state intact.
  function submit(assigneeUserId: string) {
    if (pending) {
      return;
    }
    const form = formRef.current;
    if (!form) {
      return;
    }
    const data = new FormData(form);
    data.set("assigneeUserId", assigneeUserId);
    startTransition(() => formAction(data));
  }

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    if (pending) {
      return;
    }
    const selected = event.target.value;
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
        setValue(accepted);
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
      onPointerDownCapture={() => {
        pointerSelecting.current = true;
      }}
      onKeyDownCapture={() => {
        pointerSelecting.current = false;
      }}
    >
      <input type="hidden" name="orgSlug" value={orgSlug} />
      <input type="hidden" name="ticketId" value={ticketId} />
      <input type="hidden" name="version" value={version} />
      <AssigneeControl
        idPrefix={idPrefix}
        value={value}
        currentAssignee={currentAssignee}
        assignableStaff={assignableStaff}
        staffListFailed={staffListFailed}
        currentUserId={currentUserId}
        role={role}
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
