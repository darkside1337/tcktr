import { describe, expect, it, vi } from "vitest";
import {
  waitForApplicationLock,
  type QueryExecutor,
} from "@/tests/support/attachments";

function stubExecutor(waitingSequence: boolean[]): QueryExecutor & {
  calls: number;
} {
  let index = 0;
  return {
    calls: 0,
    async query() {
      this.calls += 1;
      const waiting =
        waitingSequence[Math.min(index, waitingSequence.length - 1)];
      index += 1;
      return { rows: [{ waiting }] } as never;
    },
  };
}

describe("waitForApplicationLock", () => {
  it("rejects with an actionable timeout error when no waiter is observed", async () => {
    const monitor = stubExecutor([false]);

    await expect(
      waitForApplicationLock(monitor, "s08-race-loser", undefined, {
        maxAttempts: 3,
        pollIntervalMs: 0,
      }),
    ).rejects.toThrow(/s08-race-loser/);
    await expect(
      waitForApplicationLock(
        stubExecutor([false]),
        "s08-race-loser",
        undefined,
        {
          maxAttempts: 2,
          pollIntervalMs: 0,
        },
      ),
    ).rejects.toThrow(/lock/i);

    const error = await waitForApplicationLock(
      stubExecutor([false]),
      "s08-race-loser",
      undefined,
      { maxAttempts: 1, pollIntervalMs: 0 },
    ).then(
      () => null,
      (value: unknown) => value,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("s08-race-loser");
    expect((error as Error).message).toMatch(/lock/i);
  });

  it("returns without waiting when shouldStop is already true", async () => {
    const monitor = stubExecutor([false]);
    const shouldStop = vi.fn(() => true);

    await expect(
      waitForApplicationLock(monitor, "s08-race-loser", shouldStop, {
        maxAttempts: 5,
        pollIntervalMs: 0,
      }),
    ).resolves.toBeUndefined();

    expect(shouldStop).toHaveBeenCalled();
    expect(monitor.calls).toBe(0);
  });

  it("resolves immediately when a lock waiter is observed", async () => {
    const monitor = stubExecutor([false, true, false]);
    const sleep = vi.fn(async () => undefined);

    await expect(
      waitForApplicationLock(monitor, "s08-race-loser", undefined, {
        maxAttempts: 5,
        pollIntervalMs: 20,
        sleep,
      }),
    ).resolves.toBeUndefined();

    expect(monitor.calls).toBe(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(20);
  });
});
