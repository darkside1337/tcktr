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
import type { StaffRole } from "@/lib/permissions/roles";
import { sessionExpiredLoginHref } from "@/lib/auth/session-expired-login";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import { useTranslations } from "next-intl";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import {
  assignTicketAction,
  demoAssignTicketAction,
} from "@/features/tickets/actions";
import {
  ASSIGNEE_UNASSIGNED,
  type AssigneeOption,
  type AssignTicketActionState,
  type AssignmentNotice,
} from "@/features/tickets/schemas";
import { AssigneeControl } from "./assignee-control";
import { personLabel } from "./person-label";

const INITIAL_STATE: AssignTicketActionState = { status: "idle" };

// A success announces only when it belongs to this ticket, is at least as new
// as the props on screen, and either is newer or shows the accepted assignee.
// A notice takes the status slot instead, so it is checked at the call site.
function successAnnouncement(
  state: AssignTicketActionState,
  version: number,
  accepted: string,
  t: MessageTranslator,
  deletedLabel: string,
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
    ? t("Conversations.staff.controls.assigned", {
        name: personLabel(state.assignee, deletedLabel),
      })
    : t("Conversations.staff.controls.unassigned");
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

// The P-10 client half. The rail editor and the sheet each mount one
// instance; both start from the server's assignee and converge whenever the
// version or the assignee changes, so a change in either surface reaches the
// other on revalidation. Local state only bridges the gap until the props
// catch up. Radio semantics: a change event (pointer or keyboard selection)
// commits immediately, and Escape resets the checked tile to the accepted
// assignee without submitting.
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
  const mode = useWorkspaceMode();
  const [state, formAction, pending] = useActionState(
    mode === "demo" ? demoAssignTicketAction : assignTicketAction,
    INITIAL_STATE,
  );
  const t = useTranslations();
  const deletedLabel = t("Common.deletedUser");
  const accepted = currentAssignee?.userId ?? ASSIGNEE_UNASSIGNED;
  const [value, setValue] = useState(accepted);
  const [notice, setNotice] = useState<AssignmentNotice | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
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
  // assignee, so the tiles show it before the page's props catch up; any
  // error resets the checked tile to the last server-accepted assignee
  // instead, so the same choice can be retried.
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

  // React resets a form when its action is dispatched, and a native reset
  // puts the radios back on their mount-time checked defaults without any
  // value-prop change, so the checked tile would silently disagree with the
  // state above. Re-assert the controlled checked tile after every commit
  // that can follow a submit.
  useLayoutEffect(() => {
    const inputs = formRef.current?.querySelectorAll<HTMLInputElement>(
      'input[type="radio"][name="assigneeUserId"]',
    );
    inputs?.forEach((input) => {
      input.checked = input.value === value;
    });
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
  // selected value we were given, never from the radios' DOM state: a
  // controlled group can be restored or reset around submission, so reading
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

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    if (pending) {
      return;
    }
    const selected = event.target.value;
    setValue(selected);
    submit(selected);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (pending) {
      return;
    }
    if (event.key === "Escape") {
      setValue(accepted);
    }
  }

  const announcement = notice
    ? ""
    : successAnnouncement(state, version, accepted, t, deletedLabel);

  const signInHref = sessionExpiredLoginHref(reviewHref);

  return (
    <form action={formAction} ref={formRef}>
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
        onKeyDown={handleKeyDown}
      />
    </form>
  );
}
