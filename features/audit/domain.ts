import type { AuditLogFilters } from "./schemas";

export const CUSTOMER_VISIBLE_TICKET_EVENTS = [
  "ticket.created",
  "ticket.status_changed",
] as const;
export type CustomerVisibleTicketEvent =
  (typeof CUSTOMER_VISIBLE_TICKET_EVENTS)[number];

export function isCustomerVisibleTicketEvent(
  eventType: string,
): eventType is CustomerVisibleTicketEvent {
  throw new Error("not implemented");
}

export type TicketEventViewer = "staff" | "customer";

// Narrow render shape only; raw and unknown payload keys never cross the query boundary.
export type TicketHistoryEvent = {
  id: string;
  eventType: string;
  actorType: "user" | "system";
  actorName: string | null; // resolved display name; null for system
  fromStatus: string | null;
  toStatus: string | null;
  fromPriority: string | null;
  toPriority: string | null;
  assigneeNames: { from: string | null; to: string | null };
  createdAt: string;
};

export type ThreadTimelineEntry<
  TMessage extends { id: string; createdAt: string },
> =
  | { kind: "message"; id: string; createdAt: string; message: TMessage }
  | { kind: "event"; id: string; createdAt: string; event: TicketHistoryEvent };

export function mergeThreadTimeline<
  TMessage extends { id: string; createdAt: string },
>(
  messages: readonly TMessage[],
  events: readonly TicketHistoryEvent[],
): ThreadTimelineEntry<TMessage>[] {
  throw new Error("not implemented");
}

// Action phrase without the actor, e.g. "changed the status from Open to Resolved".
// Returns a generic phrase for non-allowlisted events when viewer === "customer".
export function describeTicketEvent(
  event: TicketHistoryEvent,
  viewer: TicketEventViewer,
): string {
  throw new Error("not implemented");
}

export function ticketEventActorLabel(
  event: Pick<TicketHistoryEvent, "actorType" | "actorName">,
): string {
  throw new Error("not implemented");
}

export type OrganizationAuditLogEntry = {
  id: string;
  eventType: string;
  actorName: string;
  targetKind: "invitation" | "membership";
  targetLabel: string;
  createdAt: string;
};

export type OrganizationAuditLogActor = {
  userId: string;
  displayName: string;
};

export function describeAuditLogAction(eventType: string): string {
  throw new Error("not implemented");
}
export function describeAuditLogTarget(
  eventType: string,
  payload: Record<string, unknown>,
): string {
  throw new Error("not implemented");
}
export function auditLogTargetKind(
  eventType: string,
): "invitation" | "membership" {
  throw new Error("not implemented");
}
export function describeAuditLogEmptyReason(
  filters: AuditLogFilters,
  actorName: string | undefined,
): string {
  throw new Error("not implemented");
}
