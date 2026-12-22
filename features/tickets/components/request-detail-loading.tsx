import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

// The shared P-10/P-11 first-load state: placeholder bands at the head and
// message rhythm, one polite announcement, no spinner.
export function RequestDetailLoading() {
  const t = useTranslations("Tickets.detail.loading");

  return (
    <div
      aria-busy="true"
      aria-label={t("label")}
      className="flex min-h-0 flex-1 flex-col gap-6"
    >
      <p role="status" aria-live="polite" className="sr-only">
        {t("announcement")}
      </p>
      <div aria-hidden="true" className="flex flex-col gap-3">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-6 w-72 max-w-[60%]" />
        <Skeleton className="h-3 w-40" />
      </div>
      <div className="grid min-h-0 gap-6 group-data-[shell=staff]/shell:flex-1 group-data-[shell=staff]/shell:xl:grid-cols-[minmax(0,1fr)_280px]">
        <div
          aria-hidden="true"
          className="rounded-xl border border-border bg-card p-4 group-data-[shell=staff]/shell:max-md:rounded-none group-data-[shell=staff]/shell:max-md:border-0 group-data-[shell=staff]/shell:max-md:bg-transparent group-data-[shell=staff]/shell:max-md:p-0"
        >
          <Skeleton className="h-3 w-32" />
          <div className="mt-4 flex flex-col gap-2">
            <Skeleton className="h-3 w-full max-w-[660px]" />
            <Skeleton className="h-3 w-4/5 max-w-[660px]" />
            <Skeleton className="h-3 w-3/5 max-w-[660px]" />
          </div>
        </div>
        <aside
          aria-hidden="true"
          data-slot="ticket-detail-loading-rail"
          className="hidden self-start overflow-hidden rounded-xl border border-border bg-card group-data-[shell=staff]/shell:xl:block"
        >
          <div className="divide-y divide-border">
            <div className="px-6 py-3">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="mt-1.5 h-9 w-full" />
            </div>
            <div className="px-6 py-3">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="mt-1.5 h-9 w-full" />
              <Skeleton className="mt-1 h-3 w-4/5" />
              <Skeleton className="mt-1 h-3 w-3/5" />
            </div>
            <div className="px-6 py-3">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="mt-1.5 h-9 w-full" />
              <Skeleton className="mt-1 h-3 w-4/5" />
            </div>
            <div className="px-6 py-3">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="mt-1.5 h-4 w-28" />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
