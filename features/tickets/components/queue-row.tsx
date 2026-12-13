import Link from "next/link";
import { cn } from "cn";
import { formatRelativeTime } from "../../../lib/time/relative-time";
import type { QueueTicket } from "../queries";
import { QUEUE_PRIORITY, QUEUE_STATUS } from "./queue-labels";

type QueueRowProps = {
  ticket: QueueTicket;
  href: string;
  className?: string;
};

// One ticket in the queue: the whole 56px row is the anchor. It knows a ticket,
// not a filter or a query key.
export function QueueRow({ ticket, href, className }: QueueRowProps) {
  const status = QUEUE_STATUS[ticket.status];
  const priority = QUEUE_PRIORITY[ticket.priority];
  const PriorityIcon = priority.icon;

  return (
    <Link
      href={href}
      className={cn(
        "grid min-h-14 grid-cols-[76px_minmax(0,1fr)_132px_76px_104px_104px] items-center gap-4 border-b border-border bg-card px-4 text-[13px] leading-5 text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring max-md:flex max-md:flex-col max-md:items-stretch max-md:gap-1 max-md:py-2",
        className,
      )}
    >
      <span className="contents max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:items-baseline max-md:gap-2">
        <span className="min-w-0 truncate text-base font-medium text-foreground md:col-start-2 md:row-start-1">
          {ticket.subject}
        </span>
        <time
          dateTime={ticket.updatedAt}
          className="tabular-nums whitespace-nowrap md:col-start-6 md:row-start-1 md:text-right"
        >
          {formatRelativeTime(ticket.updatedAt)}
        </time>
      </span>
      <span className="contents max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-1">
        <span className="font-variant-numeric tabular-nums whitespace-nowrap md:col-start-1 md:row-start-1">
          TCK-{ticket.number}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-2 font-medium whitespace-nowrap md:col-start-3 md:row-start-1",
            status.className,
          )}
        >
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-current"
          />
          {status.label}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-1 font-medium whitespace-nowrap md:col-start-4 md:row-start-1",
            priority.className,
          )}
        >
          <PriorityIcon aria-hidden="true" className="size-3" />
          {priority.label}
        </span>
        <span className="min-w-0 truncate md:col-start-5 md:row-start-1">
          {ticket.assigneeDisplayName ?? "Unassigned"}
        </span>
      </span>
    </Link>
  );
}
