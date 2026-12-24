import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "cn";

type QueuePaginationProps = {
  total: number;
  page: number;
  pageCount: number;
  hrefForPage: (page: number) => string;
  pageSize: number;
  // P-09 passes the translated "requests" noun; the staff queue keeps its
  // existing "No tickets" / "… of N" wording by omitting it.
  noun?: string;
  // A pre-resolved empty-state summary for nouns whose grammar does not fit
  // the shared noun template (e.g. human masculine plurals in Arabic).
  emptySummary?: string;
  // P-09 shows only the arrows and the range summary; the current page stays
  // available to assistive technology as the aria-current marker.
  compact?: boolean;
};

function pageWindow(page: number, pageCount: number): number[] {
  const pages = new Set<number>([1, pageCount]);
  for (let p = page - 1; p <= page + 1; p += 1) {
    if (p >= 1 && p <= pageCount) pages.add(p);
  }
  return [...pages].sort((a, b) => a - b);
}

const PAGER_ITEM =
  "inline-flex h-9 min-w-9 items-center justify-center rounded-full px-2 text-[13px] leading-5 font-medium tabular-nums [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:min-w-11";

type PagerItemProps = {
  href: string;
  label?: string;
  current?: boolean;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
};

// A bound is not an anchor at all: no href means no activation can navigate.
// Every in-range page, including the current one, stays a real link.
function PagerItem({
  href,
  label,
  current = false,
  disabled = false,
  className,
  children,
}: PagerItemProps) {
  const classes = cn(
    PAGER_ITEM,
    disabled
      ? "pointer-events-none cursor-not-allowed text-disabled"
      : "text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    current && "bg-secondary text-muted-foreground",
    className,
  );

  if (disabled) {
    return (
      <span
        aria-current={current ? "page" : undefined}
        aria-disabled="true"
        className={classes}
      >
        {children}
        {label ? <span className="sr-only">{label}</span> : null}
      </span>
    );
  }

  return (
    <Link
      href={href}
      aria-label={label}
      aria-current={current ? "page" : undefined}
      className={classes}
    >
      {children}
    </Link>
  );
}

// The foot band: range on the left, pager on the right. The bounds are spans,
// every page in the window is a link and the current page is marked.
export function QueuePagination({
  total,
  page,
  pageCount,
  hrefForPage,
  pageSize,
  noun,
  emptySummary,
  compact = false,
}: QueuePaginationProps) {
  const t = useTranslations("Common.pagination");
  const current = Math.min(Math.max(page, 1), Math.max(pageCount, 1));
  const start = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const end = total === 0 ? 0 : Math.min(current * pageSize, total);
  const resolvedNoun = noun ?? t("tickets");
  let summary: string;
  if (total === 0) {
    summary = emptySummary ?? t("noItems", { noun: resolvedNoun });
  } else if (noun) {
    summary = t("rangeWithNoun", { start, end, total, noun });
  } else {
    summary = t("range", { start, end, total });
  }
  const pages = pageCount > 0 ? pageWindow(current, pageCount) : [];

  return (
    <div className="flex h-14 items-center justify-between gap-6 border-t border-border px-4">
      <p className="text-[13px] leading-5 tabular-nums text-muted-foreground">
        {summary}
      </p>
      <nav aria-label={t("label")} className="flex items-center gap-1">
        {compact ? (
          <span aria-current="page" className="sr-only">
            {t("page", { current, total: Math.max(pageCount, 1) })}
          </span>
        ) : null}
        <PagerItem
          href={hrefForPage(Math.max(current - 1, 1))}
          label={t("previous")}
          disabled={current <= 1}
        >
          <ChevronLeft aria-hidden="true" className="size-3 rtl:rotate-180" />
        </PagerItem>
        {compact ? null : (
          <span className="flex items-center gap-1 max-md:hidden">
            {pages.map((p, index) => {
              const previous = pages[index - 1];
              const gap = previous !== undefined && p - previous > 1;
              return (
                <span key={p} className="flex items-center gap-1">
                  {gap ? (
                    <span
                      aria-hidden="true"
                      className="inline-flex h-9 min-w-9 items-center justify-center text-[13px] text-muted-foreground"
                    >
                      …
                    </span>
                  ) : null}
                  <PagerItem href={hrefForPage(p)} current={p === current}>
                    {p}
                  </PagerItem>
                </span>
              );
            })}
          </span>
        )}
        <PagerItem
          href={hrefForPage(Math.min(current + 1, Math.max(pageCount, 1)))}
          label={t("next")}
          disabled={current >= pageCount}
        >
          <ChevronRight aria-hidden="true" className="size-3 rtl:rotate-180" />
        </PagerItem>
      </nav>
    </div>
  );
}
