import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  listNotifications: vi.fn(),
  getUnreadCounts: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/server", () => ({
  requireUser: mocks.requireUser,
}));
vi.mock("@/features/notifications/queries", () => ({
  listNotifications: mocks.listNotifications,
  getUnreadCounts: mocks.getUnreadCounts,
}));
vi.mock("@/features/notifications/mutations", () => ({
  markNotificationRead: mocks.markNotificationRead,
  markAllNotificationsRead: mocks.markAllNotificationsRead,
}));

import {
  getUnreadCountsAction,
  listNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/features/notifications/actions";

const user = {
  id: "b1000000-0000-4000-8000-000000000001",
  email: "agent@example.test",
};
const ORGANIZATION_ID = "b1100000-0000-4000-8000-000000000001";
const NOTIFICATION_ID = "b1200000-0000-4000-8000-000000000001";
const SESSION_EXPIRED_NOTICE =
  "Your session has expired. Sign in again and try again.";

const dto = {
  id: NOTIFICATION_ID,
  type: "ticket.assigned",
  title: "You were assigned TCK-7",
  organizationId: "b1100000-0000-4000-8000-000000000001",
  organizationName: "Northwind",
  ticketNumber: 7,
  href: "/o/northwind/tickets/7",
  createdAt: "2026-12-16T10:00:00.000Z",
  cursorCreatedAt: "2026-12-16T10:00:00.000000Z",
  readAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue(user);
  mocks.listNotifications.mockResolvedValue([dto]);
  mocks.markNotificationRead.mockResolvedValue(true);
  mocks.markAllNotificationsRead.mockResolvedValue(1);
});

describe("listNotificationsAction", () => {
  it("rejects invalid input before requiring a session", async () => {
    const invalid = [
      { limit: 0 },
      { limit: -1 },
      { limit: 1.5 },
      { limit: "10" },
      {
        limit: 10,
        before: { createdAt: "not-a-date", id: "not-a-uuid" },
      },
    ];

    for (const input of invalid) {
      expect(await listNotificationsAction(input as never)).toEqual([]);
    }
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.listNotifications).not.toHaveBeenCalled();
  });

  it("lists with the parsed cursor after requiring a session", async () => {
    const cursor = {
      createdAt: "2026-12-16T10:00:00.000Z",
      id: "b1300000-0000-4000-8000-000000000001",
    };

    expect(
      await listNotificationsAction({ limit: 20, before: cursor }),
    ).toEqual([dto]);
    expect(mocks.requireUser).toHaveBeenCalledTimes(1);
    expect(mocks.listNotifications).toHaveBeenCalledWith({
      limit: 20,
      before: cursor,
    });
  });

  it("surfaces the session notice when the session has expired", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());

    await expect(listNotificationsAction({ limit: 20 })).rejects.toThrow(
      SESSION_EXPIRED_NOTICE,
    );
    expect(mocks.listNotifications).not.toHaveBeenCalled();
  });
});

describe("getUnreadCountsAction", () => {
  it("returns the caller's global total and current-organisation total from one session", async () => {
    mocks.getUnreadCounts.mockResolvedValue({ total: 31, organization: 4 });

    expect(await getUnreadCountsAction(ORGANIZATION_ID)).toEqual({
      total: 31,
      organization: 4,
    });
    expect(mocks.requireUser).toHaveBeenCalledTimes(1);
    expect(mocks.getUnreadCounts).toHaveBeenCalledWith(ORGANIZATION_ID);
  });

  it("keeps the global total when no organisation is in scope", async () => {
    mocks.getUnreadCounts.mockResolvedValue({ total: 7, organization: 0 });

    expect(await getUnreadCountsAction()).toEqual({
      total: 7,
      organization: 0,
    });
    expect(mocks.getUnreadCounts).toHaveBeenCalledWith(undefined);
  });

  it("rejects a malformed organisation id before requiring a session", async () => {
    expect(await getUnreadCountsAction("not-a-uuid")).toEqual({
      total: 0,
      organization: 0,
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.getUnreadCounts).not.toHaveBeenCalled();
  });

  it("surfaces the session notice when the session has expired", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());

    await expect(getUnreadCountsAction(ORGANIZATION_ID)).rejects.toThrow(
      SESSION_EXPIRED_NOTICE,
    );
    expect(mocks.getUnreadCounts).not.toHaveBeenCalled();
  });
});

describe("markNotificationReadAction", () => {
  it("rejects a malformed id before requiring a session", async () => {
    expect(await markNotificationReadAction("not-a-uuid")).toBe(false);
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.markNotificationRead).not.toHaveBeenCalled();
  });

  it("revalidates the layout only when a row changed", async () => {
    expect(await markNotificationReadAction(NOTIFICATION_ID)).toBe(true);
    expect(mocks.markNotificationRead).toHaveBeenCalledWith(NOTIFICATION_ID);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");

    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue(user);
    mocks.markNotificationRead.mockResolvedValue(false);

    expect(await markNotificationReadAction(NOTIFICATION_ID)).toBe(false);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("markAllNotificationsReadAction", () => {
  it("rejects a malformed organisation id before requiring a session", async () => {
    expect(await markAllNotificationsReadAction("not-a-uuid")).toBe(0);
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.markAllNotificationsRead).not.toHaveBeenCalled();
  });

  it("marks the organisation's rows and revalidates only on change", async () => {
    expect(await markAllNotificationsReadAction(ORGANIZATION_ID)).toBe(1);
    expect(mocks.markAllNotificationsRead).toHaveBeenCalledWith(
      ORGANIZATION_ID,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");

    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue(user);
    mocks.markAllNotificationsRead.mockResolvedValue(0);

    expect(await markAllNotificationsReadAction(ORGANIZATION_ID)).toBe(0);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("surfaces the session notice for both mark actions", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());

    await expect(markNotificationReadAction(NOTIFICATION_ID)).rejects.toThrow(
      SESSION_EXPIRED_NOTICE,
    );
    await expect(
      markAllNotificationsReadAction(ORGANIZATION_ID),
    ).rejects.toThrow(SESSION_EXPIRED_NOTICE);
    expect(mocks.markNotificationRead).not.toHaveBeenCalled();
    expect(mocks.markAllNotificationsRead).not.toHaveBeenCalled();
  });
});
