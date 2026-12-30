import {
  workspaceApiBase,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";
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

export function notificationsListUrl(
  input: ListNotificationsInput,
  mode: WorkspaceMode = "real",
): string {
  const params = new URLSearchParams({
    resource: "list",
    limit: String(input.limit),
  });
  if (input.before) {
    params.set("beforeCreatedAt", input.before.createdAt);
    params.set("beforeId", input.before.id);
  }
  return `${workspaceApiBase(mode)}/notifications?${params.toString()}`;
}

export function notificationsCountsUrl(
  organizationId?: string,
  mode: WorkspaceMode = "real",
): string {
  const params = new URLSearchParams({ resource: "counts" });
  if (organizationId !== undefined) {
    params.set("organizationId", organizationId);
  }
  return `${workspaceApiBase(mode)}/notifications?${params.toString()}`;
}

export function fetchNotifications(
  input: ListNotificationsInput,
  signal?: AbortSignal,
  mode: WorkspaceMode = "real",
): Promise<NotificationDto[]> {
  return getJson<NotificationDto[]>(notificationsListUrl(input, mode), signal);
}

export function fetchUnreadCounts(
  organizationId?: string,
  signal?: AbortSignal,
  mode: WorkspaceMode = "real",
): Promise<UnreadCounts> {
  return getJson<UnreadCounts>(
    notificationsCountsUrl(organizationId, mode),
    signal,
  );
}
