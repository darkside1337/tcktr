"use server";

import { requireUser } from "@/lib/auth/server";
import { UnauthenticatedError } from "@/lib/observability/errors";
import { getActionTranslator } from "@/lib/i18n/server";
import { organizationIdSchema } from "@/features/organizations/schemas";
import { markAllNotificationsRead, markNotificationRead } from "./mutations";
import { notificationIdSchema } from "./schemas";

// Input is parsed before any session lookup. The action signatures carry the
// plain value, so a missing session surfaces as the standard notice error.
async function requireSession(): Promise<void> {
  try {
    await requireUser();
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      // The sanctioned seam: actions never call getTranslations directly.
      const t = await getActionTranslator();
      throw new UnauthenticatedError(t("Notifications.Errors.sessionExpired"));
    }
    throw error;
  }
}

// Reads are a GET Route Handler (app/api/notifications), not Server Actions:
// Next serializes actions per client, so a burst of refresh signals queued
// behind each other. These mutations stay actions; they deliberately do not
// revalidate the layout, because the bell reconciles from its own RLS re-query
// (ADR-0026).
export async function markNotificationReadAction(id: string): Promise<boolean> {
  const parsed = notificationIdSchema.safeParse(id);
  if (!parsed.success) {
    return false;
  }

  await requireSession();
  return markNotificationRead(parsed.data);
}

export async function markAllNotificationsReadAction(
  organizationId: string,
): Promise<number> {
  const parsed = organizationIdSchema.safeParse(organizationId);
  if (!parsed.success) {
    return 0;
  }

  await requireSession();
  return markAllNotificationsRead(parsed.data);
}
