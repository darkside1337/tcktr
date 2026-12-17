import Link from "next/link";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "../../../components/ui/empty";

type MembersEmptyProps = {
  clearFiltersHref?: string;
};

export function MembersEmpty({ clearFiltersHref }: MembersEmptyProps) {
  return (
    <Empty className="border-0 bg-transparent px-4 py-16">
      <EmptyHeader className="max-w-md">
        <EmptyTitle className="text-[22px] leading-[30px]">
          No members match
        </EmptyTitle>
        <EmptyDescription className="text-[13px] leading-5">
          No one matches this search and filter. Clear them to see everyone.
        </EmptyDescription>
      </EmptyHeader>
      {clearFiltersHref ? (
        <EmptyContent className="max-w-md">
          <Link
            href={clearFiltersHref}
            prefetch={false}
            className="inline-flex h-9 items-center justify-center rounded-full border border-transparent bg-secondary px-4 text-[13px] leading-5 font-medium text-secondary-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
          >
            Clear filters
          </Link>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}
