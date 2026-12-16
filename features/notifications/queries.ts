import "server-only";

import type { ListNotificationsInput } from "./schemas";

// One alert as P-18 renders it. `type` is the row column: new rows use
// NotificationKind, and an unknown historical value falls back in the UI.
export type NotificationDto = {
  id: string;
  type: string;
  title: string;
  organizationName: string;
  ticketNumber: number | null;
  href: string;
  createdAt: string;
  readAt: string | null;
};

// Newest first, under the caller's RLS; `before` is a keyset cursor.
export async function listNotifications(
  input: ListNotificationsInput,
): Promise<NotificationDto[]> {
  void input;
  throw new Error("not implemented");
}

export async function getUnreadCount(): Promise<number> {
  throw new Error("not implemented");
}
