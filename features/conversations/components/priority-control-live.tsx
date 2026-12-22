"use client";

import { useTranslations } from "next-intl";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import { QUEUE_PRIORITY_KEYS } from "@/features/tickets/components/queue-labels";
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
  t: MessageTranslator,
): string {
  return t("Conversations.staff.controls.priorityChanged", {
    priority: t(QUEUE_PRIORITY_KEYS[value]),
  });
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
  const t = useTranslations();
  // Pinned low, normal, high, urgent order, with the staff queue's labels.
  const options: PriorityOption[] = TICKET_PRIORITIES.map((value) => ({
    value,
    label: t(QUEUE_PRIORITY_KEYS[value]),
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
    announcement: (next) => priorityAnnouncement(next, t),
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
          ticketStatus === "closed"
            ? t("Conversations.staff.controls.priorityClosedReason")
            : undefined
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
