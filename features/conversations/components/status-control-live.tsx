"use client";

import { QUEUE_STATUS } from "../../tickets/components/queue-labels";
import { nextStatusesForStaff } from "../../tickets/domain/transitions";
import type { TicketStatus } from "../../tickets/schemas";
import { StatusControl, type StatusOption } from "./status-control";
import {
  useTicketSelectLive,
  type UpdatedTicketState,
} from "./use-ticket-select-live";

// The current status is always present; the rest follow the seeded transition
// table's staff rows in table order.
function statusOptions(status: TicketStatus): StatusOption[] {
  return [status, ...nextStatusesForStaff(status)].map((value) => ({
    value,
    label: QUEUE_STATUS[value].label,
  }));
}

function updatedStatus(state: UpdatedTicketState): TicketStatus {
  return state.ticketStatus;
}

function statusAnnouncement(value: TicketStatus): string {
  return `Status changed to ${QUEUE_STATUS[value].label}`;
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
    field: "status",
    accepted: status,
    version,
    successValue: updatedStatus,
    announcement: statusAnnouncement,
    reviewSelector: "[data-status-review]",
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
