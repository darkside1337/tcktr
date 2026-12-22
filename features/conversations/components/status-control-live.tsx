"use client";

import { useTranslations } from "next-intl";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import { QUEUE_STATUS_KEYS } from "@/features/tickets/components/queue-labels";
import { nextStatusesForStaff } from "@/features/tickets/domain/transitions";
import { TICKET_STATUSES, type TicketStatus } from "@/features/tickets/schemas";
import { statusChangedAnnouncement } from "./announcements";
import { StatusControl, type StatusOption } from "./status-control";
import {
  useTicketSelectLive,
  type UpdatedTicketState,
} from "./use-ticket-select-live";

// All five statuses render as tiles in table order. Only the current status
// and the staff transitions the SPEC table allows from it stay enabled;
// every other tile is disabled, so an illegal transition (for example
// open to closed) can never be submitted or silently bounce off the server.
export function staffStatusTileOptions(
  status: TicketStatus,
  t: MessageTranslator,
): StatusOption[] {
  const allowed = new Set([status, ...nextStatusesForStaff(status)]);
  return TICKET_STATUSES.map((value) => ({
    value,
    label: t(QUEUE_STATUS_KEYS[value]),
    disabled: !allowed.has(value),
  }));
}

function updatedStatus(state: UpdatedTicketState): TicketStatus {
  return state.ticketStatus;
}

export type StatusControlLiveProps = {
  idPrefix: string;
  orgSlug: string;
  ticketId: string;
  version: number;
  status: TicketStatus;
  reviewHref: string;
};

// The P-10 status client half. The rail editor and the sheet each mount one
// instance; both start from the server's status and converge whenever the
// version or the status changes, so a change in either surface reaches the
// other on revalidation.
export function StatusControlLive({
  idPrefix,
  orgSlug,
  ticketId,
  version,
  status,
  reviewHref,
}: StatusControlLiveProps) {
  const t = useTranslations();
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
    field: "status",
    accepted: status,
    version,
    successValue: updatedStatus,
    announcement: (value) => statusChangedAnnouncement(t, value),
    reviewSelector: "[data-status-review]",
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
      <input type="hidden" name="field" value="status" />
      <input type="hidden" name="version" value={version} />
      <StatusControl
        idPrefix={idPrefix}
        value={value}
        options={staffStatusTileOptions(status, t)}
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
