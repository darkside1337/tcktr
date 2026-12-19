import { isCountsRevisionStale } from "@/features/dashboard/domain";

export type CountsStaleAt = { revision: string; updatedAt: string };

// The checked revision only counts while the page props it was checked
// against are still current: a refresh changes updatedAt, which retires the
// notice without a second state write.
export function isCountsNoticeStale(
  staleAt: CountsStaleAt | null,
  revision: string,
  updatedAt: string,
): boolean {
  return (
    staleAt !== null &&
    staleAt.updatedAt === updatedAt &&
    isCountsRevisionStale(revision, staleAt.revision)
  );
}

// A probe is skipped while one is in flight or a refresh is pending, so a
// burst of focus, visibility and interval signals costs one server action.
export function canProbeCounts(
  checkInFlight: boolean,
  refreshPending: boolean,
): boolean {
  return !checkInFlight && !refreshPending;
}

// A response for a superseded probe generation is discarded: a slow earlier
// check must never overwrite a later one's state.
export function isCurrentCountsProbe(
  startedAt: number,
  generation: number,
): boolean {
  return startedAt === generation;
}
