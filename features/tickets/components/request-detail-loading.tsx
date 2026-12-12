import { Skeleton } from "../../../components/ui/skeleton";

// The P-11 first-load state inside the real customer shell: placeholder bands
// at the head and message rhythm, one polite announcement, no spinner.
export function RequestDetailLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Request detail"
      className="flex min-h-0 flex-1 flex-col gap-6"
    >
      <p role="status" aria-live="polite" className="sr-only">
        Loading your request
      </p>
      <div aria-hidden="true" className="flex flex-col gap-3">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-3 w-40" />
      </div>
      <div
        aria-hidden="true"
        className="rounded-xl border border-border bg-card p-4"
      >
        <Skeleton className="h-3 w-32" />
        <div className="mt-4 flex flex-col gap-2">
          <Skeleton className="h-3 w-full max-w-[660px]" />
          <Skeleton className="h-3 w-4/5 max-w-[660px]" />
          <Skeleton className="h-3 w-3/5 max-w-[660px]" />
        </div>
      </div>
    </div>
  );
}
