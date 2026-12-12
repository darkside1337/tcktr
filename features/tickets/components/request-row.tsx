import Link from "next/link";
import { cn } from "cn";
import type { QueueTicket } from "../queries";
import {
  REQUEST_STATUS_CLASSES,
  REQUEST_STATUS_LABELS,
} from "./request-status";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

type RequestRowProps = {
  ticket: QueueTicket;
  href: string;
  className?: string;
};

// The customer's whole row is one anchor. Never add a nested link or an
// aria-disabled pseudo-control: opening a request is P-11 and lives here.
export function RequestRow({ ticket, href, className }: RequestRowProps) {
  return (
    <li data-request-row className="border-b border-border bg-card">
      <Link
        href={href}
        className={cn(
          "flex min-h-[72px] flex-col justify-center gap-1 px-4 py-2 text-[13px] leading-5 text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring md:grid md:min-h-14 md:grid-cols-[76px_minmax(0,1fr)_132px_104px] md:items-center md:gap-4 md:py-0",
          className,
        )}
      >
        <span className="min-w-0 truncate text-base font-medium text-foreground md:col-start-2 md:row-start-1">
          {ticket.subject}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 md:contents">
          <span className="font-variant-numeric tabular-nums whitespace-nowrap md:col-start-1 md:row-start-1">
            TCK-{ticket.number}
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-2 font-medium whitespace-nowrap md:col-start-3 md:row-start-1",
              REQUEST_STATUS_CLASSES[ticket.status],
            )}
          >
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-current"
            />
            {REQUEST_STATUS_LABELS[ticket.status]}
          </span>
          <time
            dateTime={ticket.updatedAt}
            className="tabular-nums whitespace-nowrap md:col-start-4 md:row-start-1 md:text-right"
          >
            {formatDate(ticket.updatedAt)}
          </time>
        </span>
      </Link>
    </li>
  );
}
