import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  requireRealSession: vi.fn(),
  listNotificationsForClaims: vi.fn(),
  getUnreadCountsForClaims: vi.fn(),
  runAttachmentCleanup: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: mocks.headers,
}));
vi.mock("@/lib/auth/server", () => ({
  requireRealSession: mocks.requireRealSession,
}));
vi.mock("@/features/notifications/queries", () => ({
  listNotificationsForClaims: mocks.listNotificationsForClaims,
  getUnreadCountsForClaims: mocks.getUnreadCountsForClaims,
}));
vi.mock("@/features/attachments/maintenance", () => ({
  runAttachmentCleanup: mocks.runAttachmentCleanup,
}));

import { GET as notificationsGET } from "@/app/api/notifications/route";
import { GET as cleanupGET } from "@/app/api/cron/attachments/route";

const originalSecret = process.env.CRON_SECRET;

function loggedRecord(errorSpy: {
  mock: { calls: unknown[][] };
}): Record<string, unknown> {
  expect(errorSpy).toHaveBeenCalledTimes(1);
  const raw = errorSpy.mock.calls[0][0];
  expect(typeof raw).toBe("string");
  expect(raw).not.toContain("\n");
  return JSON.parse(raw as string);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.headers.mockResolvedValue(new Headers({ "x-request-id": "req-500" }));
  mocks.requireRealSession.mockResolvedValue({
    status: "real",
    claims: { sub: "user-1", claims: {} },
    identity: { status: "real" },
    source: "real",
  });
  process.env.CRON_SECRET = "test-cron-secret";
});

afterEach(() => {
  vi.restoreAllMocks();
  if (originalSecret === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = originalSecret;
  }
});

describe("route error logging", () => {
  it("logs a structured event with requestId when the notifications route returns 500", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    mocks.listNotificationsForClaims.mockRejectedValue(
      new Error("db unavailable for person@example.test"),
    );

    const response = await notificationsGET(
      new Request("http://localhost/api/notifications"),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "internal_error" });
    const record = loggedRecord(errorSpy);
    expect(record).toMatchObject({
      level: "error",
      event: "api.notifications.failed",
      requestId: "req-500",
      errorName: "Error",
      route: "/api/notifications",
    });
    expect(JSON.stringify(record)).not.toContain("person@example.test");
    expect(JSON.stringify(record)).not.toContain("db unavailable");
  });

  it("does not log expected unauthenticated requests as errors", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    mocks.requireRealSession.mockRejectedValue(new UnauthenticatedError());

    const response = await notificationsGET(
      new Request("http://localhost/api/notifications"),
    );

    expect(response.status).toBe(401);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("logs a structured event with requestId when the cleanup cron route returns 500", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    mocks.runAttachmentCleanup.mockRejectedValue(new Error("storage down"));

    const response = await cleanupGET(
      new Request("http://localhost/api/cron/attachments", {
        headers: { authorization: "Bearer test-cron-secret" },
      }),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "Attachment cleanup failed",
    });
    const record = loggedRecord(errorSpy);
    expect(record).toMatchObject({
      level: "error",
      event: "api.cron.attachments.failed",
      requestId: "req-500",
      errorName: "Error",
      route: "/api/cron/attachments",
    });
    expect(JSON.stringify(record)).not.toContain("storage down");
    expect(JSON.stringify(record)).not.toContain("test-cron-secret");
  });
});
