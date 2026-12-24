import "server-only";

import { sql } from "drizzle-orm";
import { getVerifiedClaims } from "@/lib/auth/server";
import {
  withUserTransaction,
  type DbTransaction,
} from "@/lib/db/with-user-transaction";
import type { NotificationKind } from "./domain";

export type FanOutTicketNotificationsInput = {
  ticketId: string;
  kind: NotificationKind;
  eventId: string;
};

// Runs P-4 inside the triggering mutation's transaction and returns the
// inserted count.
export async function fanOutTicketNotifications(
  tx: DbTransaction,
  input: FanOutTicketNotificationsInput,
): Promise<number> {
  const rows = await tx.execute<{ inserted: number }>(
    sql`select private.enqueue_notifications(
          ${input.ticketId}::uuid,
          ${input.kind}::text,
          ${input.eventId}::uuid
        ) as inserted`,
    "objects",
  );
  return rows[0]?.inserted ?? 0;
}

// Marks one own notification read; true when a row changed.
export async function markNotificationRead(id: string): Promise<boolean> {
  const claims = await getVerifiedClaims();
  if (!claims) {
    return false;
  }

  const rows = await withUserTransaction(claims, (tx) =>
    tx.execute<{ id: string }>(
      sql`update public.notifications
             set read_at = now()
           where id = ${id}
             and read_at is null
          returning id`,
      "objects",
    ),
  );
  return rows.length > 0;
}

// Marks the caller's unread notifications in one organisation and returns the
// number marked.
export async function markAllNotificationsRead(
  organizationId: string,
): Promise<number> {
  const claims = await getVerifiedClaims();
  if (!claims) {
    return 0;
  }

  const rows = await withUserTransaction(claims, (tx) =>
    tx.execute<{ count: number }>(
      sql`with updated as (
             update public.notifications
                set read_at = now()
              where organization_id = ${organizationId}
                and read_at is null
           returning 1
           )
           select count(*)::int as count from updated`,
      "objects",
    ),
  );
  return rows[0]?.count ?? 0;
}
