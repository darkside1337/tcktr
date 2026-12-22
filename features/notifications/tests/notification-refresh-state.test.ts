import { describe, expect, it } from "vitest";
import {
  announcementFor,
  countAfterMarkAll,
  decideNotificationRefresh,
  isCurrentNotificationRequest,
  organizationCountAfterMarkOne,
  unreadCountsFromPage,
  type AnnounceableNotification,
  type NotificationRefreshState,
} from "@/features/notifications/components/notification-refresh-state";

const row = (
  id: string,
  readAt: string | null = null,
): AnnounceableNotification => ({
  id,
  type: "ticket.reply_public_staff",
  ticketNumber: 1,
  readAt,
});

// The title is resolved by the caller (the bell resolves it through the
// catalog); the decision only cares about the sentence it announces.
const titleOf = (notification: AnnounceableNotification) =>
  `Alert ${notification.id}`;

const BASELINE: NotificationRefreshState = {
  knownIds: new Set(["old"]),
  previousUnread: 1,
};

describe("announcementFor", () => {
  it("selects the punctuated sentence when the title has no stop", () => {
    expect(announcementFor("Printer is offline")).toEqual({
      key: "live.newAlertWithStop",
      title: "Printer is offline",
    });
  });

  it("keeps existing terminal punctuation, including the Arabic question mark", () => {
    expect(announcementFor("Printer is offline.").key).toBe("live.newAlert");
    expect(announcementFor("Down?").key).toBe("live.newAlert");
    expect(announcementFor("Urgent!").key).toBe("live.newAlert");
    expect(announcementFor("هل انتهى؟").key).toBe("live.newAlert");
  });
});

describe("decideNotificationRefresh", () => {
  it("establishes the baseline silently on the first refresh", () => {
    const decision = decideNotificationRefresh(
      { knownIds: null, previousUnread: 0 },
      [row("a"), row("b")],
      2,
      titleOf,
      false,
    );

    expect(decision.announcement).toBeNull();
    expect([...decision.knownIds]).toEqual(["a", "b"]);
    expect(decision.previousUnread).toBe(2);
  });

  it("announces the newest unread row when the baseline count grew", () => {
    const decision = decideNotificationRefresh(
      { knownIds: null, previousUnread: 2 },
      [row("read", "2026-12-18T09:00:00.000Z"), row("new")],
      3,
      (notification) =>
        notification.id === "new" ? "New reply" : "Already read",
    );

    expect(decision.announcement).toEqual({
      key: "live.newAlertWithStop",
      title: "New reply",
    });
  });

  it("stays silent at baseline when the count did not grow", () => {
    const decision = decideNotificationRefresh(
      { knownIds: null, previousUnread: 2 },
      [row("a"), row("b")],
      2,
      titleOf,
    );

    expect(decision.announcement).toBeNull();
  });

  it("stays silent at baseline when the count grew but no row is unread", () => {
    const decision = decideNotificationRefresh(
      { knownIds: null, previousUnread: 2 },
      [row("a", "2026-12-18T09:00:00.000Z")],
      3,
      titleOf,
    );

    expect(decision.announcement).toBeNull();
  });

  it("does not announce when asked to stay silent, but still remembers", () => {
    const decision = decideNotificationRefresh(
      { knownIds: null, previousUnread: 0 },
      [row("a")],
      1,
      titleOf,
      false,
    );

    expect(decision.announcement).toBeNull();
    expect([...decision.knownIds]).toEqual(["a"]);
    expect(decision.previousUnread).toBe(1);
  });

  it("announces the first row that was not known after the baseline", () => {
    const decision = decideNotificationRefresh(
      BASELINE,
      [row("old"), row("fresh-1"), row("fresh-2")],
      3,
      titleOf,
    );

    expect(decision.announcement).toEqual({
      key: "live.newAlertWithStop",
      title: "Alert fresh-1",
    });
  });

  it("announces a fresh row even when the unread total did not grow", () => {
    const decision = decideNotificationRefresh(
      BASELINE,
      [row("fresh")],
      1,
      titleOf,
    );

    expect(decision.announcement).toEqual({
      key: "live.newAlertWithStop",
      title: "Alert fresh",
    });
  });

  it("stays silent when every row is already known", () => {
    const decision = decideNotificationRefresh(
      BASELINE,
      [row("old")],
      5,
      titleOf,
    );

    expect(decision.announcement).toBeNull();
  });

  it("re-announces a repeated title through the same sentence", () => {
    const repeated = () => "Printer is offline";
    const first = decideNotificationRefresh(
      BASELINE,
      [row("fresh-1")],
      2,
      repeated,
    );
    const second = decideNotificationRefresh(
      first,
      [row("fresh-1"), row("fresh-2")],
      3,
      repeated,
    );

    expect(first.announcement).toEqual({
      key: "live.newAlertWithStop",
      title: "Printer is offline",
    });
    // The identical sentence is still returned; the scheduler clears the live
    // region first so assistive technology sees a new insertion.
    expect(second.announcement).toEqual(first.announcement);
  });

  it("keeps ids that dropped out of the capped page known", () => {
    const first = decideNotificationRefresh(
      BASELINE,
      [row("fresh")],
      2,
      titleOf,
    );
    // The next page no longer contains "fresh", but it must not re-announce.
    const second = decideNotificationRefresh(first, [row("old")], 1, titleOf);
    const third = decideNotificationRefresh(second, [row("fresh")], 2, titleOf);

    expect(second.announcement).toBeNull();
    expect(third.announcement).toBeNull();
  });

  it("turns an empty first page into a real baseline, not another first load", () => {
    const baseline = decideNotificationRefresh(
      { knownIds: null, previousUnread: 0 },
      [],
      0,
      titleOf,
    );
    const next = decideNotificationRefresh(baseline, [row("a")], 0, titleOf);

    expect([...baseline.knownIds]).toEqual([]);
    expect(next.announcement).toEqual({
      key: "live.newAlertWithStop",
      title: "Alert a",
    });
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
