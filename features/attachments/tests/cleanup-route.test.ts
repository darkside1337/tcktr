import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  runAttachmentCleanup: vi.fn(),
}));

vi.mock("@/features/attachments/maintenance", () => ({
  runAttachmentCleanup: mocks.runAttachmentCleanup,
}));

import { GET, dynamic, maxDuration } from "@/app/api/cron/attachments/route";

const summary = {
  reaped: { attempted: 1, reclaimed: 1, failed: 0 },
  objectsScanned: 2,
  orphansRemoved: 1,
  orphanDeleteFailed: 0,
};

const originalSecret = process.env.CRON_SECRET;

function request(authorization?: string) {
  return new Request("http://localhost/api/cron/attachments", {
    headers: authorization ? { authorization } : {},
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.CRON_SECRET = "test-cron-secret";
  mocks.runAttachmentCleanup.mockResolvedValue(summary);
});

afterEach(() => {
  if (originalSecret === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = originalSecret;
  }
});

describe("attachment cleanup cron Route Handler", () => {
  it("rejects missing or wrong authorization with 401 and no-store", async () => {
    for (const authorization of [undefined, "Bearer wrong"]) {
      const response = await GET(request(authorization));
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(await response.text()).toBe("");
    }
    expect(mocks.runAttachmentCleanup).not.toHaveBeenCalled();
  });

  it("requires CRON_SECRET to be configured", async () => {
    delete process.env.CRON_SECRET;
    const response = await GET(request("Bearer test-cron-secret"));
    expect(response.status).toBe(401);
    expect(mocks.runAttachmentCleanup).not.toHaveBeenCalled();
  });

  it("runs cleanup with the bearer secret and returns the summary", async () => {
    const response = await GET(request("Bearer test-cron-secret"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual(summary);
    expect(mocks.runAttachmentCleanup).toHaveBeenCalledTimes(1);
  });

  it("returns 500 no-store when cleanup fails", async () => {
    mocks.runAttachmentCleanup.mockRejectedValue(new Error("storage down"));
    const response = await GET(request("Bearer test-cron-secret"));
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({
      error: "Attachment cleanup failed",
    });
  });

  it("exports a force-dynamic route with a bounded maxDuration", () => {
    expect(dynamic).toBe("force-dynamic");
    expect(maxDuration).toBe(60);
  });
});
