import { AlertGlyph } from "@/components/shared/inline-notice";
import { formatCountsUpdatedAt } from "@/features/dashboard/domain";

type StaleCountsNoticeProps = {
  updatedAt: string;
  // The warning's live region is always mounted: flipping this updates its
  // text instead of inserting a new region at reveal time.
  stale?: boolean;
  pending?: boolean;
  onRefresh?: () => void;
};

// The P-16/P-08 warning row. The live region carries the page-read time and
// the reason only; the refresh control is a sibling, never inside it, so
// activating it does not re-announce the notice. Presentational: the owner of
// the check and the transition passes `stale`, `pending` and `onRefresh`.
export function StaleCountsNotice({
  updatedAt,
  stale = true,
  pending = false,
  onRefresh,
}: StaleCountsNoticeProps) {
  return (
    <div
      data-stale-counts
      data-stale={stale ? "true" : "false"}
      // `contents` keeps the empty wrapper out of the parent's flex gap while
      // the live region inside stays mounted.
      className={
        stale
          ? "flex flex-col gap-2 rounded-lg bg-muted px-4 py-2 text-base leading-[1.65] text-muted-foreground sm:flex-row sm:items-start sm:justify-between"
          : "contents"
      }
    >
      <div
        role="status"
        data-stale-counts-live
        className={stale ? "flex min-w-0 items-start gap-2" : "sr-only"}
      >
        {stale ? (
          <>
            <span
              aria-hidden="true"
              className="mt-[calc((1.65-1)*16px/2)] inline-flex shrink-0"
            >
              <AlertGlyph />
            </span>
            <span className="min-w-0">
              <span className="block font-medium">
                <time dateTime={updatedAt}>
                  Updated {formatCountsUpdatedAt(updatedAt)}
                </time>
              </span>
              <span>
                A teammate changed tickets since this page loaded. These counts
                may be out of date.
              </span>
            </span>
          </>
        ) : null}
      </div>
      {stale ? (
        <button
          type="button"
          aria-disabled={pending ? "true" : undefined}
          aria-busy={pending ? "true" : undefined}
          onClick={() => {
            if (!pending) onRefresh?.();
          }}
          className="inline-flex h-9 shrink-0 items-center justify-center self-start rounded-full border border-border bg-card px-4 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-disabled:cursor-not-allowed aria-disabled:text-disabled [@media(pointer:coarse)]:h-11"
        >
          Refresh counts
        </button>
      ) : null}
    </div>
  );
}
