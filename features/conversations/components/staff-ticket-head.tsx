import {
  QUEUE_PRIORITY,
  QUEUE_STATUS,
} from "../../tickets/components/queue-labels";
import type { StaffTicketDetail } from "../../tickets/queries";

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(new Date(value));
}

// P-10's staff head: the same subject and key as P-11, with the staff status
// and priority vocabulary and absolute times instead of the customer words.
export function StaffTicketHead({ ticket }: { ticket: StaffTicketDetail }) {
  const status = QUEUE_STATUS[ticket.status];
  const priority = QUEUE_PRIORITY[ticket.priority];
  const PriorityIcon = priority.icon;

  return (
    <header className="flex flex-col gap-3">
      <div className="min-w-0">
        <p className="text-[13px] leading-5 font-variant-numeric tabular-nums text-muted-foreground">
          TCK-{ticket.number}
        </p>
        <h1 className="mt-1 max-w-[34ch] text-[22px] leading-[30px] font-semibold text-balance text-foreground">
          {ticket.subject}
        </h1>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] leading-5 text-muted-foreground">
        <span
          className={`inline-flex items-center gap-2 font-medium whitespace-nowrap ${status.className}`}
        >
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-current"
          />
          {status.label}
        </span>
        <span
          className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${priority.className}`}
        >
          <PriorityIcon aria-hidden="true" className="size-3" />
          {priority.label}
        </span>
        <span>
          Opened{" "}
          <time dateTime={ticket.createdAt} className="tabular-nums">
            {formatDateTime(ticket.createdAt)}
          </time>
        </span>
        <span>
          Updated{" "}
          <time dateTime={ticket.updatedAt} className="tabular-nums">
            {formatDateTime(ticket.updatedAt)}
          </time>
        </span>
      </div>
    </header>
  );
}
