import "server-only";

import { sql } from "drizzle-orm";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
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

// Marks one own notification read; true when a row changed. The caller passes
// trusted claims resolved for its fixed session mode (real or demo).
export async function markNotificationReadForClaims(
  claims: VerifiedClaims | null,
  id: string,
): Promise<boolean> {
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
export async function markAllNotificationsReadForClaims(
  claims: VerifiedClaims | null,
  organizationId: string,
): Promise<number> {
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

// Resolves the owning organisation of one notification visible to the
// caller's RLS scope; null when the id is missing or foreign.
export async function getNotificationOrganizationIdForClaims(
  claims: VerifiedClaims | null,
  id: string,
): Promise<string | null> {
  if (!claims) {
    return null;
  }
  const rows = await withUserTransaction(claims, (tx) =>
    tx.execute<{ organization_id: string }>(
      sql`select organization_id
            from public.notifications
           where id = ${id}
           limit 1`,
      "objects",
    ),
  );
  return rows[0]?.organization_id ?? null;
}
