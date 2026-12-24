// Browser-safe: T4's hook owns the subscription. Events are identifier-only
// refresh signals; the client re-queries under RLS and never renders the
// payload (ADR-0009).
export const NOTIFICATIONS_REALTIME_TABLE = "notifications";
export const NOTIFICATIONS_REALTIME_CHANNEL = "notifications";
export const NOTIFICATIONS_REALTIME_FILTER_PREFIX = "recipient_user_id=eq.";

let instanceSequence = 0;

export function notificationsRealtimeFilter(userId: string): string {
  return `${NOTIFICATIONS_REALTIME_FILTER_PREFIX}${userId}`;
}

// Fresh per effect setup: cleanup removes the previous channel asynchronously,
// so a deterministic id (tree position/useId) would ask client.channel() for a
// channel that is still leaving and subscribe() would silently no-op.
export function notificationsRealtimeInstanceId(): string {
  instanceSequence += 1;
  return `i${instanceSequence.toString(36)}`;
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
