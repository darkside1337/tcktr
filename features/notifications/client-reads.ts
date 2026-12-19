import type { NotificationDto, UnreadCounts } from "./queries";
import type { ListNotificationsInput } from "./schemas";

// Browser-safe reads for the bell. They hit the no-store GET Route Handler,
// which re-runs the same RLS-scoped queries the Server Actions used to, so the
// client never receives a row it could not read itself.

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    cache: "no-store",
    credentials: "same-origin",
    signal,
  });
  if (!response.ok) {
    throw new Error(`Notification read failed (${response.status})`);
  }
  return (await response.json()) as T;
}

export function notificationsListUrl(input: ListNotificationsInput): string {
  const params = new URLSearchParams({
    resource: "list",
    limit: String(input.limit),
  });
  if (input.before) {
    params.set("beforeCreatedAt", input.before.createdAt);
    params.set("beforeId", input.before.id);
  }
  return `/api/notifications?${params.toString()}`;
}

export function notificationsCountsUrl(organizationId?: string): string {
  const params = new URLSearchParams({ resource: "counts" });
  if (organizationId !== undefined) {
    params.set("organizationId", organizationId);
  }
  return `/api/notifications?${params.toString()}`;
}

export function fetchNotifications(
  input: ListNotificationsInput,
  signal?: AbortSignal,
): Promise<NotificationDto[]> {
  return getJson<NotificationDto[]>(notificationsListUrl(input), signal);
}

export function fetchUnreadCounts(
  organizationId?: string,
  signal?: AbortSignal,
): Promise<UnreadCounts> {
  return getJson<UnreadCounts>(notificationsCountsUrl(organizationId), signal);
}
