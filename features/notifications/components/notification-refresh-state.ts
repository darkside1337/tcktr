// Browser-safe decision logic for the notification bell's refresh: what one
// completed re-query announces, what it remembers, and how mark-all adjusts the
// optimistic counts. Kept away from React and Supabase so it is directly
// testable; use-notifications.ts owns the effects and server actions.

export type AnnounceableNotification = {
  id: string;
  type: string;
  ticketNumber: number | null;
  readAt: string | null;
};

export type NotificationRefreshState = {
  // null until the first successful query. The baseline itself is never
  // announced; only rows that appear after it are.
  knownIds: ReadonlySet<string> | null;
  previousUnread: number;
};

// The live region's sentence as data: the bell resolves the key through the
// Notifications catalog. Two keys keep the terminal stop in the catalog
// instead of appending English punctuation in code.
export type AnnouncementKey = "live.newAlert" | "live.newAlertWithStop";

export type Announcement = {
  key: AnnouncementKey;
  title: string;
};

export type NotificationRefreshDecision = {
  // null means say nothing.
  announcement: Announcement | null;
  knownIds: Set<string>;
  previousUnread: number;
};

// A one-line sentence for the live region. The scheduler clears the region
// before writing, so an identical repeat is still a new insertion.
export function announcementFor(title: string): Announcement {
  return {
    key: /[.!?؟]$/.test(title) ? "live.newAlert" : "live.newAlertWithStop",
    title,
  };
}

// Decides what a completed refresh announces and what it remembers. With no
// baseline only a count that grew can prove an arrival; afterwards any row not
// seen before is fresh, whether or not the total grew (a capped page can swap
// rows one for one). Ids are accumulated, never replaced: a row that drops out
// of the capped page must not be announced again when it scrolls back in.
// `titleOf` resolves the localized title; the decision never holds English.
export function decideNotificationRefresh(
  state: NotificationRefreshState,
  rows: readonly AnnounceableNotification[],
  unreadTotal: number,
  titleOf: (notification: AnnounceableNotification) => string,
  announce = true,
): NotificationRefreshDecision {
  let announcement: Announcement | null = null;

  if (announce) {
    if (state.knownIds === null) {
      const grew = unreadTotal > state.previousUnread;
      const newestUnread = rows.find((row) => row.readAt === null);
      if (grew && newestUnread) {
        announcement = announcementFor(titleOf(newestUnread));
      }
    } else {
      const fresh = rows.filter((row) => !state.knownIds?.has(row.id));
      if (fresh.length > 0) {
        announcement = announcementFor(titleOf(fresh[0]));
      }
    }
  }

  return {
    announcement,
    knownIds: new Set([
      ...(state.knownIds ?? []),
      ...rows.map((row) => row.id),
    ]),
    previousUnread: unreadTotal,
  };
}

// Mark-all is organisation-scoped while the total is user-global: subtract
// exactly what the action changed from each, never below zero, then let the
// re-query settle the authoritative numbers.
export function countAfterMarkAll(count: number, marked: number): number {
  return Math.max(0, count - marked);
}

// A single mark-read always lowers the user-global total by one, but the
// organisation share only when the row belongs to the organisation in scope:
// mark-all is organisation-scoped and must not be offered for another
// organisation's unread rows.
export function organizationCountAfterMarkOne(
  organizationCount: number,
  rowOrganizationId: string,
  organizationId?: string,
): number {
  return organizationId !== undefined && rowOrganizationId === organizationId
    ? Math.max(0, organizationCount - 1)
    : organizationCount;
}

// The newest response wins: a slow earlier query (success or error) can never
// overwrite a later one.
export function isCurrentNotificationRequest(
  request: number,
  latestRequest: number,
): boolean {
  return request === latestRequest;
}

export type NotificationCountRow = {
  organizationId: string;
  readAt: string | null;
};

// A short newest page contains every visible row, so its unread counts are
// exact without a second server action. A full page may omit older rows and
// must still ask the count query.
export function unreadCountsFromPage(
  rows: readonly NotificationCountRow[],
  organizationId?: string,
): { total: number; organization: number } {
  let total = 0;
  let organization = 0;
  for (const row of rows) {
    if (row.readAt !== null) continue;
    total += 1;
    if (organizationId !== undefined && row.organizationId === organizationId) {
      organization += 1;
    }
  }
  return { total, organization };
}
