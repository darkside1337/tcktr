import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRefreshScheduler } from "@/features/notifications/components/refresh-scheduler";

// A burst of Realtime events (mark-all emits one UPDATE per row) must not
// become two server actions per row. The scheduler is the pure decision part
// of the hook, so it is tested away from React and Supabase.
describe("createRefreshScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("coalesces a burst into one trailing refresh", async () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    const scheduler = createRefreshScheduler(refresh, 200);

    for (let event = 0; event < 50; event += 1) {
      scheduler.schedule();
    }
    expect(refresh).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(199);
    expect(refresh).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    scheduler.cancel();
  });

  it("runs exactly one more refresh for events that land while one is in flight", async () => {
    let resolveFirst!: () => void;
    const refresh = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const scheduler = createRefreshScheduler(refresh, 200);

    scheduler.schedule();
    await vi.advanceTimersByTimeAsync(200);
    expect(refresh).toHaveBeenCalledTimes(1);

    // Two more events while the first refresh is still running.
    scheduler.schedule();
    scheduler.schedule();
    await vi.advanceTimersByTimeAsync(200);
    expect(refresh).toHaveBeenCalledTimes(1);

    resolveFirst();
    await vi.advanceTimersByTimeAsync(200);
    expect(refresh).toHaveBeenCalledTimes(2);
    scheduler.cancel();
  });

  it("runs one more refresh when a single event lands during debounce and the refresh resolves first", async () => {
    let resolveFirst!: () => void;
    const refresh = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const scheduler = createRefreshScheduler(refresh, 200);

    scheduler.schedule();
    await vi.advanceTimersByTimeAsync(200);
    expect(refresh).toHaveBeenCalledTimes(1);

    // One event while the first refresh is in flight, still inside its debounce.
    scheduler.schedule();
    await vi.advanceTimersByTimeAsync(100);
    resolveFirst();
    await vi.advanceTimersByTimeAsync(200);

    // Exactly one trailing refresh: not lost, not duplicated.
    expect(refresh).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    scheduler.cancel();
  });

  it("runs one more refresh when a single event lands during debounce and the timer fires first", async () => {
    let resolveFirst!: () => void;
    const refresh = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const scheduler = createRefreshScheduler(refresh, 200);

    scheduler.schedule();
    await vi.advanceTimersByTimeAsync(200);
    expect(refresh).toHaveBeenCalledTimes(1);

    scheduler.schedule();
    // The debounce timer fires while the first refresh is still running.
    await vi.advanceTimersByTimeAsync(200);
    expect(refresh).toHaveBeenCalledTimes(1);

    resolveFirst();
    await vi.advanceTimersByTimeAsync(200);
    expect(refresh).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    scheduler.cancel();
  });

  it("merges a burst's options: an announcing trigger wins over silent ones", async () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    const scheduler = createRefreshScheduler(refresh, 200);

    // Mount baseline and subscribe/auth re-queries are silent; a Realtime
    // event may announce. One coarse trigger must not make the merged run
    // announce, but one announcing trigger must win.
    scheduler.schedule();
    scheduler.schedule({ announce: false });
    scheduler.schedule({ announce: true });
    scheduler.schedule({ announce: false });

    await vi.advanceTimersByTimeAsync(200);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith({ announce: true });
    scheduler.cancel();
  });

  it("runs a silent burst silently", async () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    const scheduler = createRefreshScheduler(refresh, 200);

    scheduler.schedule();
    scheduler.schedule({ announce: false });

    await vi.advanceTimersByTimeAsync(200);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith({ announce: false });
    scheduler.cancel();
  });

  it("drops a pending refresh when cancelled on unmount", async () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    const scheduler = createRefreshScheduler(refresh, 200);

    scheduler.schedule();
    scheduler.cancel();
    await vi.advanceTimersByTimeAsync(1_000);

    expect(refresh).not.toHaveBeenCalled();
  });

  it("ignores events scheduled after cancellation", async () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    const scheduler = createRefreshScheduler(refresh, 200);

    scheduler.cancel();
    scheduler.schedule();
    await vi.advanceTimersByTimeAsync(1_000);

    expect(refresh).not.toHaveBeenCalled();
  });
});
