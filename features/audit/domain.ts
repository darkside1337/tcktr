import { ROLE_LABEL_KEYS, isOrganizationRole } from "@/lib/permissions/roles";
import {
  QUEUE_PRIORITY_KEYS,
  QUEUE_STATUS_KEYS,
} from "@/features/tickets/components/queue-labels";
import { REQUEST_STATUS_KEYS } from "@/features/tickets/components/request-status";
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketPriority,
  type TicketStatus,
} from "@/features/tickets/schemas";
import { isolateAutoOnRtl, isolateLtrOnRtl } from "@/lib/i18n/bidi";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import type { MessageKey } from "@/lib/i18n/message-key";
import type { AuditLogEventType, AuditLogFilters } from "./schemas";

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

// A person the log can name, with no pre-rendered English: the label is
// resolved through the catalog at the render site. "deleted" means the profile
// is gone or anonymised; the stored display-name sentinel is never compared.
export type AuditPerson = { kind: "deleted" } | { kind: "user"; name: string };

export type AuditActor = { kind: "system" } | { kind: "unknown" } | AuditPerson;

// Narrow render shape only; raw and unknown payload keys never cross the query boundary.
export type TicketHistoryEvent = {
  id: string;
  eventType: string;
  actor: AuditActor;
  fromStatus: string | null;
  toStatus: string | null;
  fromPriority: string | null;
  toPriority: string | null;
  assigneeNames: { from: AuditPerson | null; to: AuditPerson | null };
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
  t: MessageTranslator,
): string | null {
  if (!isTicketStatus(value)) return null;
  return viewer === "staff"
    ? t(QUEUE_STATUS_KEYS[value])
    : t(REQUEST_STATUS_KEYS[value]);
}

function priorityLabel(
  value: string | null,
  t: MessageTranslator,
): string | null {
  return isTicketPriority(value) ? t(QUEUE_PRIORITY_KEYS[value]) : null;
}

export function auditActorLabel(
  actor: AuditActor,
  t: MessageTranslator,
): string {
  switch (actor.kind) {
    case "system":
      return t("Audit.actor.system");
    case "unknown":
      return t("Audit.actor.unknown");
    case "deleted":
      return t("Common.deletedUser");
    case "user":
      return actor.name;
  }
}

// A RTL row isolates only a user's own text: system and unknown labels are
// catalog copy, and a deleted actor has no name to reorder.
export function actorNeedsIsolation(actor: AuditActor, rtl: boolean): boolean {
  return rtl && actor.kind === "user";
}

// Action phrase without the actor, e.g. "changed the status from Open to Resolved".
// Returns a generic phrase for non-allowlisted events when viewer === "customer".
export function describeTicketEvent(
  event: TicketHistoryEvent,
  viewer: TicketEventViewer,
  t: MessageTranslator,
  rtl = false,
): string {
  if (viewer === "customer" && !isCustomerVisibleTicketEvent(event.eventType)) {
    return t("Audit.TicketEvents.updated");
  }

  switch (event.eventType) {
    case "ticket.created":
      return viewer === "customer"
        ? t("Audit.TicketEvents.created.customer")
        : t("Audit.TicketEvents.created.staff");
    case "ticket.status_changed": {
      const from = statusLabel(event.fromStatus, viewer, t);
      const to = statusLabel(event.toStatus, viewer, t);
      if (from && to) {
        return t("Audit.TicketEvents.statusChanged.fromTo", { from, to });
      }
      if (to) return t("Audit.TicketEvents.statusChanged.to", { to });
      return t("Audit.TicketEvents.statusChanged.bare");
    }
    case "ticket.priority_changed": {
      const from = priorityLabel(event.fromPriority, t);
      const to = priorityLabel(event.toPriority, t);
      if (from && to) {
        return t("Audit.TicketEvents.priorityChanged.fromTo", { from, to });
      }
      return t("Audit.TicketEvents.priorityChanged.bare");
    }
    case "ticket.assigned": {
      const to = event.assigneeNames.to;
      return to
        ? t("Audit.TicketEvents.assigned.to", {
            name: isolateAutoOnRtl(auditActorLabel(to, t), rtl),
          })
        : t("Audit.TicketEvents.assigned.bare");
    }
    case "ticket.unassigned": {
      const from = event.assigneeNames.from;
      return from
        ? t("Audit.TicketEvents.unassigned.from", {
            name: isolateAutoOnRtl(auditActorLabel(from, t), rtl),
          })
        : t("Audit.TicketEvents.unassigned.bare");
    }
    default:
      return t("Audit.TicketEvents.updated");
  }
}

export function ticketEventActorLabel(
  event: Pick<TicketHistoryEvent, "actor">,
  t: MessageTranslator,
): string {
  return auditActorLabel(event.actor, t);
}

// One structured row of the organisation log: the action is derived from the
// stored event type and the target from the narrow payload fields plus the
// live membership resolution. No English display string is ever stored here.
export type OrganizationAuditLogEntry = {
  id: string;
  eventType: string;
  actor: AuditActor;
  target: AuditTarget;
  createdAt: string;
};

export type AuditTarget =
  | { kind: "invitation"; email: string | null; role: string | null }
  | {
      kind: "membership";
      name: string | null;
      email: string | null;
      deleted: boolean;
    };

export type OrganizationAuditLogActor = {
  userId: string;
  actor: AuditActor;
};

export type OrganizationAuditLogPage = {
  entries: OrganizationAuditLogEntry[];
  total: number;
  page: number;
  pageCount: number;
  actors: OrganizationAuditLogActor[];
  asOf: string | null;
  hasNewer: boolean;
};

export function auditLogTargetKind(
  eventType: string,
): "invitation" | "membership" {
  return eventType.startsWith("invitation.") ? "invitation" : "membership";
}

function isPayloadObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function payloadFields(payload: unknown): Record<string, unknown> {
  return isPayloadObject(payload) ? payload : {};
}

function stringField(
  payload: Record<string, unknown>,
  key: string,
): string | null {
  const value = payload[key];
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function roleLabel(role: string, t: MessageTranslator): string {
  return isOrganizationRole(role) ? t(ROLE_LABEL_KEYS[role]) : role;
}

export function resolveAuditLogTarget(
  eventType: string,
  payload: unknown,
  resolvedTarget?: { name: string | null; deleted: boolean } | null,
): AuditTarget {
  const fields = payloadFields(payload);

  if (auditLogTargetKind(eventType) === "invitation") {
    return {
      kind: "invitation",
      email: stringField(fields, "email"),
      role: stringField(fields, "role"),
    };
  }

  return {
    kind: "membership",
    name: resolvedTarget?.deleted
      ? null
      : (resolvedTarget?.name ?? stringField(fields, "displayName")),
    email: stringField(fields, "email"),
    deleted: resolvedTarget?.deleted === true,
  };
}

export function describeAuditLogTarget(
  target: AuditTarget,
  t: MessageTranslator,
  rtl = false,
): string {
  const email = target.email ? isolateLtrOnRtl(target.email, rtl) : null;

  if (target.kind === "invitation") {
    const role = target.role ? roleLabel(target.role, t) : null;
    if (email && role) {
      return t("Audit.target.invitationWithRole", { email, role });
    }
    if (email) return email;
    return role ?? t("Audit.target.invitation");
  }

  if (target.deleted) return t("Common.deletedUser");
  if (target.name) return target.name;
  if (email) return email;
  return t("Audit.target.member");
}

const AUDIT_EVENT_ACTION_KEYS: Record<AuditLogEventType, MessageKey> = {
  "invitation.created": "Audit.Events.invitationCreated.action",
  "invitation.regenerated": "Audit.Events.invitationRegenerated.action",
  "invitation.accepted": "Audit.Events.invitationAccepted.action",
  "invitation.revoked": "Audit.Events.invitationRevoked.action",
  "membership.removed": "Audit.Events.membershipRemoved.action",
  "membership.suspended": "Audit.Events.membershipSuspended.action",
  "membership.reactivated": "Audit.Events.membershipReactivated.action",
  "membership.role_changed": "Audit.Events.membershipRoleChanged.action",
  "membership.account_deleted": "Audit.Events.membershipAccountDeleted.action",
};

const AUDIT_EVENT_EMPTY_KEYS: Record<AuditLogEventType, MessageKey> = {
  "invitation.created": "Audit.Events.invitationCreated.empty",
  "invitation.regenerated": "Audit.Events.invitationRegenerated.empty",
  "invitation.accepted": "Audit.Events.invitationAccepted.empty",
  "invitation.revoked": "Audit.Events.invitationRevoked.empty",
  "membership.removed": "Audit.Events.membershipRemoved.empty",
  "membership.suspended": "Audit.Events.membershipSuspended.empty",
  "membership.reactivated": "Audit.Events.membershipReactivated.empty",
  "membership.role_changed": "Audit.Events.membershipRoleChanged.empty",
  "membership.account_deleted": "Audit.Events.membershipAccountDeleted.empty",
};

function lookupEventKey(
  keys: Record<AuditLogEventType, MessageKey>,
  eventType: string,
): MessageKey | null {
  return Object.hasOwn(keys, eventType)
    ? keys[eventType as AuditLogEventType]
    : null;
}

// The event type is data from history, not a label: a known type selects its
// catalog key, and an unknown (older or newer) type selects a generic key. The
// raw code is never rendered and English labels are never compared.
export function auditEventActionKey(eventType: string): MessageKey {
  const known = lookupEventKey(AUDIT_EVENT_ACTION_KEYS, eventType);
  if (known) return known;
  return eventType.startsWith("membership.")
    ? "Audit.Events.unknownMembership.action"
    : "Audit.Events.unknownOther.action";
}

export function auditEventEmptyKey(eventType: string): MessageKey {
  const known = lookupEventKey(AUDIT_EVENT_EMPTY_KEYS, eventType);
  if (known) return known;
  return eventType.startsWith("membership.")
    ? "Audit.Events.unknownMembership.empty"
    : "Audit.Events.unknownOther.empty";
}

export function describeAuditLogAction(
  eventType: string,
  t: MessageTranslator,
): string {
  return t(auditEventActionKey(eventType));
}

export function describeAuditLogEmptyReason(
  filters: AuditLogFilters,
  actor: AuditActor | undefined,
  t: MessageTranslator,
  rtl = false,
): string {
  const resolvedActor: AuditActor = actor ?? { kind: "unknown" };
  const actorText = auditActorLabel(resolvedActor, t);
  const actorValue = isolateAutoOnRtl(
    actorText,
    actorNeedsIsolation(resolvedActor, rtl),
  );
  const suffix = t("Audit.emptyReason.suffix");

  if (filters.actor && filters.type) {
    return t("Audit.emptyReason.actorAndType", {
      actor: actorValue,
      event: t(auditEventEmptyKey(filters.type)),
      suffix,
    });
  }
  if (filters.actor) {
    return t("Audit.emptyReason.actorOnly", { actor: actorValue, suffix });
  }
  if (filters.type) {
    return filters.range === "all"
      ? t("Audit.emptyReason.typeAllTime", {
          event: t(auditEventEmptyKey(filters.type)),
          suffix,
        })
      : t("Audit.emptyReason.typeInPeriod", {
          event: t(auditEventEmptyKey(filters.type)),
          suffix,
        });
  }
  return t("Audit.emptyReason.generic", { suffix });
}
