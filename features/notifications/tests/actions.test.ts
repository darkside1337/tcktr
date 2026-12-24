import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/server", () => ({
  requireUser: mocks.requireUser,
}));
vi.mock("@/features/notifications/mutations", () => ({
  markNotificationRead: mocks.markNotificationRead,
  markAllNotificationsRead: mocks.markAllNotificationsRead,
}));

import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/features/notifications/actions";

const user = {
  id: "b1000000-0000-4000-8000-000000000001",
  email: "agent@example.test",
};
const ORGANIZATION_ID = "b1100000-0000-4000-8000-000000000001";
const NOTIFICATION_ID = "b1200000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue(user);
  mocks.markNotificationRead.mockResolvedValue(true);
  mocks.markAllNotificationsRead.mockResolvedValue(1);
});

describe("markNotificationReadAction", () => {
  it("rejects a malformed id before requiring a session", async () => {
    expect(await markNotificationReadAction("not-a-uuid")).toEqual({
      status: "ok",
      changed: false,
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.markNotificationRead).not.toHaveBeenCalled();
  });

  it("returns the mutation's changed flag without revalidating the layout", async () => {
    // ADR-0026: the bell reconciles from its own RLS re-query, so a read mark
    // must not purge the whole client cache through `revalidatePath("/")`.
    expect(await markNotificationReadAction(NOTIFICATION_ID)).toEqual({
      status: "ok",
      changed: true,
    });
    expect(mocks.markNotificationRead).toHaveBeenCalledWith(NOTIFICATION_ID);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue(user);
    mocks.markNotificationRead.mockResolvedValue(false);

    expect(await markNotificationReadAction(NOTIFICATION_ID)).toEqual({
      status: "ok",
      changed: false,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("markAllNotificationsReadAction", () => {
  it("rejects a malformed organisation id before requiring a session", async () => {
    expect(await markAllNotificationsReadAction("not-a-uuid")).toEqual({
      status: "ok",
      marked: 0,
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.markAllNotificationsRead).not.toHaveBeenCalled();
  });

  it("returns the marked count without revalidating the layout", async () => {
    expect(await markAllNotificationsReadAction(ORGANIZATION_ID)).toEqual({
      status: "ok",
      marked: 1,
    });
    expect(mocks.markAllNotificationsRead).toHaveBeenCalledWith(
      ORGANIZATION_ID,
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue(user);
    mocks.markAllNotificationsRead.mockResolvedValue(0);

    expect(await markAllNotificationsReadAction(ORGANIZATION_ID)).toEqual({
      status: "ok",
      marked: 0,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("returns a serializable session-expired result for both mark actions", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());

    expect(await markNotificationReadAction(NOTIFICATION_ID)).toEqual({
      status: "unauthenticated",
    });
    expect(await markAllNotificationsReadAction(ORGANIZATION_ID)).toEqual({
      status: "unauthenticated",
    });
    expect(mocks.markNotificationRead).not.toHaveBeenCalled();
    expect(mocks.markAllNotificationsRead).not.toHaveBeenCalled();
  });
});
