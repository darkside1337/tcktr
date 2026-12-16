// Browser-safe: no server-only, database or Node imports. The P-4 SQL case
// list mirrors MATRIX and a parity test asserts every row (SPEC §13).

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

// Visible copy is derived server-side from the row's type and ticket number;
// FLOWS P-18 owns the rendered wording. An unknown historical type falls back
// to a generic line instead of leaking the raw column.
export function notificationTitle(
  type: string,
  ticketNumber: number | null,
): string {
  const reference = ticketNumber === null ? null : `TCK-${ticketNumber}`;

  switch (type) {
    case "ticket.assigned":
      return reference
        ? `You were assigned ${reference}`
        : "You were assigned a ticket";
    case "ticket.reply_public_customer":
    case "ticket.reply_public_staff":
      return reference ? `New reply on ${reference}` : "New reply";
    case "ticket.status_changed":
      return reference
        ? `Status changed on ${reference}`
        : "Ticket status changed";
    default:
      return reference ? `Update on ${reference}` : "You have a new alert";
  }
}

// One canonical ticket route; the page chooses the staff or customer view by
// role. Org-level rows (no ticket) fall back to the organisation's ticket
// queue, the nearest valid route: there is no organisation-root page.
export function notificationHref(
  organizationSlug: string,
  ticketNumber: number | null,
): string {
  return ticketNumber === null
    ? `/o/${organizationSlug}/tickets`
    : `/o/${organizationSlug}/tickets/${ticketNumber}`;
}
