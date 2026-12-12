import { cn } from "cn";
import type { TicketDetail } from "../queries";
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

// The customer's request head: subject as the h1, the key, the customer-facing
// status and absolute dates. No assignee, priority or staff metadata.
export function TicketHead({ ticket }: { ticket: TicketDetail }) {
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
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] leading-5 text-muted-foreground">
        <span
          className={cn(
            "inline-flex items-center gap-2 font-medium whitespace-nowrap",
            REQUEST_STATUS_CLASSES[ticket.status],
          )}
        >
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-current"
          />
          {REQUEST_STATUS_LABELS[ticket.status]}
        </span>
        <span>
          Opened{" "}
          <time dateTime={ticket.createdAt} className="tabular-nums">
            {formatDate(ticket.createdAt)}
          </time>
        </span>
        <span>
          Updated{" "}
          <time dateTime={ticket.updatedAt} className="tabular-nums">
            {formatDate(ticket.updatedAt)}
          </time>
        </span>
      </div>
    </header>
  );
}
