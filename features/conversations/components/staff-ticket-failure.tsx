import { useTranslations } from "next-intl";
import { StateSurface } from "@/components/shared/state-surface";

// The P-10 failure state. A plain anchor re-issues the request, so retry is a
// real reload rather than a client cache refetch.
export function StaffTicketFailure({ retryHref }: { retryHref: string }) {
  const t = useTranslations("Tickets.staffDetail.failure");
  const common = useTranslations("Common.actions");

  return (
    <div className="flex min-h-[336px] flex-1 items-center justify-center p-4">
      <StateSurface
        size="inline"
        icon="alert"
        title={t("title")}
        explanation={t("explanation")}
        actions={
          <a
            href={retryHref}
            className="inline-flex h-9 items-center justify-center rounded-full border border-input px-4 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
          >
            {common("tryAgain")}
          </a>
        }
      />
    </div>
  );
}
