// Browser-safe: T4's hook owns the subscription. Events are identifier-only
// refresh signals; the client re-queries under RLS and never renders the
// payload (ADR-0009).
export const NOTIFICATIONS_REALTIME_TABLE = "notifications";
export const NOTIFICATIONS_REALTIME_CHANNEL = "notifications";
export const NOTIFICATIONS_REALTIME_FILTER_PREFIX = "recipient_user_id=eq.";

export function notificationsRealtimeFilter(userId: string): string {
  return `${NOTIFICATIONS_REALTIME_FILTER_PREFIX}${userId}`;
}

// Private-channel topic family: the realtime.messages policy only authorizes
// topics that start with `notifications-<auth.uid()>-`, so the user id is part
// of the topic and the instance suffix keeps one channel per mounted bell.
export function notificationsRealtimeTopic(
  userId: string,
  instanceId: string,
): string {
  return `${NOTIFICATIONS_REALTIME_CHANNEL}-${userId}-${instanceId.replace(
    /[^a-zA-Z0-9_-]/g,
    "",
  )}`;
}
