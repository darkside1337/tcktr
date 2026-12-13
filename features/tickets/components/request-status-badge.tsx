import { cn } from "cn";
import type { TicketStatus } from "../schemas";
import {
  REQUEST_STATUS_CLASSES,
  REQUEST_STATUS_LABELS,
} from "./request-status";

// The customer-facing status pill. One owner for the vocabulary, colour and
// shape so the request row and the request head cannot drift apart. The label
// itself is the accessible text; the tone colours the pill and its hairline.
export function RequestStatusBadge({
  status,
  className,
}: {
  status: TicketStatus;
  className?: string;
}) {
  return (
    <span
      data-request-status-badge
      className={cn(
        "inline-flex h-6 items-center rounded-full border border-current/40 px-2.5 text-[13px] leading-5 font-medium whitespace-nowrap",
        className,
        REQUEST_STATUS_CLASSES[status],
      )}
    >
      {REQUEST_STATUS_LABELS[status]}
    </span>
  );
}
