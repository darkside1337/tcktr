"use server";

import { requireUser } from "@/lib/auth/server";
import { UnauthenticatedError } from "@/lib/observability/errors";
import { organizationIdSchema } from "@/features/organizations/schemas";
import { markAllNotificationsRead, markNotificationRead } from "./mutations";
import { notificationIdSchema } from "./schemas";

export type MarkNotificationReadActionResult =
  { status: "ok"; changed: boolean } | { status: "unauthenticated" };

export type MarkAllNotificationsReadActionResult =
  { status: "ok"; marked: number } | { status: "unauthenticated" };

// Input is parsed before any session lookup. Missing sessions return a
// serializable result so the client can show the session notice; thrown
// Server Action errors lose their class/digest across the boundary.
async function requireSession(): Promise<boolean> {
  try {
    await requireUser();
    return true;
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return false;
    }
    throw error;
  }
}

// Reads are a GET Route Handler (app/api/notifications), not Server Actions:
// Next serializes actions per client, so a burst of refresh signals queued
// behind each other. These mutations stay actions; they deliberately do not
// revalidate the layout, because the bell reconciles from its own RLS re-query
// (ADR-0026).
export async function markNotificationReadAction(
  id: string,
): Promise<MarkNotificationReadActionResult> {
  const parsed = notificationIdSchema.safeParse(id);
  if (!parsed.success) {
    return { status: "ok", changed: false };
  }

  if (!(await requireSession())) {
    return { status: "unauthenticated" };
  }
  return {
    status: "ok",
    changed: await markNotificationRead(parsed.data),
  };
}

export async function markAllNotificationsReadAction(
  organizationId: string,
): Promise<MarkAllNotificationsReadActionResult> {
  const parsed = organizationIdSchema.safeParse(organizationId);
  if (!parsed.success) {
    return { status: "ok", marked: 0 };
  }

  if (!(await requireSession())) {
    return { status: "unauthenticated" };
  }
  return {
    status: "ok",
    marked: await markAllNotificationsRead(parsed.data),
  };
}
