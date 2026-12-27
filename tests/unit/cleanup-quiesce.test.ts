import { describe, expect, it, vi } from "vitest";
import { QUIESCE_TIMEOUT_MS, quiescePage } from "@/tests/support/cleanup";

function page(
  options: {
    closed?: boolean;
    settle?: () => Promise<void>;
  } = {},
) {
  return {
    isClosed: vi.fn(() => options.closed ?? false),
    waitForFunction: vi.fn(options.settle ?? (async () => undefined)),
    close: vi.fn(async () => undefined),
  };
}

describe("quiescePage", () => {
  it("waits for busy controls to finish before closing the page", async () => {
    const fake = page();

    await quiescePage(fake as never);

    expect(fake.waitForFunction).toHaveBeenCalledWith(
      expect.any(Function),
      undefined,
      { timeout: QUIESCE_TIMEOUT_MS },
    );
    expect(fake.close).toHaveBeenCalledTimes(1);
  });

  it("still closes a page that never settles", async () => {
    const fake = page({
      settle: async () => {
        throw new Error("busy-state timeout");
      },
    });

    await expect(quiescePage(fake as never)).resolves.toBeUndefined();
    expect(fake.close).toHaveBeenCalledTimes(1);
  });

  it("does nothing to an already closed page", async () => {
    const fake = page({ closed: true });

    await quiescePage(fake as never);

    expect(fake.waitForFunction).not.toHaveBeenCalled();
    expect(fake.close).not.toHaveBeenCalled();
  });
});
