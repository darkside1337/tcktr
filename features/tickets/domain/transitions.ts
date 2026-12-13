import type { TicketStatus } from "../schemas";

// S-05 owns only the two customer-reply transitions. S-07 extends this module
// with the full transition matrix and mirrors it in PostgreSQL.
export function nextCustomerReplyStatus(status: TicketStatus): "open" | null {
  return status === "waiting_for_customer" || status === "resolved"
    ? "open"
    : null;
}
