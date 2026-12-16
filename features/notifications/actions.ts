"use server";

import type { NotificationDto } from "./queries";
import type { ListNotificationsInput } from "./schemas";

export async function listNotificationsAction(
  input: ListNotificationsInput,
): Promise<NotificationDto[]> {
  void input;
  throw new Error("not implemented");
}

export async function markNotificationReadAction(id: string): Promise<boolean> {
  void id;
  throw new Error("not implemented");
}

export async function markAllNotificationsReadAction(
  organizationId: string,
): Promise<number> {
  void organizationId;
  throw new Error("not implemented");
}
