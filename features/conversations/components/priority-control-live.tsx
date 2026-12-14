"use client";

import { QUEUE_PRIORITY } from "../../tickets/components/queue-labels";
import type { TicketPriority, TicketStatus } from "../../tickets/schemas";
import { PriorityControl, type PriorityOption } from "./priority-control";
import {
  useTicketSelectLive,
  type UpdatedTicketState,
} from "./use-ticket-select-live";

const PRIORITY_CLOSED_REASON =
  "Priority cannot be changed while the ticket is closed.";

// Pinned low, normal, high, urgent order, with the staff queue's labels.
const PRIORITY_OPTIONS: PriorityOption[] = (
  Object.keys(QUEUE_PRIORITY) as TicketPriority[]
).map((value) => ({ value, label: QUEUE_PRIORITY[value].label }));

function updatedPriority(state: UpdatedTicketState): TicketPriority {
  return state.priority;
}

function priorityAnnouncement(value: TicketPriority): string {
  return `Priority changed to ${QUEUE_PRIORITY[value].label}`;
}

export type PriorityControlLiveProps = {
  idPrefix: string;
  orgSlug: string;
  ticketId: string;
  version: number;
  priority: TicketPriority;
  ticketStatus: TicketStatus;
  reviewHref: string;
};

// The P-10 priority client half. The rail and the sheet each mount one
// instance; both start from the server's priority and converge whenever the
// version, ticket status or priority changes. A closed ticket disables the
// select with the visible reason.
export function PriorityControlLive({
  idPrefix,
  orgSlug,
  ticketId,
  version,
  priority,
  ticketStatus,
  reviewHref,
}: PriorityControlLiveProps) {
  const {
    formAction,
    formRef,
    pending,
    value,
    notice,
    announcement,
    signInHref,
    handleChange,
    handleKeyDown,
    handleBlur,
    handlePointerDownCapture,
    handleKeyDownCapture,
  } = useTicketSelectLive({
    field: "priority",
    accepted: priority,
    version,
    serverKey: ticketStatus,
    successValue: updatedPriority,
    announcement: priorityAnnouncement,
    reviewSelector: "[data-priority-review]",
    reviewHref,
  });

  return (
    <form
      action={formAction}
      ref={formRef}
      onSubmit={(event) => event.preventDefault()}
      onPointerDownCapture={handlePointerDownCapture}
      onKeyDownCapture={handleKeyDownCapture}
    >
      <input type="hidden" name="orgSlug" value={orgSlug} />
      <input type="hidden" name="ticketId" value={ticketId} />
      <input type="hidden" name="field" value="priority" />
      <input type="hidden" name="version" value={version} />
      <PriorityControl
        idPrefix={idPrefix}
        value={value}
        options={PRIORITY_OPTIONS}
        closedReason={
          ticketStatus === "closed" ? PRIORITY_CLOSED_REASON : undefined
        }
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
