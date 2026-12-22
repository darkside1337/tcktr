import { useTranslations } from "next-intl";
import { StateSurface } from "@/components/shared/state-surface";

type RequestDetailFailureProps = {
  retryHref: string;
};

// The P-11 failure state. A plain anchor re-issues the request, so retry is a
// real reload rather than a client cache refetch.
export function RequestDetailFailure({ retryHref }: RequestDetailFailureProps) {
  const t = useTranslations("Tickets.detail.failure");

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
            {t("retry")}
          </a>
        }
      />
    </div>
  );
}
