import type { TicketStatus } from "@/features/tickets/schemas";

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

export function canTransitionStatus(
  from: TicketStatus,
  to: TicketStatus,
  actor: TransitionActor,
): boolean {
  return TICKET_TRANSITIONS.some((transition) =>
    actor === "staff"
      ? transition.from === from && transition.to === to && transition.staff
      : transition.from === from &&
        transition.to === to &&
        transition.customerReply,
  );
}

// Kept for S-05 reply callers/guards; delegates to the transition table.
export function nextCustomerReplyStatus(status: TicketStatus): "open" | null {
  return canTransitionStatus(status, "open", "customer-reply") ? "open" : null;
}
