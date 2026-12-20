import { describe, expect, it } from "vitest";
import {
  announcementFor,
  countAfterMarkAll,
  decideNotificationRefresh,
  isCurrentNotificationRequest,
  organizationCountAfterMarkOne,
  unreadCountsFromPage,
  type NotificationRefreshState,
} from "@/features/notifications/components/notification-refresh-state";

const row = (
  id: string,
  title = `Alert ${id}`,
  readAt: string | null = null,
) => ({
  id,
  title,
  readAt,
});

const BASELINE: NotificationRefreshState = {
  knownIds: new Set(["old"]),
  previousUnread: 1,
};

describe("announcementFor", () => {
  it("prefixes the alert and appends a missing full stop", () => {
    expect(announcementFor("Printer is offline")).toBe(
      "New alert: Printer is offline.",
    );
  });

  it("keeps existing terminal punctuation", () => {
    expect(announcementFor("Printer is offline.")).toBe(
      "New alert: Printer is offline.",
    );
    expect(announcementFor("Down?")).toBe("New alert: Down?");
    expect(announcementFor("Urgent!")).toBe("New alert: Urgent!");
  });
});

describe("decideNotificationRefresh", () => {
  it("establishes the baseline silently on the first refresh", () => {
    const decision = decideNotificationRefresh(
      { knownIds: null, previousUnread: 0 },
      [row("a"), row("b")],
      2,
      false,
    );

    expect(decision.announcement).toBeNull();
    expect([...decision.knownIds]).toEqual(["a", "b"]);
    expect(decision.previousUnread).toBe(2);
  });

  it("announces the newest unread row when the baseline count grew", () => {
    const decision = decideNotificationRefresh(
      { knownIds: null, previousUnread: 2 },
      [
        row("read", "Already read", "2026-12-18T09:00:00.000Z"),
        row("new", "New reply"),
      ],
      3,
    );

    expect(decision.announcement).toBe("New alert: New reply.");
  });

  it("stays silent at baseline when the count did not grow", () => {
    const decision = decideNotificationRefresh(
      { knownIds: null, previousUnread: 2 },
      [row("a"), row("b")],
      2,
    );

    expect(decision.announcement).toBeNull();
  });

  it("stays silent at baseline when the count grew but no row is unread", () => {
    const decision = decideNotificationRefresh(
      { knownIds: null, previousUnread: 2 },
      [row("a", "A", "2026-12-18T09:00:00.000Z")],
      3,
    );

    expect(decision.announcement).toBeNull();
  });

  it("does not announce when asked to stay silent, but still remembers", () => {
    const decision = decideNotificationRefresh(
      { knownIds: null, previousUnread: 0 },
      [row("a")],
      1,
      false,
    );

    expect(decision.announcement).toBeNull();
    expect([...decision.knownIds]).toEqual(["a"]);
    expect(decision.previousUnread).toBe(1);
  });

  it("announces the first row that was not known after the baseline", () => {
    const decision = decideNotificationRefresh(
      BASELINE,
      [row("old", "Old"), row("fresh-1", "First"), row("fresh-2", "Second")],
      3,
    );

    expect(decision.announcement).toBe("New alert: First.");
  });

  it("announces a fresh row even when the unread total did not grow", () => {
    const decision = decideNotificationRefresh(
      BASELINE,
      [row("fresh", "Replaced")],
      1,
    );

    expect(decision.announcement).toBe("New alert: Replaced.");
  });

  it("stays silent when every row is already known", () => {
    const decision = decideNotificationRefresh(
      BASELINE,
      [row("old", "Old")],
      5,
    );

    expect(decision.announcement).toBeNull();
  });

  it("re-announces a repeated title through the same sentence", () => {
    const first = decideNotificationRefresh(
      BASELINE,
      [row("fresh-1", "Printer is offline")],
      2,
    );
    const second = decideNotificationRefresh(
      first,
      [
        row("fresh-1", "Printer is offline"),
        row("fresh-2", "Printer is offline"),
      ],
      3,
    );

    expect(first.announcement).toBe("New alert: Printer is offline.");
    // The identical sentence is still returned; the scheduler clears the live
    // region first so assistive technology sees a new insertion.
    expect(second.announcement).toBe(first.announcement);
  });

  it("keeps ids that dropped out of the capped page known", () => {
    const first = decideNotificationRefresh(BASELINE, [row("fresh")], 2);
    // The next page no longer contains "fresh", but it must not re-announce.
    const second = decideNotificationRefresh(first, [row("old")], 1);
    const third = decideNotificationRefresh(second, [row("fresh")], 2);

    expect(second.announcement).toBeNull();
    expect(third.announcement).toBeNull();
  });

  it("turns an empty first page into a real baseline, not another first load", () => {
    const baseline = decideNotificationRefresh(
      { knownIds: null, previousUnread: 0 },
      [],
      0,
    );
    const next = decideNotificationRefresh(baseline, [row("a")], 0);

    expect([...baseline.knownIds]).toEqual([]);
    expect(next.announcement).toBe("New alert: Alert a.");
  });
});

describe("countAfterMarkAll", () => {
  it("subtracts exactly what the action changed", () => {
    expect(countAfterMarkAll(5, 3)).toBe(2);
  });

  it("never goes below zero", () => {
    expect(countAfterMarkAll(2, 5)).toBe(0);
    expect(countAfterMarkAll(0, 1)).toBe(0);
  });

  it("leaves the count alone when nothing changed", () => {
    expect(countAfterMarkAll(4, 0)).toBe(4);
  });
});

describe("organizationCountAfterMarkOne", () => {
  it("decrements the organisation count for a row in the organisation in scope", () => {
    expect(organizationCountAfterMarkOne(3, "org-a", "org-a")).toBe(2);
  });

  it("leaves the organisation count alone for another organisation's row", () => {
    expect(organizationCountAfterMarkOne(3, "org-b", "org-a")).toBe(3);
  });

  it("leaves the organisation count alone when no organisation is in scope", () => {
    expect(organizationCountAfterMarkOne(3, "org-a")).toBe(3);
  });

  it("never goes below zero", () => {
    expect(organizationCountAfterMarkOne(0, "org-a", "org-a")).toBe(0);
  });
});

describe("isCurrentNotificationRequest", () => {
  it("accepts only the newest request's response", () => {
    expect(isCurrentNotificationRequest(4, 4)).toBe(true);
    expect(isCurrentNotificationRequest(3, 4)).toBe(false);
    expect(isCurrentNotificationRequest(5, 4)).toBe(false);
  });
});

describe("unreadCountsFromPage", () => {
  const page = (organizationId: string, readAt: string | null) => ({
    organizationId,
    readAt,
  });

  it("counts unread rows globally and in the current organisation", () => {
    expect(
      unreadCountsFromPage(
        [
          page("org-a", null),
          page("org-b", null),
          page("org-a", "2026-12-18T09:00:00.000Z"),
          page("org-a", null),
        ],
        "org-a",
      ),
    ).toEqual({ total: 3, organization: 2 });
  });

  it("reports zero organisation unread when no organisation is in scope", () => {
    expect(
      unreadCountsFromPage([page("org-a", null), page("org-a", null)]),
    ).toEqual({ total: 2, organization: 0 });
  });

  it("returns zeros for an empty page", () => {
    expect(unreadCountsFromPage([], "org-a")).toEqual({
      total: 0,
      organization: 0,
    });
  });
});
