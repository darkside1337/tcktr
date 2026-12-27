import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  dispatchScheduledCron: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("vinext/server/fetch-handler", () => ({
  default: { fetch: vi.fn() },
}));
vi.mock("@/lib/cron/scheduled", () => ({
  dispatchScheduledCron: mocks.dispatchScheduledCron,
}));
vi.mock("@/lib/observability/logger", () => ({
  logError: mocks.logError,
}));

import worker from "@/worker/index";

const CONNECTION =
  "postgresql://tcktr_login:pw@hyperdrive.example.com:5432/postgres?sslmode=require";
const CRON_SECRET = "test-cron-secret";

const env = {
  HYPERDRIVE: { connectionString: CONNECTION },
  CRON_SECRET,
} as unknown as Env;

const controller = (cron: string) => ({ cron }) as ScheduledController;
const ctx = {} as ExecutionContext;

describe("worker scheduled handler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.logError.mockResolvedValue(undefined);
  });

  it("consumes and logs a non-ok cron response and then throws", async () => {
    let dispatchedResponse: Response | undefined;
    mocks.dispatchScheduledCron.mockImplementation(async () => {
      dispatchedResponse = new Response("failed body", { status: 503 });
      return dispatchedResponse;
    });

    await expect(
      worker.scheduled(controller("0 3 * * *"), env, ctx),
    ).rejects.toThrow(/Scheduled attachments cron returned 503/);

    expect(mocks.dispatchScheduledCron).toHaveBeenCalledWith(
      "attachments",
      expect.objectContaining({
        authorization: `Bearer ${CRON_SECRET}`,
      }),
    );
    expect(dispatchedResponse?.bodyUsed).toBe(true);
    expect(mocks.logError).toHaveBeenCalledWith(
      "worker.cron.failed",
      expect.any(Error),
      { route: "/api/cron/attachments" },
    );
  });

  it("resolves when the cron response is ok", async () => {
    mocks.dispatchScheduledCron.mockResolvedValue(
      new Response('{"ok":true}', { status: 200 }),
    );

    await expect(
      worker.scheduled(controller("0 3 * * *"), env, ctx),
    ).resolves.toBeUndefined();

    expect(mocks.logError).not.toHaveBeenCalled();
  });

  it("logs and returns for an unknown cron schedule", async () => {
    await expect(
      worker.scheduled(controller("1 2 3 4 5"), env, ctx),
    ).resolves.toBeUndefined();

    expect(mocks.dispatchScheduledCron).not.toHaveBeenCalled();
    expect(mocks.logError).toHaveBeenCalledWith(
      "worker.cron.unknown",
      expect.any(Error),
      { route: "/worker/scheduled" },
    );
  });
});
