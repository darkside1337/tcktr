import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchNotifications,
  fetchUnreadCounts,
  notificationsCountsUrl,
  notificationsListUrl,
} from "@/features/notifications/client-reads";

const NOTIFICATION_ID = "b1200000-0000-4000-8000-000000000001";
const ORGANIZATION_ID = "b1100000-0000-4000-8000-000000000001";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("notification client reads", () => {
  it("builds the list URL with the keyset cursor", () => {
    expect(
      notificationsListUrl({
        limit: 20,
        before: {
          createdAt: "2026-12-16T10:00:00.000000Z",
          id: NOTIFICATION_ID,
        },
      }),
    ).toBe(
      `/api/notifications?resource=list&limit=20&beforeCreatedAt=2026-12-16T10%3A00%3A00.000000Z&beforeId=${NOTIFICATION_ID}`,
    );
  });

  it("builds the counts URL with and without an organisation", () => {
    expect(notificationsCountsUrl(ORGANIZATION_ID)).toBe(
      `/api/notifications?resource=counts&organizationId=${ORGANIZATION_ID}`,
    );
    expect(notificationsCountsUrl()).toBe("/api/notifications?resource=counts");
  });

  it("fetches no-store with the caller's cookies and signal", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ total: 2, organization: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();

    await expect(
      fetchUnreadCounts(ORGANIZATION_ID, controller.signal),
    ).resolves.toEqual({ total: 2, organization: 1 });
    expect(fetchMock).toHaveBeenCalledWith(
      notificationsCountsUrl(ORGANIZATION_ID),
      {
        cache: "no-store",
        credentials: "same-origin",
        signal: controller.signal,
      },
    );
  });

  it("returns the list body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse([{ id: NOTIFICATION_ID }])),
    );

    await expect(fetchNotifications({ limit: 30 })).resolves.toEqual([
      { id: NOTIFICATION_ID },
    ]);
  });

  it("throws on a non-OK response so the panel can show its error state", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(jsonResponse({ error: "unauthenticated" }, 401)),
    );

    await expect(fetchNotifications({ limit: 30 })).rejects.toThrow(
      "Notification read failed (401)",
    );
  });
});
