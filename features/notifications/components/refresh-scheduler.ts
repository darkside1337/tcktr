// Trailing debounce with a single-flight guard. Realtime events are only
// refresh signals, so a burst (mark-all emits one UPDATE per row) collapses
// into one re-query, and events that arrive during that re-query run exactly
// one more afterwards instead of stacking.
export type RefreshScheduler = {
  schedule: () => void;
  cancel: () => void;
};

export const REFRESH_COALESCE_MS = 200;

export function createRefreshScheduler(
  refresh: () => Promise<void>,
  delayMs = REFRESH_COALESCE_MS,
): RefreshScheduler {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let dirty = false;
  let cancelled = false;

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function run(): void {
    timer = null;
    if (cancelled || running) {
      // A run already in flight picks up `dirty` when it finishes.
      return;
    }
    dirty = false;
    running = true;
    void refresh().then(
      () => finish(),
      () => finish(),
    );
  }

  function finish(): void {
    running = false;
    if (dirty && !cancelled) {
      schedule();
    }
  }

  function schedule(): void {
    if (cancelled) {
      return;
    }
    dirty = true;
    clearTimer();
    timer = setTimeout(run, delayMs);
  }

  function cancel(): void {
    cancelled = true;
    dirty = false;
    clearTimer();
  }

  return { schedule, cancel };
}
