import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

const ROW_COUNT = 6;

// The rows region's first-load state: real row height, static bands, one polite
// announcement and aria-busy on the region itself.
export function RequestLoading() {
  const t = useTranslations("Tickets.list.loading");

  return (
    <div aria-busy="true" aria-label={t("label")} className="min-h-[336px]">
      <p role="status" aria-live="polite" className="sr-only">
        {t("announcement")}
      </p>
      {Array.from({ length: ROW_COUNT }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="flex min-h-[72px] flex-col justify-center gap-2 border-b border-border bg-card px-4 py-2 md:min-h-14 md:flex-row md:items-center md:gap-4 md:py-0"
        >
          <Skeleton className="h-3 w-[60px] shrink-0" />
          <Skeleton className="h-3 min-w-0 flex-1" />
          <Skeleton className="h-3 w-[96px] shrink-0" />
        </div>
      ))}
    </div>
  );
}
