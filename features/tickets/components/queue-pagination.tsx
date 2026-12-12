import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";

type QueuePaginationProps = {
  total: number;
  page: number;
  pageCount: number;
  hrefForPage: (page: number) => string;
  disabledReason: string;
  pageSize: number;
  // P-09 reads "No requests" / "… of N requests"; the staff queue keeps its
  // existing "No tickets" / "… of N" wording.
  noun?: string;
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
  disabled: boolean;
  reasonId: string;
  className?: string;
  children: React.ReactNode;
};

// A disabled pager entry is not an anchor at all: no href means no activation
// can navigate, while the label, current page and reason stay exposed.
function PagerItem({
  href,
  label,
  current = false,
  disabled,
  reasonId,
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
        aria-describedby={reasonId}
        className={classes}
      >
        {children}
        {label ? <span className="sr-only">{label}</span> : null}
      </span>
    );
  }

  return (
    <a
      href={href}
      aria-label={label}
      aria-current={current ? "page" : undefined}
      className={classes}
    >
      {children}
    </a>
  );
}

// The foot band: range on the left, pager on the right. Until the queue search
// ships every entry is an inert, described span with aria-current on the active
// page; enabled links return when the operation exists.
export function QueuePagination({
  total,
  page,
  pageCount,
  hrefForPage,
  disabledReason,
  pageSize,
  noun,
}: QueuePaginationProps) {
  const reasonId = "queue-pager-reason";
  const current = Math.min(Math.max(page, 1), Math.max(pageCount, 1));
  const start = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const end = total === 0 ? 0 : Math.min(current * pageSize, total);
  const summary =
    total === 0
      ? `No ${noun ?? "tickets"}`
      : `Showing ${start}–${end} of ${total}${noun ? ` ${noun}` : ""}`;
  const pages = pageCount > 0 ? pageWindow(current, pageCount) : [];
  const disabled = Boolean(disabledReason);

  return (
    <div className="flex h-14 items-center justify-between gap-6 border-t border-border px-4">
      <p className="text-[13px] leading-5 tabular-nums text-muted-foreground">
        {summary}
      </p>
      <nav aria-label="Pagination" className="flex items-center gap-1">
        <PagerItem
          href={hrefForPage(Math.max(current - 1, 1))}
          label="Previous page"
          disabled={disabled}
          reasonId={reasonId}
        >
          <ChevronLeft aria-hidden="true" className="size-3" />
        </PagerItem>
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
                <PagerItem
                  href={hrefForPage(p)}
                  current={p === current}
                  disabled={disabled}
                  reasonId={reasonId}
                >
                  {p}
                </PagerItem>
              </span>
            );
          })}
        </span>
        <PagerItem
          href={hrefForPage(Math.min(current + 1, Math.max(pageCount, 1)))}
          label="Next page"
          disabled={disabled}
          reasonId={reasonId}
        >
          <ChevronRight aria-hidden="true" className="size-3" />
        </PagerItem>
      </nav>
      <span id={reasonId} className="sr-only">
        {disabledReason}
      </span>
    </div>
  );
}
