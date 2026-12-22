import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

const ROW_COUNT = 6;

// The list region's first-load state: real row height, static bands, no text in
// the bands, one polite announcement and aria-busy on the region itself.
export function QueueLoading() {
  const t = useTranslations("Tickets.queue.loading");

  return (
    <div aria-busy="true" aria-label={t("label")} className="min-h-[336px]">
      <p role="status" aria-live="polite" className="sr-only">
        {t("announcement")}
      </p>
      {Array.from({ length: ROW_COUNT }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="flex h-14 items-center gap-4 border-b border-border bg-card px-4"
        >
          <Skeleton className="h-3 w-[60px] shrink-0" />
          <Skeleton className="h-3 min-w-0 flex-1" />
          <Skeleton className="hidden h-3 w-[96px] shrink-0 sm:block" />
          <Skeleton className="hidden h-3 w-[64px] shrink-0 sm:block" />
          <Skeleton className="h-3 w-[72px] shrink-0" />
        </div>
      ))}
    </div>
  );
}
