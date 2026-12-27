import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  runAttachmentCleanup: vi.fn(),
  runDemoSweep: vi.fn(),
}));

vi.mock("@/features/attachments/maintenance", () => ({
  runAttachmentCleanup: mocks.runAttachmentCleanup,
}));
vi.mock("@/features/demo/server/purge", () => ({
  runDemoSweep: mocks.runDemoSweep,
}));

import { createCronMeter, dispatchScheduledCron } from "@/lib/cron/scheduled";

const originalSecret = process.env.CRON_SECRET;

const attachmentSummary = {
  reaped: { attempted: 1, reclaimed: 1, failed: 0 },
  objectsScanned: 2,
  orphansRemoved: 1,
  orphanDeleteFailed: 0,
  completed: true,
  deadlineReached: false,
  metrics: { job: "attachments" },
};
const demosSummary = { reaped: 1, due: 1, purged: 1, failed: 0 };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.CRON_SECRET = "test-cron-secret";
  mocks.runAttachmentCleanup.mockResolvedValue(attachmentSummary);
  mocks.runDemoSweep.mockResolvedValue(demosSummary);
});

afterEach(() => {
  vi.restoreAllMocks();
  if (originalSecret === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = originalSecret;
  }
});

function request(authorization?: string) {
  return new Request("http://localhost/api/cron/attachments", {
    headers: authorization ? { authorization } : {},
  });
}

describe("dispatchScheduledCron", () => {
  it("exports createCronMeter from the scheduled facade", () => {
    expect(typeof createCronMeter).toBe("function");
  });

  it("fails closed on missing, wrong or unconfigured CRON_SECRET with blank 401", async () => {
    for (const authorization of [undefined, "Bearer wrong"]) {
      const response = await dispatchScheduledCron("attachments", {
        request: request(authorization),
      });
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.text()).toBe("");
      expect(response.metrics).toBeNull();
    }

    delete process.env.CRON_SECRET;
    const unconfigured = await dispatchScheduledCron("demo", {
      request: request("Bearer test-cron-secret"),
    });
    expect(unconfigured.status).toBe(401);
    expect(await unconfigured.text()).toBe("");
    expect(mocks.runAttachmentCleanup).not.toHaveBeenCalled();
    expect(mocks.runDemoSweep).not.toHaveBeenCalled();
  });

  it("runs attachment cleanup with a bounded meter and returns the unchanged summary", async () => {
    const response = await dispatchScheduledCron("attachments", {
      request: request("Bearer test-cron-secret"),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const { metrics: _metrics, ...legacySummary } = attachmentSummary;
    expect(await response.json()).toEqual(legacySummary);
    expect(mocks.runAttachmentCleanup).toHaveBeenCalledTimes(1);
    const [, options] = mocks.runAttachmentCleanup.mock.calls[0]!;
    expect(options.meter.snapshot().budget).toMatchObject({
      wallMs: 50_000,
      maxExternalCalls: 45,
      maxItems: 5_000,
    });
    expect(response.metrics).toMatchObject({
      job: "attachments",
      processed: 0,
      remaining: null,
      remainingKnown: false,
      budget: { maxExternalCalls: 45, maxItems: 5_000 },
    });
  });

  it("runs the demo sweep with a meter and preserves count-only response keys", async () => {
    const response = await dispatchScheduledCron("demo", {
      request: request("Bearer test-cron-secret"),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual([
      "due",
      "failed",
      "purged",
      "reaped",
    ]);
    expect(body).toEqual(demosSummary);
    const [options] = mocks.runDemoSweep.mock.calls[0]!;
    expect(options.meter.snapshot().job).toBe("demo");
    expect(response.metrics).toMatchObject({
      job: "demo",
      budget: { wallMs: 25_000, maxExternalCalls: 45, maxItems: 25 },
    });
  });

  it("keeps default external-call budgets below the Free-plan subrequest limit", async () => {
    const { ATTACHMENT_CRON_BUDGET, DEMO_CRON_BUDGET } =
      await import("@/lib/cron/scheduled");
    expect(ATTACHMENT_CRON_BUDGET.maxExternalCalls).toBeLessThanOrEqual(45);
    expect(DEMO_CRON_BUDGET.maxExternalCalls).toBeLessThanOrEqual(45);
  });

  it("accepts an explicit authorization and env secret without a Request", async () => {
    const response = await dispatchScheduledCron("demo", {
      authorization: "Bearer env-secret",
      env: { CRON_SECRET: "env-secret" },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(demosSummary);
    expect(mocks.runDemoSweep).toHaveBeenCalledTimes(1);
  });

  it("returns a generic no-store 500 and logs the failure without leaking secrets", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    mocks.runAttachmentCleanup.mockRejectedValue(
      new Error("storage down with Bearer test-cron-secret"),
    );

    const response = await dispatchScheduledCron("attachments", {
      request: request("Bearer test-cron-secret"),
    });

    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      error: "Attachment cleanup failed",
    });
    expect(response.metrics).toMatchObject({ job: "attachments" });
    const logged = JSON.stringify(consoleError.mock.calls);
    expect(logged).toContain("api.cron.attachments.failed");
    expect(logged).not.toContain("test-cron-secret");
    expect(logged).not.toContain("storage down");
  });

  it("fails closed for an unknown job without invoking either sweep", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const response = await dispatchScheduledCron("other" as "demo", {
      request: request("Bearer test-cron-secret"),
    });
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "Cron job failed" });
    expect(mocks.runAttachmentCleanup).not.toHaveBeenCalled();
    expect(mocks.runDemoSweep).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalled();
  });

  it("passes caller budget overrides through to the sweep meter", async () => {
    let time = 100;
    const response = await dispatchScheduledCron("demo", {
      request: request("Bearer test-cron-secret"),
      now: () => time,
      deadlineAt: 150,
      maxExternalCalls: 3,
      maxItems: 2,
    });

    expect(response.status).toBe(200);
    const [options] = mocks.runDemoSweep.mock.calls[0]!;
    const snapshot = options.meter.snapshot();
    expect(snapshot.deadlineAt).toBe(150);
    expect(snapshot.budget.maxExternalCalls).toBe(3);
    expect(snapshot.budget.maxItems).toBe(2);
    time = 200;
    expect(snapshot.budget.deadlineReached).toBe(false);
  });
});
