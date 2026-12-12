import { Skeleton } from "@/components/ui/skeleton";

const ROW_COUNT = 6;

// The list region's first-load state. It holds the real row height at both
// widths and makes exactly one polite announcement; the page header, count and
// create form stay outside the Suspense boundary.
export function InvitationsLoading() {
  return (
    <div
      data-slot="invitations-loading"
      aria-busy="true"
      aria-label="Invitation list"
    >
      <p role="status" aria-live="polite" className="sr-only">
        Loading invitations
      </p>
      {Array.from({ length: ROW_COUNT }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          style={{ gridTemplateColumns: "var(--admin-grid)" }}
          className="flex h-[130px] flex-col justify-center gap-2 border-b border-border bg-card px-4 py-3 last:border-b-0 md:grid md:h-16 md:items-center md:gap-4 md:py-0"
        >
          <Skeleton className="h-3 w-48 max-w-full" />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-14" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="hidden h-3 w-8 md:block" />
        </div>
      ))}
    </div>
  );
}
