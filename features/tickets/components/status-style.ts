import type { TicketStatus } from "@/features/tickets/schemas";

// One colour vocabulary for both pills: the staff queue and the customer
// request use different words for a status, but the colour must never drift
// between them. The label maps stay with their own audience.
export const TICKET_STATUS_CLASSES: Record<TicketStatus, string> = {
  open: "text-status-open",
  in_progress: "text-status-in-progress",
  waiting_for_customer: "text-status-waiting-for-customer",
  resolved: "text-status-resolved",
  closed: "text-status-closed",
};
