import { formatRelativeTime } from "@/lib/time/relative-time";
import {
  describeTicketEvent,
  isCustomerVisibleTicketEvent,
  ticketEventActorLabel,
  type TicketEventViewer,
  type TicketHistoryEvent,
} from "@/features/audit/domain";

// One ticket-history event in the thread: a direct list child with no avatar
// lane, never a bubble or card. For a customer the line refuses anything
// outside the allowlist even though the query already filters it.
export function TicketEventLine({
  event,
  viewer,
}: {
  event: TicketHistoryEvent;
  viewer: TicketEventViewer;
}) {
  if (viewer === "customer" && !isCustomerVisibleTicketEvent(event.eventType)) {
    return null;
  }

  return (
    <li
      data-history-event={event.eventType}
      tabIndex={-1}
      className="outline-none"
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13px] leading-5 text-muted-foreground">
        <span className="font-medium text-foreground">
          {ticketEventActorLabel(event)}
        </span>
        <span>{describeTicketEvent(event, viewer)}</span>
        <time
          dateTime={event.createdAt}
          className="ms-auto tabular-nums text-muted-foreground"
        >
          {formatRelativeTime(event.createdAt)}
        </time>
      </div>
    </li>
  );
}
