"use client";

import { useTranslations } from "next-intl";
import type { TicketPriority, TicketStatus } from "@/features/tickets/schemas";
import { TICKET_PRIORITIES } from "@/features/tickets/schemas";
import { PriorityControl, type PriorityOption } from "./priority-control";
import {
  useTicketSelectLive,
  type UpdatedTicketState,
} from "./use-ticket-select-live";

function updatedPriority(state: UpdatedTicketState): TicketPriority {
  return state.priority;
}

function priorityAnnouncement(
  value: TicketPriority,
  t: ReturnType<typeof useTranslations<"Conversations.staff.controls">>,
  priorityT: ReturnType<typeof useTranslations<"Tickets.queuePriority">>,
): string {
  return t("priorityChanged", { priority: priorityT(value) });
}

// Pinned low, normal, high, urgent order, with the staff queue's labels.
const PRIORITY_ORDER: TicketPriority[] = [...TICKET_PRIORITIES];

export type PriorityControlLiveProps = {
  idPrefix: string;
  orgSlug: string;
  ticketId: string;
  version: number;
  priority: TicketPriority;
  ticketStatus: TicketStatus;
  reviewHref: string;
};

// The P-10 priority client half. The rail editor and the sheet each mount
// one instance; both start from the server's priority and converge whenever
// the version, ticket status or priority changes. A closed ticket disables
// every tile with the visible reason.
export function PriorityControlLive({
  idPrefix,
  orgSlug,
  ticketId,
  version,
  priority,
  ticketStatus,
  reviewHref,
}: PriorityControlLiveProps) {
  const t = useTranslations("Conversations.staff.controls");
  const priorityT = useTranslations("Tickets.queuePriority");
  const options: PriorityOption[] = PRIORITY_ORDER.map((value) => ({
    value,
    label: priorityT(value),
  }));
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
  } = useTicketSelectLive({
    field: "priority",
    accepted: priority,
    version,
    serverKey: ticketStatus,
    successValue: updatedPriority,
    announcement: (next) => priorityAnnouncement(next, t, priorityT),
    reviewSelector: "[data-priority-review]",
    reviewHref,
  });

  return (
    <form
      action={formAction}
      ref={formRef}
      onSubmit={(event) => event.preventDefault()}
    >
      <input type="hidden" name="orgSlug" value={orgSlug} />
      <input type="hidden" name="ticketId" value={ticketId} />
      <input type="hidden" name="field" value="priority" />
      <input type="hidden" name="version" value={version} />
      <PriorityControl
        idPrefix={idPrefix}
        value={value}
        options={options}
        closedReason={
          ticketStatus === "closed" ? t("priorityClosedReason") : undefined
        }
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
