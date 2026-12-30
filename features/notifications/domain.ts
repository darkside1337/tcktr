// Browser-safe: no server-only, database or Node imports. The P-4 SQL case
// list mirrors MATRIX and a parity test asserts every row (SPEC §13).

import { isolateLtrOnRtl } from "@/lib/i18n/bidi";

export const NOTIFICATION_KINDS = [
  "ticket.assigned",
  "ticket.reply_public_customer",
  "ticket.reply_public_staff",
  "ticket.status_changed",
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

// The active members a fan-out can address. A null customer is inactive,
// suspended, removed or deleted and is skipped. The assignee is the ticket's
// raw assignee even when inactive: a ticket assigned to a suspended member is
// not "unassigned", so the all-staff branch never applies to it.
export type NotificationAudience = {
  customerUserId: string | null;
  assigneeUserId: string | null;
  activeStaffUserIds: readonly string[];
};

// The audience classes a matrix row can address. `active-staff` is consulted
// only when the ticket is unassigned.
export type RecipientClass = "customer" | "assignee" | "active-staff";

export type MatrixRow = {
  readonly recipients: readonly RecipientClass[];
  // The triggering actor never receives their own notification.
  readonly excludesActor: boolean;
};

// SPEC §13, as implemented. Internal notes and priority changes have no kind
// and write nothing.
export const MATRIX: Readonly<Record<NotificationKind, MatrixRow>> = {
  "ticket.assigned": { recipients: ["assignee"], excludesActor: true },
  "ticket.reply_public_customer": {
    recipients: ["assignee", "active-staff"],
    excludesActor: false,
  },
  "ticket.reply_public_staff": {
    recipients: ["customer"],
    excludesActor: false,
  },
  "ticket.status_changed": {
    recipients: ["customer", "assignee"],
    excludesActor: true,
  },
};

export function resolveRecipients(
  kind: NotificationKind,
  audience: NotificationAudience,
  actorUserId: string,
): string[] {
  const row = MATRIX[kind];
  const recipients = new Set<string>();
  const activeStaff = new Set(audience.activeStaffUserIds);

  for (const recipientClass of row.recipients) {
    if (recipientClass === "customer") {
      if (audience.customerUserId !== null) {
        recipients.add(audience.customerUserId);
      }
    } else if (recipientClass === "assignee") {
      if (
        audience.assigneeUserId !== null &&
        activeStaff.has(audience.assigneeUserId)
      ) {
        recipients.add(audience.assigneeUserId);
      }
    } else if (audience.assigneeUserId === null) {
      // The unassigned branch addresses every active staff member; an
      // assignee who is merely inactive still counts as assigned.
      for (const staffUserId of activeStaff) {
        recipients.add(staffUserId);
      }
    }
  }

  if (row.excludesActor) {
    recipients.delete(actorUserId);
  }

  return [...recipients].sort();
}

// The kind a stored type resolves to. New rows use NotificationKind; an
// unknown historical value falls back to the generic title instead of leaking
// the raw column or being translated by string comparison.
export function notificationTitleKind(
  type: string,
): NotificationKind | "generic" {
  return (NOTIFICATION_KINDS as readonly string[]).includes(type)
    ? (type as NotificationKind)
    : "generic";
}

// Both reply kinds share one title mapping, so editing one can never silently
// diverge from the other.
const REPLY_TITLE_KEYS = {
  ticket: "item.title.reply.ticket",
  noTicket: "item.title.reply.noTicket",
} as const;

// The catalog keys a title can resolve to, per kind. Two whole sentences per
// kind instead of concatenated fragments: "a ticket" and the Arabic wording
// are not the ticket reference with a piece attached.
const TITLE_KEYS = {
  "ticket.assigned": {
    ticket: "item.title.assigned.ticket",
    noTicket: "item.title.assigned.noTicket",
  },
  "ticket.reply_public_customer": REPLY_TITLE_KEYS,
  "ticket.reply_public_staff": REPLY_TITLE_KEYS,
  "ticket.status_changed": {
    ticket: "item.title.statusChanged.ticket",
    noTicket: "item.title.statusChanged.noTicket",
  },
  generic: {
    ticket: "item.title.generic.ticket",
    noTicket: "item.title.generic.noTicket",
  },
} as const satisfies Record<
  NotificationKind | "generic",
  { ticket: string; noTicket: string }
>;

export type NotificationTitleKey = (typeof TITLE_KEYS)[keyof typeof TITLE_KEYS][
  "ticket" | "noTicket"];

// The next-intl translator scoped to the Notifications namespace.
export type NotificationTitleTranslator = (
  key: NotificationTitleKey,
  values?: { ticket: string },
) => string;

export type NotificationTitleInput = {
  type: string;
  ticketNumber: number | null;
};

// The visible title is resolved from the structured fields on the client.
// The ticket key is LTR-isolated only when the copy runs RTL, so English
// output stays byte-identical.
export function notificationTitleText(
  t: NotificationTitleTranslator,
  input: NotificationTitleInput,
  rtl: boolean,
): string {
  const keys = TITLE_KEYS[notificationTitleKind(input.type)];
  if (input.ticketNumber === null) {
    return t(keys.noTicket);
  }
  const reference = `TCK-${input.ticketNumber}`;
  return t(keys.ticket, {
    ticket: isolateLtrOnRtl(reference, rtl),
  });
}

// One canonical ticket route; the page chooses the staff or customer view by
// role. Org-level rows (no ticket) fall back to the organisation's ticket
// queue, the nearest valid route: there is no organisation-root page.
export function notificationHref(
  organizationSlug: string,
  ticketNumber: number | null,
  mode: "real" | "demo" = "real",
): string {
  const base = mode === "demo" ? "/demo/o" : "/o";
  return ticketNumber === null
    ? `${base}/${organizationSlug}/tickets`
    : `${base}/${organizationSlug}/tickets/${ticketNumber}`;
}
