import Link from "next/link";
import { Inbox, Search } from "lucide-react";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

type QueueEmptyProps = {
  variant: "none" | "no-matches";
  clearFiltersHref?: string;
};

// The real query's zero result. The cause, not the number, decides the copy:
// no tickets at all offers the invite path, an excluded set offers clearing.
export function QueueEmpty({ variant, clearFiltersHref }: QueueEmptyProps) {
  const noMatches = variant === "no-matches";
  const reasonId = `queue-empty-${variant}-reason`;

  return (
    <Empty className="border-0 bg-transparent px-4 py-16">
      <EmptyHeader className="max-w-md">
        <EmptyMedia variant="icon" className="size-10 rounded-full">
          {noMatches ? (
            <Search aria-hidden="true" className="size-5" />
          ) : (
            <Inbox aria-hidden="true" className="size-5" />
          )}
        </EmptyMedia>
        <EmptyTitle className="text-[22px] leading-[30px]">
          {noMatches ? "No tickets match these filters" : "No tickets yet"}
        </EmptyTitle>
        <EmptyDescription className="text-[13px] leading-5">
          {noMatches
            ? "Try fewer filters, or clear them to see every ticket."
            : "Invite a customer and their first request will appear here."}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="max-w-md">
        {noMatches ? (
          clearFiltersHref ? (
            <Link
              href={clearFiltersHref}
              className="inline-flex h-9 items-center justify-center rounded-full border border-transparent bg-secondary px-4 text-[13px] leading-5 font-medium text-secondary-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
            >
              Clear filters
            </Link>
          ) : null
        ) : (
          <div className="flex w-full flex-col items-center gap-2">
            <button
              type="button"
              aria-disabled="true"
              aria-describedby={reasonId}
              className="inline-flex h-9 cursor-not-allowed items-center justify-center rounded-full border border-border bg-muted px-4 text-[13px] leading-5 font-medium text-disabled [@media(pointer:coarse)]:h-11 max-md:w-full"
            >
              Invite a customer
            </button>
            <p
              id={reasonId}
              className="text-center text-[13px] leading-5 text-muted-foreground"
            >
              Inviting customers arrives in a later release.
            </p>
          </div>
        )}
      </EmptyContent>
    </Empty>
  );
}
