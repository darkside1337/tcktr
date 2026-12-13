import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "../../../components/ui/sheet";
import {
  QUEUE_PRIORITY,
  QUEUE_STATUS,
} from "../../tickets/components/queue-labels";
import type { StaffTicketDetail } from "../../tickets/queries";
import {
  CAPTION,
  TicketDetailsBody,
  assigneeName,
  requesterName,
} from "./ticket-details-body";

// The desktop rail, 280px in the page grid.
export function TicketRail({ ticket }: { ticket: StaffTicketDetail }) {
  return (
    <aside
      aria-label="Ticket context"
      data-ticket-rail
      className="hidden self-start overflow-hidden rounded-xl border border-border bg-muted xl:block"
    >
      <TicketDetailsBody ticket={ticket} idPrefix="rail" />
    </aside>
  );
}

// Below xl the rail becomes a summary plus the Ticket details sheet. The
// summary repeats the four facts; the sheet carries the same facts and the
// three disabled controls.
export function TicketSummary({ ticket }: { ticket: StaffTicketDetail }) {
  const facts = [
    ["Assignee", assigneeName(ticket)],
    ["Priority", QUEUE_PRIORITY[ticket.priority].label],
    ["Status", QUEUE_STATUS[ticket.status].label],
    ["Requester", requesterName(ticket)],
  ] as const;

  return (
    <section
      aria-label="Ticket summary"
      data-ticket-summary
      className="rounded-xl border border-border bg-muted xl:hidden"
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className={CAPTION}>{label}</dt>
            <dd className="mt-0.5 text-[13px] leading-5 font-medium break-words text-foreground">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="border-t border-border p-3">
        <Sheet>
          <SheetTrigger className="inline-flex h-9 items-center justify-center rounded-full border border-input bg-card px-4 text-[13px] leading-5 font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11">
            Ticket details
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[80svh] gap-0">
            <SheetHeader>
              <SheetTitle>Ticket details</SheetTitle>
            </SheetHeader>
            <div className="mt-4 overflow-y-auto">
              <TicketDetailsBody ticket={ticket} idPrefix="sheet" />
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </section>
  );
}
