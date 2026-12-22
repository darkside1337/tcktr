import Link from "next/link";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";

type MembersOutOfRangeProps = {
  lastPage: number;
  lastPageHref: string;
  clearFiltersHref?: string;
};

// A page number past the end is a navigation mistake, not an empty result:
// reading "No members match" there would blame the search and filters.
export function MembersOutOfRange({
  lastPage,
  lastPageHref,
  clearFiltersHref,
}: MembersOutOfRangeProps) {
  const t = useTranslations();

  return (
    <Empty className="border-0 bg-transparent px-4 py-16">
      <EmptyHeader className="max-w-md">
        <EmptyTitle className="text-[22px] leading-[30px]">
          {t("Members.outOfRange.title")}
        </EmptyTitle>
        <EmptyDescription className="text-[13px] leading-5">
          {t("Members.outOfRange.description", { page: lastPage })}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="max-w-md">
        <Link
          href={lastPageHref}
          prefetch={false}
          className={buttonVariants({ className: "w-full" })}
        >
          {t("Members.outOfRange.goToPage", { page: lastPage })}
        </Link>
        {clearFiltersHref ? (
          <Link
            href={clearFiltersHref}
            prefetch={false}
            className={buttonVariants({
              variant: "secondary",
              className: "w-full",
            })}
          >
            {t("Common.filters.clear")}
          </Link>
        ) : null}
      </EmptyContent>
    </Empty>
  );
}
