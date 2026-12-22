import Link from "next/link";
import { Inbox, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { ListEmpty } from "./list-empty";

type RequestEmptyProps = {
  variant: "none" | "no-matches";
  startHref?: string;
  clearFiltersHref?: string;
};

// The customer's real zero result. No requests at all offers the live create
// route; an excluded set offers clearing, exactly as P-08 does.
export function RequestEmpty({
  variant,
  startHref,
  clearFiltersHref,
}: RequestEmptyProps) {
  const t = useTranslations("Tickets.list.empty");
  const noMatches = variant === "no-matches";

  let action = null;
  if (noMatches) {
    if (clearFiltersHref) {
      action = (
        <a
          href={clearFiltersHref}
          className="inline-flex h-9 items-center justify-center rounded-full border border-transparent bg-secondary px-4 text-[13px] leading-5 font-medium text-secondary-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
        >
          {t("clearFilters")}
        </a>
      );
    }
  } else if (startHref) {
    action = (
      <Link
        href={startHref}
        className="inline-flex h-9 w-full items-center justify-center rounded-full border border-primary bg-primary px-4 text-[13px] leading-5 font-medium text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11 md:w-auto"
      >
        {t("start")}
      </Link>
    );
  }

  return (
    <ListEmpty
      icon={
        noMatches ? (
          <Search aria-hidden="true" className="size-5" />
        ) : (
          <Inbox aria-hidden="true" className="size-5" />
        )
      }
      title={noMatches ? t("noMatchesTitle") : t("noneTitle")}
      description={noMatches ? t("noMatchesDescription") : t("noneDescription")}
    >
      {action}
    </ListEmpty>
  );
}
