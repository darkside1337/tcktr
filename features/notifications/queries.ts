import "server-only";

import { sql } from "drizzle-orm";
import { getVerifiedClaims } from "@/lib/auth/server";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import { notificationHref } from "./domain";
import type { ListNotificationsInput } from "./schemas";

// One alert as P-18 renders it. `type` is the row column: new rows use
// NotificationKind, and an unknown historical value falls back in the UI. The
// title is not sent: the client resolves it from `type` and `ticketNumber`
// through the Notifications catalog.
export type NotificationDto = {
  id: string;
  type: string;
  organizationId: string;
  organizationName: string;
  ticketNumber: number | null;
  href: string;
  createdAt: string;
  // The exact timestamptz text for the keyset cursor: `createdAt` is
  // millisecond ISO for display, but rows can share a millisecond.
  cursorCreatedAt: string;
  readAt: string | null;
};

type NotificationRow = {
  id: string;
  type: string;
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  ticket_number: number | null;
  created_at: Date | string;
  created_at_exact: string;
  read_at: Date | string | null;
};

// Newest first, under the caller's RLS; `before` is a keyset cursor.
export async function listNotificationsForClaims(
  claims: VerifiedClaims | null,
  input: ListNotificationsInput,
  mode: "real" | "demo" = "real",
): Promise<NotificationDto[]> {
  if (!claims) {
    return [];
  }

  const before = input.before ?? null;
  const rows = await withUserTransaction(claims, (tx) =>
    tx.execute<NotificationRow>(
      sql`select n.id, n.type, n.created_at, n.read_at,
                 to_char(n.created_at at time zone 'UTC',
                         'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at_exact,
                 n.organization_id, o.name as organization_name,
                 o.slug as organization_slug,
                 t.number as ticket_number
            from public.notifications n
            join public.organizations o on o.id = n.organization_id
            left join public.tickets t on t.id = n.ticket_id
           where ${
             before === null
               ? sql`true`
               : sql`(n.created_at, n.id) <
                     (${before.createdAt}::timestamptz, ${before.id}::uuid)`
           }
           order by n.created_at desc, n.id desc
           limit ${input.limit}`,
      "objects",
    ),
  );

  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    ticketNumber: row.ticket_number,
    href: notificationHref(row.organization_slug, row.ticket_number, mode),
    createdAt: new Date(row.created_at).toISOString(),
    cursorCreatedAt: row.created_at_exact,
    readAt: row.read_at === null ? null : new Date(row.read_at).toISOString(),
  }));
}

export async function listNotifications(
  input: ListNotificationsInput,
): Promise<NotificationDto[]> {
  return listNotificationsForClaims(await getVerifiedClaims(), input);
}

export type UnreadCounts = {
  // Everything the caller can see, across every organisation.
  total: number;
  // The same caller's unread alerts in one organisation, or 0 without one.
  organization: number;
};

// One query proves both counts: the bell and the list stay user-global while
// mark-all is organisation-scoped and may only be offered for its own rows.
export async function getUnreadCountsForClaims(
  claims: VerifiedClaims | null,
  organizationId?: string,
): Promise<UnreadCounts> {
  if (!claims) {
    return { total: 0, organization: 0 };
  }

  const rows = await withUserTransaction(claims, (tx) =>
    tx.execute<{ total: number; organization: number }>(
      sql`select count(*)::int as total,
                 count(*) filter (
                   where organization_id = ${organizationId ?? null}::uuid
                 )::int as organization
            from public.notifications
           where read_at is null`,
      "objects",
    ),
  );
  return rows[0] ?? { total: 0, organization: 0 };
}

export async function getUnreadCounts(
  organizationId?: string,
): Promise<UnreadCounts> {
  return getUnreadCountsForClaims(await getVerifiedClaims(), organizationId);
}

export async function getUnreadCount(): Promise<number> {
  return (await getUnreadCounts()).total;
}

export async function getUnreadCountForClaims(
  claims: VerifiedClaims | null,
): Promise<number> {
  return (await getUnreadCountsForClaims(claims)).total;
}
