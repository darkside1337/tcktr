import type { TicketStatus } from "@/features/tickets/schemas";

// Customer vocabulary: waiting_for_customer reads "Waiting for you" because the
// customer owes the reply (FLOWS §2.6).
export const REQUEST_STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  waiting_for_customer: "Waiting for you",
  resolved: "Resolved",
  closed: "Closed",
};

export const REQUEST_STATUS_CLASSES: Record<TicketStatus, string> = {
  open: "text-status-open",
  in_progress: "text-status-in-progress",
  waiting_for_customer: "text-status-waiting-for-customer",
  resolved: "text-status-resolved",
  closed: "text-status-closed",
};
