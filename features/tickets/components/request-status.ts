import type { TicketStatus } from "@/features/tickets/schemas";
import type { MessageKey } from "@/lib/i18n/message-key";

// Customer vocabulary: waiting_for_customer reads "Waiting for you" because the
// customer owes the reply (FLOWS §2.6).
export const REQUEST_STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  waiting_for_customer: "Waiting for you",
  resolved: "Resolved",
  closed: "Closed",
};

// The translated customer surfaces read these keys. The English map above
// stays for non-UI callers (audit event lines) that the audit slice owns.
export const REQUEST_STATUS_KEYS: Record<TicketStatus, MessageKey> = {
  open: "Tickets.requestStatus.open",
  in_progress: "Tickets.requestStatus.in_progress",
  waiting_for_customer: "Tickets.requestStatus.waiting_for_customer",
  resolved: "Tickets.requestStatus.resolved",
  closed: "Tickets.requestStatus.closed",
};

export const REQUEST_STATUS_CLASSES: Record<TicketStatus, string> = {
  open: "text-status-open",
  in_progress: "text-status-in-progress",
  waiting_for_customer: "text-status-waiting-for-customer",
  resolved: "text-status-resolved",
  closed: "text-status-closed",
};
