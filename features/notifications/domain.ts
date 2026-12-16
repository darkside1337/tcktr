// Browser-safe: no server-only, database or Node imports. The P-4 SQL case
// list mirrors MATRIX and a parity test asserts every row (SPEC §13).

export const NOTIFICATION_KINDS = [
  "ticket.assigned",
  "ticket.reply_public_customer",
  "ticket.reply_public_staff",
  "ticket.status_changed",
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

// The active members a fan-out can address. A null member is inactive,
// suspended, removed or deleted and is skipped.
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
  void kind;
  void audience;
  void actorUserId;
  throw new Error("not implemented");
}
