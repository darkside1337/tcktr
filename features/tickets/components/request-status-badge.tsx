import { cn } from "cn";
import type { TicketStatus } from "../schemas";
import {
  REQUEST_STATUS_CLASSES,
  REQUEST_STATUS_LABELS,
} from "./request-status";

// The customer-facing status pill. One owner for the vocabulary, colour and
// dot so the request row and the request head cannot drift apart.
export function RequestStatusBadge({
  status,
  className,
}: {
  status: TicketStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-medium whitespace-nowrap",
        className,
        REQUEST_STATUS_CLASSES[status],
      )}
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full bg-current"
      />
      {REQUEST_STATUS_LABELS[status]}
    </span>
  );
}
