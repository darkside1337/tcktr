import Link from "next/link";
import { cn } from "cn";
import { formatRelativeTime } from "@/lib/time/relative-time";
import type { QueueTicket } from "@/features/tickets/queries";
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
        "grid min-h-14 grid-cols-[76px_minmax(0,1fr)_132px_76px_104px_104px] items-center gap-4 border-b border-border bg-card px-4 text-[13px] leading-5 text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring max-lg:flex max-lg:flex-col max-lg:items-stretch max-lg:gap-1 max-lg:py-2",
        className,
      )}
    >
      <span className="contents max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:items-baseline max-lg:gap-2">
        <span className="min-w-0 truncate text-base font-medium text-foreground lg:col-start-2 lg:row-start-1">
          {ticket.subject}
        </span>
        <time
          dateTime={ticket.updatedAt}
          className="tabular-nums whitespace-nowrap lg:col-start-6 lg:row-start-1 lg:text-right"
        >
          {formatRelativeTime(ticket.updatedAt)}
        </time>
      </span>
      <span className="contents max-lg:flex max-lg:flex-wrap max-lg:items-center max-lg:gap-x-3 max-lg:gap-y-1">
        <span className="font-variant-numeric tabular-nums whitespace-nowrap lg:col-start-1 lg:row-start-1">
          TCK-{ticket.number}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-2 font-medium whitespace-nowrap lg:col-start-3 lg:row-start-1",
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
            "inline-flex items-center gap-1 font-medium whitespace-nowrap lg:col-start-4 lg:row-start-1",
            priority.className,
          )}
        >
          <PriorityIcon aria-hidden="true" className="size-3" />
          {priority.label}
        </span>
        <span className="min-w-0 truncate lg:col-start-5 lg:row-start-1">
          {ticket.assigneeDisplayName ?? "Unassigned"}
        </span>
      </span>
    </Link>
  );
}
