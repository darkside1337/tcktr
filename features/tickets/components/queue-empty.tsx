import Link from "next/link";
import { Inbox, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { ListEmpty } from "./list-empty";

type QueueEmptyProps = {
  variant: "none" | "no-matches";
  clearFiltersHref?: string;
  // The owner/admin link or the agent's disabled, described control. The page
  // owns the capability decision; this component only places the slot.
  inviteAction?: React.ReactNode;
};

// The real query's zero result. The cause, not the number, decides the copy:
// no tickets at all offers the invite path, an excluded set offers clearing.
export function QueueEmpty({
  variant,
  clearFiltersHref,
  inviteAction,
}: QueueEmptyProps) {
  const t = useTranslations("Tickets.queue.empty");
  const noMatches = variant === "no-matches";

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
      {noMatches ? (
        clearFiltersHref ? (
          <Link
            href={clearFiltersHref}
            className="inline-flex h-9 items-center justify-center rounded-full border border-transparent bg-secondary px-4 text-[13px] leading-5 font-medium text-secondary-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
          >
            {t("clearFilters")}
          </Link>
        ) : null
      ) : (
        inviteAction
      )}
    </ListEmpty>
  );
}
