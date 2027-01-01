import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ForbiddenError,
  UnauthenticatedError,
} from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireRealActionSession: vi.fn(),
  requireDemoActionSession: vi.fn(),
  assertDemoOrganizationId: vi.fn(),
  markNotificationReadForClaims: vi.fn(),
  markAllNotificationsReadForClaims: vi.fn(),
  getNotificationOrganizationIdForClaims: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/action-session", () => ({
  requireRealActionSession: mocks.requireRealActionSession,
  requireDemoActionSession: mocks.requireDemoActionSession,
  requireActionSession: (mode: "real" | "demo") =>
    mode === "demo"
      ? mocks.requireDemoActionSession()
      : mocks.requireRealActionSession(),
  assertDemoOrganizationId: mocks.assertDemoOrganizationId,
  assertDemoOrganizationSlug: () => {},
}));
vi.mock("@/features/notifications/mutations", () => ({
  markNotificationReadForClaims: mocks.markNotificationReadForClaims,
  markAllNotificationsReadForClaims: mocks.markAllNotificationsReadForClaims,
  getNotificationOrganizationIdForClaims:
    mocks.getNotificationOrganizationIdForClaims,
}));

import {
  demoMarkAllNotificationsReadAction,
  demoMarkNotificationReadAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/features/notifications/actions";

const user = {
  id: "b1000000-0000-4000-8000-000000000001",
  email: "agent@example.test",
};
const claims = { sub: user.id, claims: { sub: user.id } };
const ORGANIZATION_ID = "b1100000-0000-4000-8000-000000000001";
const NOTIFICATION_ID = "b1200000-0000-4000-8000-000000000001";
const realSession = { mode: "real" as const, claims };
const demoSession = {
  mode: "demo" as const,
  claims,
  assignmentId: "b1300000-0000-4000-8000-000000000001",
  organizationId: ORGANIZATION_ID,
  organizationSlug: "harbour-supply",
  persona: "owner" as const,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireRealActionSession.mockResolvedValue(realSession);
  mocks.requireDemoActionSession.mockResolvedValue(demoSession);
  mocks.assertDemoOrganizationId.mockImplementation(
    (_session: unknown, organizationId: string) => {
      if (organizationId !== ORGANIZATION_ID) throw new ForbiddenError();
    },
  );
  mocks.markNotificationReadForClaims.mockResolvedValue(true);
  mocks.markAllNotificationsReadForClaims.mockResolvedValue(1);
  mocks.getNotificationOrganizationIdForClaims.mockResolvedValue(
    ORGANIZATION_ID,
  );
});

describe("markNotificationReadAction", () => {
  it("rejects a malformed id before requiring a session", async () => {
    expect(await markNotificationReadAction("not-a-uuid")).toEqual({
      status: "ok",
      changed: false,
    });
    expect(mocks.requireRealActionSession).not.toHaveBeenCalled();
    expect(mocks.markNotificationReadForClaims).not.toHaveBeenCalled();
  });

  it("returns the mutation's changed flag without revalidating the layout", async () => {
    expect(await markNotificationReadAction(NOTIFICATION_ID)).toEqual({
      status: "ok",
      changed: true,
    });
    expect(mocks.markNotificationReadForClaims).toHaveBeenCalledWith(
      claims,
      NOTIFICATION_ID,
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mocks.requireRealActionSession.mockResolvedValue(realSession);
    mocks.markNotificationReadForClaims.mockResolvedValue(false);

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
    expect(mocks.requireRealActionSession).not.toHaveBeenCalled();
    expect(mocks.markAllNotificationsReadForClaims).not.toHaveBeenCalled();
  });

  it("returns the marked count without revalidating the layout", async () => {
    expect(await markAllNotificationsReadAction(ORGANIZATION_ID)).toEqual({
      status: "ok",
      marked: 1,
    });
    expect(mocks.markAllNotificationsReadForClaims).toHaveBeenCalledWith(
      claims,
      ORGANIZATION_ID,
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mocks.requireRealActionSession.mockResolvedValue(realSession);
    mocks.markAllNotificationsReadForClaims.mockResolvedValue(0);

    expect(await markAllNotificationsReadAction(ORGANIZATION_ID)).toEqual({
      status: "ok",
      marked: 0,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("returns a serializable session-expired result for both mark actions", async () => {
    mocks.requireRealActionSession.mockRejectedValue(
      new UnauthenticatedError(),
    );

    expect(await markNotificationReadAction(NOTIFICATION_ID)).toEqual({
      status: "unauthenticated",
    });
    expect(await markAllNotificationsReadAction(ORGANIZATION_ID)).toEqual({
      status: "unauthenticated",
    });
    expect(mocks.markNotificationReadForClaims).not.toHaveBeenCalled();
    expect(mocks.markAllNotificationsReadForClaims).not.toHaveBeenCalled();
  });

  it("returns forbidden when a demo identity or tampered organisation is rejected", async () => {
    mocks.requireRealActionSession.mockRejectedValue(new ForbiddenError());
    expect(await markNotificationReadAction(NOTIFICATION_ID)).toEqual({
      status: "forbidden",
    });

    mocks.requireDemoActionSession.mockResolvedValue(demoSession);
    expect(
      await demoMarkAllNotificationsReadAction(
        "b1400000-0000-4000-8000-000000000001",
      ),
    ).toEqual({ status: "forbidden" });
    expect(mocks.markAllNotificationsReadForClaims).not.toHaveBeenCalled();
  });

  it("uses the demo-named session and fixed assignment organisation for demo actions", async () => {
    expect(await demoMarkNotificationReadAction(NOTIFICATION_ID)).toEqual({
      status: "ok",
      changed: true,
    });
    expect(mocks.requireDemoActionSession).toHaveBeenCalled();
    expect(mocks.getNotificationOrganizationIdForClaims).toHaveBeenCalledWith(
      claims,
      NOTIFICATION_ID,
    );
    expect(mocks.markNotificationReadForClaims).toHaveBeenCalledWith(
      claims,
      NOTIFICATION_ID,
    );

    expect(await demoMarkAllNotificationsReadAction(ORGANIZATION_ID)).toEqual({
      status: "ok",
      marked: 1,
    });
    expect(mocks.assertDemoOrganizationId).toHaveBeenCalledWith(
      demoSession,
      ORGANIZATION_ID,
    );
  });

  it("rejects demo mark-one for a foreign or invisible notification id", async () => {
    const FOREIGN_ORG_ID = "b1100000-0000-4000-8000-000000000099";
    for (const organizationId of [FOREIGN_ORG_ID, null]) {
      mocks.getNotificationOrganizationIdForClaims.mockResolvedValueOnce(
        organizationId,
      );
      expect(await demoMarkNotificationReadAction(NOTIFICATION_ID)).toEqual({
        status: "forbidden",
      });
    }
    expect(mocks.markNotificationReadForClaims).not.toHaveBeenCalled();
  });

  it("keeps real notification mark-one unchanged without a demo ownership lookup", async () => {
    expect(await markNotificationReadAction(NOTIFICATION_ID)).toEqual({
      status: "ok",
      changed: true,
    });
    expect(mocks.getNotificationOrganizationIdForClaims).not.toHaveBeenCalled();
  });
});
