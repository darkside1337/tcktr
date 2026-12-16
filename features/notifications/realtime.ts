// Browser-safe: T4's hook owns the subscription. Events are identifier-only
// refresh signals; the client re-queries under RLS and never renders the
// payload (ADR-0009).
export const NOTIFICATIONS_REALTIME_TABLE = "notifications";
export const NOTIFICATIONS_REALTIME_CHANNEL = "notifications";
export const NOTIFICATIONS_REALTIME_FILTER_PREFIX = "recipient_user_id=eq.";

export function notificationsRealtimeFilter(userId: string): string {
  return `${NOTIFICATIONS_REALTIME_FILTER_PREFIX}${userId}`;
}
