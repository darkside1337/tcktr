// A live region re-announces only when its text changes. Two alerts with the
// same title produce the same sentence, so an unchanged React state update
// would leave the region silent. Every announcement therefore clears the
// region first and writes the sentence on the next macrotask: a repeat is an
// insertion again, not a no-op.
export type AnnouncementScheduler = {
  announce: (message: string) => void;
  cancel: () => void;
};

export function createAnnouncementScheduler(
  write: (text: string) => void,
): AnnouncementScheduler {
  let timer: ReturnType<typeof setTimeout> | null = null;

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function announce(message: string): void {
    write("");
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      write(message);
    }, 0);
  }

  function cancel(): void {
    clearTimer();
  }

  return { announce, cancel };
}
