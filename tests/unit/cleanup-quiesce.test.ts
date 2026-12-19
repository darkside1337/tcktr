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
    waitForLoadState: vi.fn(options.settle ?? (async () => undefined)),
    close: vi.fn(async () => undefined),
  };
}

describe("quiescePage", () => {
  it("waits for the page network to settle before closing it", async () => {
    const fake = page();

    await quiescePage(fake as never);

    expect(fake.waitForLoadState).toHaveBeenCalledWith("networkidle", {
      timeout: QUIESCE_TIMEOUT_MS,
    });
    expect(fake.close).toHaveBeenCalledTimes(1);
  });

  it("still closes a page that never goes idle", async () => {
    const fake = page({
      settle: async () => {
        throw new Error("networkidle timeout");
      },
    });

    await expect(quiescePage(fake as never)).resolves.toBeUndefined();
    expect(fake.close).toHaveBeenCalledTimes(1);
  });

  it("does nothing to an already closed page", async () => {
    const fake = page({ closed: true });

    await quiescePage(fake as never);

    expect(fake.waitForLoadState).not.toHaveBeenCalled();
    expect(fake.close).not.toHaveBeenCalled();
  });
});
