"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "../../lib/auth/server";
import { UnauthenticatedError } from "../../lib/observability/errors";
import { organizationIdSchema } from "../organizations/schemas";
import { markAllNotificationsRead, markNotificationRead } from "./mutations";
import {
  getUnreadCounts,
  listNotifications,
  type NotificationDto,
  type UnreadCounts,
} from "./queries";
import {
  listNotificationsInputSchema,
  notificationIdSchema,
  type ListNotificationsInput,
} from "./schemas";

const SESSION_EXPIRED_NOTICE =
  "Your session has expired. Sign in again and try again.";

// Input is parsed before any session lookup. The action signatures carry the
// plain value, so a missing session surfaces as the standard notice error.
async function requireSession(): Promise<void> {
  try {
    await requireUser();
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      throw new UnauthenticatedError(SESSION_EXPIRED_NOTICE);
    }
    throw error;
  }
}

export async function listNotificationsAction(
  input: ListNotificationsInput,
): Promise<NotificationDto[]> {
  const parsed = listNotificationsInputSchema.safeParse(input);
  if (!parsed.success) {
    return [];
  }

  await requireSession();
  return listNotifications(parsed.data);
}

// The bell's count is user-global and RLS-scoped: the panel can only prove it
// from a short page, so the client asks for it explicitly. With an
// organisation in scope the same query also proves that organisation's unread
// total, which is what mark-all may act on.
export async function getUnreadCountsAction(
  organizationId?: string,
): Promise<UnreadCounts> {
  let organization: string | undefined;
  if (organizationId !== undefined) {
    const parsed = organizationIdSchema.safeParse(organizationId);
    if (!parsed.success) {
      return { total: 0, organization: 0 };
    }
    organization = parsed.data;
  }

  await requireSession();
  return getUnreadCounts(organization);
}

export async function markNotificationReadAction(id: string): Promise<boolean> {
  const parsed = notificationIdSchema.safeParse(id);
  if (!parsed.success) {
    return false;
  }

  await requireSession();
  const changed = await markNotificationRead(parsed.data);
  if (changed) {
    revalidatePath("/", "layout");
  }
  return changed;
}

export async function markAllNotificationsReadAction(
  organizationId: string,
): Promise<number> {
  const parsed = organizationIdSchema.safeParse(organizationId);
  if (!parsed.success) {
    return 0;
  }

  await requireSession();
  const marked = await markAllNotificationsRead(parsed.data);
  if (marked > 0) {
    revalidatePath("/", "layout");
  }
  return marked;
}
