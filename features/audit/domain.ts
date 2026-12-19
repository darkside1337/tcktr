import { ROLE_LABELS, isOrganizationRole } from "@/lib/permissions/roles";
import {
  QUEUE_PRIORITY,
  QUEUE_STATUS,
} from "@/features/tickets/components/queue-labels";
import { REQUEST_STATUS_LABELS } from "@/features/tickets/components/request-status";
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketPriority,
  type TicketStatus,
} from "@/features/tickets/schemas";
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
  return (CUSTOMER_VISIBLE_TICKET_EVENTS as readonly string[]).includes(
    eventType,
  );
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

function epochMs(createdAt: string): number {
  const value = Date.parse(createdAt);
  return Number.isNaN(value) ? 0 : value;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// One chronological stream for the thread: epoch-ms order, and on a tie the
// message first (the reply happened before its recorded status change), then
// the id so the order never depends on input order.
export function mergeThreadTimeline<
  TMessage extends { id: string; createdAt: string },
>(
  messages: readonly TMessage[],
  events: readonly TicketHistoryEvent[],
): ThreadTimelineEntry<TMessage>[] {
  const entries: ThreadTimelineEntry<TMessage>[] = [
    ...messages.map((message) => ({
      kind: "message" as const,
      id: message.id,
      createdAt: message.createdAt,
      message,
    })),
    ...events.map((event) => ({
      kind: "event" as const,
      id: event.id,
      createdAt: event.createdAt,
      event,
    })),
  ];

  return entries.sort((a, b) => {
    const byTime = epochMs(a.createdAt) - epochMs(b.createdAt);
    if (byTime !== 0) return byTime;
    if (a.kind !== b.kind) return a.kind === "message" ? -1 : 1;
    return compareIds(a.id, b.id);
  });
}

function isTicketStatus(value: string | null): value is TicketStatus {
  return (
    value !== null && (TICKET_STATUSES as readonly string[]).includes(value)
  );
}

function isTicketPriority(value: string | null): value is TicketPriority {
  return (
    value !== null && (TICKET_PRIORITIES as readonly string[]).includes(value)
  );
}

function statusLabel(
  value: string | null,
  viewer: TicketEventViewer,
): string | null {
  if (!isTicketStatus(value)) return null;
  return viewer === "staff"
    ? QUEUE_STATUS[value].label
    : REQUEST_STATUS_LABELS[value];
}

function priorityLabel(value: string | null): string | null {
  return isTicketPriority(value) ? QUEUE_PRIORITY[value].label : null;
}

// Action phrase without the actor, e.g. "changed the status from Open to Resolved".
// Returns a generic phrase for non-allowlisted events when viewer === "customer".
export function describeTicketEvent(
  event: TicketHistoryEvent,
  viewer: TicketEventViewer,
): string {
  if (viewer === "customer" && !isCustomerVisibleTicketEvent(event.eventType)) {
    return "updated the ticket";
  }

  switch (event.eventType) {
    case "ticket.created":
      return viewer === "customer"
        ? "created the request"
        : "created the ticket";
    case "ticket.status_changed": {
      const from = statusLabel(event.fromStatus, viewer);
      const to = statusLabel(event.toStatus, viewer);
      if (from && to) return `changed the status from ${from} to ${to}`;
      if (to) return `changed the status to ${to}`;
      return "changed the status";
    }
    case "ticket.priority_changed": {
      const from = priorityLabel(event.fromPriority);
      const to = priorityLabel(event.toPriority);
      if (from && to) return `changed the priority from ${from} to ${to}`;
      return "changed the priority";
    }
    case "ticket.assigned": {
      const to = event.assigneeNames.to;
      return to ? `assigned the ticket to ${to}` : "assigned the ticket";
    }
    case "ticket.unassigned": {
      const from = event.assigneeNames.from;
      return from
        ? `unassigned the ticket from ${from}`
        : "unassigned the ticket";
    }
    default:
      return "updated the ticket";
  }
}

export function ticketEventActorLabel(
  event: Pick<TicketHistoryEvent, "actorType" | "actorName">,
): string {
  if (event.actorType === "system" || event.actorName === null) return "System";
  return event.actorName;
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

const AUDIT_ACTION_LABELS: Record<string, string> = {
  "invitation.created": "Invited a member",
  "invitation.regenerated": "Resent an invitation",
  "invitation.accepted": "Accepted an invitation",
  "invitation.revoked": "Revoked an invitation",
  "membership.removed": "Removed a member",
  "membership.suspended": "Suspended a member",
  "membership.reactivated": "Reactivated a member",
  "membership.role_changed": "Changed a member's role",
  "membership.account_deleted": "Deleted their account",
};

const AUDIT_EMPTY_PHRASES: Record<string, string> = {
  "invitation.created": "invited a member",
  "invitation.regenerated": "resent an invitation",
  "invitation.accepted": "accepted an invitation",
  "invitation.revoked": "revoked an invitation",
  "membership.removed": "removed a member",
  "membership.suspended": "suspended a member",
  "membership.reactivated": "reactivated a member",
  "membership.role_changed": "changed a member's role",
  "membership.account_deleted": "deleted their account",
};

export function describeAuditLogAction(eventType: string): string {
  const label = AUDIT_ACTION_LABELS[eventType];
  if (label) return label;
  if (eventType.startsWith("membership.")) return "Changed a membership";
  return "Changed the organisation";
}

function payloadFields(
  payload: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  return typeof payload === "object" &&
    payload !== null &&
    !Array.isArray(payload)
    ? payload
    : {};
}

function stringField(
  payload: Record<string, unknown>,
  key: string,
): string | null {
  const value = payload[key];
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function roleLabel(role: string | null): string | null {
  if (!role) return null;
  return isOrganizationRole(role) ? ROLE_LABELS[role] : role;
}

export function describeAuditLogTarget(
  eventType: string,
  payload: Record<string, unknown>,
  resolvedTargetName?: string | null,
): string {
  const fields = payloadFields(payload);

  if (auditLogTargetKind(eventType) === "invitation") {
    const email = stringField(fields, "email");
    const role = roleLabel(stringField(fields, "role"));
    if (email && role) return `${email} · ${role}`;
    return email ?? role ?? "Invitation";
  }

  // The live membership/profile name wins over the payload snapshot; a null
  // resolution means the row is gone or unreadable, so the snapshot is all we have.
  const resolved =
    typeof resolvedTargetName === "string" && resolvedTargetName.trim() !== ""
      ? resolvedTargetName
      : null;
  if (resolved) return resolved;

  return (
    stringField(fields, "displayName") ??
    stringField(fields, "email") ??
    "Member"
  );
}

export function auditLogTargetKind(
  eventType: string,
): "invitation" | "membership" {
  return eventType.startsWith("invitation.") ? "invitation" : "membership";
}

function emptyPhrase(eventType: string): string {
  const phrase = AUDIT_EMPTY_PHRASES[eventType];
  if (phrase) return phrase;
  if (eventType.startsWith("membership.")) return "changed a membership";
  return "changed the organisation";
}

export function describeAuditLogEmptyReason(
  filters: AuditLogFilters,
  actorName: string | undefined,
): string {
  const actor = actorName ?? "Unknown actor";
  const suffix = "Clear the filters to see every event.";

  if (filters.actor && filters.type) {
    return `${actor} has not ${emptyPhrase(filters.type)}. ${suffix}`;
  }
  if (filters.actor) {
    return `${actor} has no matching events. ${suffix}`;
  }
  if (filters.type) {
    return filters.range === "all"
      ? `No one has ${emptyPhrase(filters.type)}. ${suffix}`
      : `No one has ${emptyPhrase(filters.type)} in this period. ${suffix}`;
  }
  return `No events match these filters. ${suffix}`;
}
