import "server-only";

import type { DbTransaction } from "../../lib/db/with-user-transaction";
import type { NotificationKind } from "./domain";

export type FanOutTicketNotificationsInput = {
  ticketId: string;
  kind: NotificationKind;
  eventId: string;
};

// Runs P-4 inside the triggering mutation's transaction and returns the
// inserted count.
export async function fanOutTicketNotifications(
  tx: DbTransaction,
  input: FanOutTicketNotificationsInput,
): Promise<number> {
  void tx;
  void input;
  throw new Error("not implemented");
}

// Marks one own notification read; true when a row changed.
export async function markNotificationRead(id: string): Promise<boolean> {
  void id;
  throw new Error("not implemented");
}

// Marks the caller's unread notifications in one organisation and returns the
// number marked.
export async function markAllNotificationsRead(
  organizationId: string,
): Promise<number> {
  void organizationId;
  throw new Error("not implemented");
}
