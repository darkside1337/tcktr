import Link from "next/link";
import { Inbox, Search } from "lucide-react";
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
  const noMatches = variant === "no-matches";

  let action = null;
  if (noMatches) {
    if (clearFiltersHref) {
      action = (
        <a
          href={clearFiltersHref}
          className="inline-flex h-9 items-center justify-center rounded-full border border-transparent bg-secondary px-4 text-[13px] leading-5 font-medium text-secondary-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
        >
          Clear filters
        </a>
      );
    }
  } else if (startHref) {
    action = (
      <Link
        href={startHref}
        className="inline-flex h-9 w-full items-center justify-center rounded-full border border-primary bg-primary px-4 text-[13px] leading-5 font-medium text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11 md:w-auto"
      >
        Start a request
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
      title={noMatches ? "No requests match these filters" : "No requests yet"}
      description={
        noMatches
          ? "Try fewer filters, or clear them to see every request."
          : "When you write in, your request appears here."
      }
    >
      {action}
    </ListEmpty>
  );
}
