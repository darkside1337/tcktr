// Trailing debounce with a single-flight guard. Realtime events are only
// refresh signals, so a burst (mark-all emits one UPDATE per row) collapses
// into one re-query, and events that arrive during that re-query run exactly
// one more afterwards instead of stacking. Every trigger shares one scheduler:
// mount, subscribe and auth refresh merge with a Realtime event instead of
// racing it, and one announcing trigger is enough to make the merged run
// announce.
export type RefreshOptions = { announce?: boolean };

export type RefreshScheduler = {
  schedule: (options?: RefreshOptions) => void;
  cancel: () => void;
};

export const REFRESH_COALESCE_MS = 200;

export function createRefreshScheduler(
  refresh: (options: Required<RefreshOptions>) => Promise<void>,
  delayMs = REFRESH_COALESCE_MS,
): RefreshScheduler {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let pending: Required<RefreshOptions> | null = null;
  let cancelled = false;

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function merge(options: RefreshOptions): void {
    pending = {
      announce: Boolean(pending?.announce || options.announce),
    };
  }

  function run(): void {
    timer = null;
    if (cancelled || running) {
      // A run already in flight picks up `pending` when it finishes.
      return;
    }
    const options = pending ?? { announce: false };
    pending = null;
    running = true;
    void refresh(options).then(
      () => finish(),
      () => finish(),
    );
  }

  function finish(): void {
    running = false;
    if (pending && !cancelled) {
      schedule();
    }
  }

  function schedule(options: RefreshOptions = {}): void {
    if (cancelled) {
      return;
    }
    merge(options);
    clearTimer();
    timer = setTimeout(run, delayMs);
  }

  function cancel(): void {
    cancelled = true;
    pending = null;
    clearTimer();
  }

  return { schedule, cancel };
}
