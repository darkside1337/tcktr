import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

const ROW_COUNT = 6;

// The list region's first-load state. It holds the real row height at both
// widths and makes exactly one polite announcement; the page header, count and
// create form stay outside the Suspense boundary.
export function InvitationsLoading() {
  const t = useTranslations("Invitations.loading");

  return (
    <div
      data-slot="invitations-loading"
      aria-busy="true"
      aria-label={t("listLabel")}
    >
      <p role="status" aria-live="polite" className="sr-only">
        {t("announcement")}
      </p>
      <div className="flex flex-col gap-2 min-[900px]:block">
        {Array.from({ length: ROW_COUNT }, (_, index) => (
          <div
            key={index}
            aria-hidden="true"
            style={{ gridTemplateColumns: "var(--admin-grid)" }}
            className="flex h-[106px] flex-col justify-center gap-2 rounded-xl border border-border bg-card px-4 py-3 min-[900px]:grid min-[900px]:h-16 min-[900px]:items-center min-[900px]:gap-4 min-[900px]:rounded-none min-[900px]:border-x-0 min-[900px]:border-t-0 min-[900px]:border-b min-[900px]:border-border min-[900px]:py-0 min-[900px]:last:border-b-0"
          >
            <Skeleton className="h-3 w-48 max-w-full" />
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-14" />
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-24" />
            <Skeleton className="hidden h-3 w-8 min-[900px]:block" />
          </div>
        ))}
      </div>
    </div>
  );
}
