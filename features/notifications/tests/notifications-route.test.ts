import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  listNotifications: vi.fn(),
  getUnreadCounts: vi.fn(),
}));

vi.mock("@/lib/auth/server", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/features/notifications/queries", () => ({
  listNotifications: mocks.listNotifications,
  getUnreadCounts: mocks.getUnreadCounts,
}));

import { GET } from "@/app/api/notifications/route";

const ORGANIZATION_ID = "b1100000-0000-4000-8000-000000000001";
const NOTIFICATION_ID = "b1200000-0000-4000-8000-000000000001";

const dto = {
  id: NOTIFICATION_ID,
  type: "ticket.assigned",
  organizationId: ORGANIZATION_ID,
  organizationName: "Northwind",
  ticketNumber: 7,
  href: "/o/northwind/tickets/7",
  createdAt: "2026-12-16T10:00:00.000Z",
  cursorCreatedAt: "2026-12-16T10:00:00.000000Z",
  readAt: null,
};

function get(search = ""): Promise<Response> {
  return GET(new Request(`http://localhost/api/notifications${search}`));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({
    id: ORGANIZATION_ID,
    email: "agent@example.test",
  });
  mocks.listNotifications.mockResolvedValue([dto]);
  mocks.getUnreadCounts.mockResolvedValue({ total: 3, organization: 1 });
});

describe("GET /api/notifications", () => {
  it("lists the newest page with the default limit", async () => {
    const response = await get();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([dto]);
    expect(mocks.listNotifications).toHaveBeenCalledWith({ limit: 30 });
  });

  it("passes a valid keyset cursor and limit through", async () => {
    const cursor = {
      createdAt: "2026-12-16T10:00:00.000000Z",
      id: NOTIFICATION_ID,
    };

    await get(
      `?resource=list&limit=20&beforeCreatedAt=${cursor.createdAt}&beforeId=${cursor.id}`,
    );

    expect(mocks.listNotifications).toHaveBeenCalledWith({
      limit: 20,
      before: cursor,
    });
  });

  it("returns the caller's global and organisation counts", async () => {
    const response = await get(
      `?resource=counts&organizationId=${ORGANIZATION_ID}`,
    );

    expect(await response.json()).toEqual({ total: 3, organization: 1 });
    expect(mocks.getUnreadCounts).toHaveBeenCalledWith(ORGANIZATION_ID);
  });

  it("keeps the global total when no organisation is in scope", async () => {
    await get("?resource=counts");
    expect(mocks.getUnreadCounts).toHaveBeenCalledWith(undefined);
  });

  it("rejects an unauthenticated caller before reading anything", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());

    const response = await get();

    expect(response.status).toBe(401);
    expect(mocks.listNotifications).not.toHaveBeenCalled();
    expect(mocks.getUnreadCounts).not.toHaveBeenCalled();
  });

  it("returns a generic no-store 500 when requireUser throws unexpectedly", async () => {
    mocks.requireUser.mockRejectedValue(new Error("auth backend unavailable"));

    const response = await get();

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "internal_error" });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    expect(mocks.listNotifications).not.toHaveBeenCalled();
    expect(mocks.getUnreadCounts).not.toHaveBeenCalled();
  });

  it("rejects a malformed limit, cursor, organisation or resource", async () => {
    for (const search of [
      "?limit=0",
      "?limit=not-a-number",
      "?beforeCreatedAt=2026-12-16T10:00:00.000Z",
      "?beforeId=not-a-uuid",
      "?beforeCreatedAt=not-a-date&beforeId=b1200000-0000-4000-8000-000000000001",
      `?resource=counts&organizationId=not-a-uuid`,
      "?resource=everything",
    ]) {
      const response = await get(search);
      expect(response.status, search).toBe(400);
    }
    expect(mocks.listNotifications).not.toHaveBeenCalled();
    expect(mocks.getUnreadCounts).not.toHaveBeenCalled();
  });

  it("rejects a limit above the server maximum without reading", async () => {
    for (const search of ["?limit=101", "?limit=100000000"]) {
      const response = await get(search);
      expect(response.status, search).toBe(400);
    }
    expect(mocks.listNotifications).not.toHaveBeenCalled();
    expect(mocks.getUnreadCounts).not.toHaveBeenCalled();
  });

  it("passes the boundary limit through", async () => {
    const response = await get("?limit=100");

    expect(response.status).toBe(200);
    expect(mocks.listNotifications).toHaveBeenCalledWith({ limit: 100 });
  });

  it("returns a generic no-store 500 when a post-auth read throws unexpectedly", async () => {
    mocks.listNotifications.mockRejectedValue(new Error("db unavailable"));

    const response = await get();

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "internal_error" });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
  });

  it("marks every response no-store", async () => {
    const ok = await get();
    expect(ok.headers.get("cache-control")).toContain("no-store");
    expect(ok.headers.get("pragma")).toBe("no-cache");

    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());
    const denied = await get();
    expect(denied.headers.get("cache-control")).toContain("no-store");
  });
});
