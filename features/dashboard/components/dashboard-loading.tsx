import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

// First load: the real PageHeader sits above this boundary, so only the
// counts and queues region is a skeleton. One polite announcement, and the
// bands are hidden from assistive tech.
export function DashboardLoading() {
  const t = useTranslations("Dashboard.loading");

  return (
    <div
      aria-busy="true"
      className="flex flex-col gap-8"
      data-dashboard-loading
    >
      <span role="status" aria-live="polite" className="sr-only">
        {t("announcement")}
      </span>
      <div
        aria-hidden="true"
        className="flex flex-col gap-6 rounded-xl border border-border bg-card p-4 md:p-6"
      >
        {[
          [0, 1, 2, 3, 4],
          [0, 1, 2, 3],
          [0, 1],
        ].map((cards, group) => (
          <div key={group} className="flex flex-col gap-3">
            <Skeleton className="h-6 w-32" />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
              {cards.map((card) => (
                <Skeleton key={card} className="h-24 rounded-xl" />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="grid gap-4">
        <Skeleton className="h-[420px] rounded-xl" />
        <Skeleton className="h-[420px] rounded-xl" />
      </div>
    </div>
  );
}
