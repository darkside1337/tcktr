import { cn } from "cn";
import type { QueueTicket } from "../queries";
import type { TicketStatus } from "../schemas";

// Customer vocabulary: waiting_for_customer reads "Waiting for you" because the
// customer owes the reply (FLOWS §2.6).
const STATUS: Record<TicketStatus, { label: string; className: string }> = {
  open: { label: "Open", className: "text-status-open" },
  in_progress: { label: "In progress", className: "text-status-in-progress" },
  waiting_for_customer: {
    label: "Waiting for you",
    className: "text-status-waiting-for-customer",
  },
  resolved: { label: "Resolved", className: "text-status-resolved" },
  closed: { label: "Closed", className: "text-status-closed" },
};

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
  // Opening a request is P-11/S-03 work. Until then the row is a static item
  // that carries the reason; it is never an aria-disabled pseudo-control.
  disabledReason: string;
  className?: string;
};

export function RequestRow({
  ticket,
  disabledReason,
  className,
}: RequestRowProps) {
  const status = STATUS[ticket.status];

  return (
    <li
      data-request-row
      className={cn(
        "flex min-h-[72px] flex-col justify-center gap-1 border-b border-border bg-card px-4 py-2 text-[13px] leading-5 text-muted-foreground md:grid md:min-h-14 md:grid-cols-[76px_minmax(0,1fr)_132px_104px] md:items-center md:gap-4 md:py-0",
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
            status.className,
          )}
        >
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-current"
          />
          {status.label}
        </span>
        <time
          dateTime={ticket.updatedAt}
          className="tabular-nums whitespace-nowrap md:col-start-4 md:row-start-1 md:text-right"
        >
          {formatDate(ticket.updatedAt)}
        </time>
      </span>
      <span className="sr-only">{disabledReason}</span>
    </li>
  );
}
