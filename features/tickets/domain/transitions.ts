import type { TicketStatus } from "../schemas";

export type TransitionActor = "staff" | "customer-reply";

export type TicketTransition = {
  from: TicketStatus;
  to: TicketStatus;
  staff: boolean;
  customerReply: boolean;
};

export const TICKET_TRANSITIONS: readonly TicketTransition[] = [
  { from: "open", to: "in_progress", staff: true, customerReply: false },
  { from: "in_progress", to: "open", staff: true, customerReply: false },
  {
    from: "open",
    to: "waiting_for_customer",
    staff: true,
    customerReply: false,
  },
  {
    from: "in_progress",
    to: "waiting_for_customer",
    staff: true,
    customerReply: false,
  },
  {
    from: "waiting_for_customer",
    to: "open",
    staff: true,
    customerReply: true,
  },
  { from: "open", to: "resolved", staff: true, customerReply: false },
  { from: "in_progress", to: "resolved", staff: true, customerReply: false },
  {
    from: "waiting_for_customer",
    to: "resolved",
    staff: true,
    customerReply: false,
  },
  { from: "resolved", to: "open", staff: true, customerReply: true },
  { from: "resolved", to: "closed", staff: true, customerReply: false },
  { from: "closed", to: "open", staff: true, customerReply: false },
];

export function nextStatusesForStaff(from: TicketStatus): TicketStatus[] {
  return TICKET_TRANSITIONS.filter(
    (transition) => transition.from === from && transition.staff,
  ).map((transition) => transition.to);
}

// Stub: P2 implements from TICKET_TRANSITIONS; this is the domain red.
export function canTransitionStatus(
  from: TicketStatus,
  to: TicketStatus,
  actor: TransitionActor,
): boolean {
  return false;
}

// Kept for S-05 reply callers/guards; P2 may delegate to TICKET_TRANSITIONS.
export function nextCustomerReplyStatus(status: TicketStatus): "open" | null {
  return status === "waiting_for_customer" || status === "resolved"
    ? "open"
    : null;
}
