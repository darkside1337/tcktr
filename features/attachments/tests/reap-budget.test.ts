import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  withUserTransaction: vi.fn(),
}));

vi.mock("@/lib/db/with-user-transaction", () => ({
  withUserTransaction: db.withUserTransaction,
}));

import { createCronMeter } from "@/lib/cron/meter";
import { reapAttachments } from "@/features/attachments/mutations";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("reapAttachments external-call metering", () => {
  it("meters the claim, delete and reclaim calls and stops at the budget", async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce([
        { storage_path: "a", size_bytes: 10 },
        { storage_path: "b", size_bytes: 10 },
      ])
      .mockResolvedValue([{ reclaimed: true }]);
    db.withUserTransaction.mockImplementation(
      async (
        _claims: unknown,
        fn: (tx: { execute: typeof execute }) => unknown,
      ) => fn({ execute }),
    );
    const deleteObject = vi.fn(async () => undefined);
    const meter = createCronMeter({
      job: "attachments",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 3,
      maxItems: 10,
    });

    const summary = await reapAttachments(
      { deleteObject },
      { limit: 2, maxBatches: 1, respectLock: false, meter },
    );

    expect(summary).toEqual({ attempted: 1, reclaimed: 1, failed: 0 });
    expect(deleteObject).toHaveBeenCalledTimes(1);
    expect(deleteObject).toHaveBeenCalledWith("a");
    expect(db.withUserTransaction).toHaveBeenCalledTimes(2);
    expect(meter.snapshot()).toMatchObject({
      stopReason: "external_calls",
      budget: { externalCalls: 3 },
    });
  });

  it("does not delete when the budget is exhausted by the claim", async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce([{ storage_path: "a", size_bytes: 10 }]);
    db.withUserTransaction.mockImplementation(
      async (
        _claims: unknown,
        fn: (tx: { execute: typeof execute }) => unknown,
      ) => fn({ execute }),
    );
    const deleteObject = vi.fn(async () => undefined);
    const meter = createCronMeter({
      job: "attachments",
      now: () => 0,
      deadlineAt: 100,
      maxExternalCalls: 1,
      maxItems: 10,
    });

    const summary = await reapAttachments(
      { deleteObject },
      { limit: 1, maxBatches: 1, respectLock: false, meter },
    );

    expect(summary).toEqual({ attempted: 0, reclaimed: 0, failed: 0 });
    expect(deleteObject).not.toHaveBeenCalled();
    expect(db.withUserTransaction).toHaveBeenCalledTimes(1);
    expect(meter.snapshot()).toMatchObject({
      stopReason: "external_calls",
      budget: { externalCalls: 1 },
    });
  });
});
