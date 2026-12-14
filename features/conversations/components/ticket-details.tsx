"use client";

import { Dialog } from "@base-ui/react/dialog";
import { cn } from "cn";
import { XIcon } from "lucide-react";
import type { StaffRole } from "../../../lib/permissions/roles";
import {
  QUEUE_PRIORITY,
  QUEUE_STATUS,
} from "../../tickets/components/queue-labels";
import type { AssigneeOption } from "../../tickets/schemas";
import type { StaffTicketDetail } from "../../tickets/queries";
import { AssigneeControlLive } from "./assignee-control-live";
import { PriorityControlLive } from "./priority-control-live";
import { StatusControlLive } from "./status-control-live";
import {
  CAPTION,
  TicketDetailsBody,
  assigneeName,
} from "./ticket-details-body";

// Everything P-10's rail controls need from the page. The rail and the sheet
// each mount their own instances, so each converges from these props.
export type AssignmentProps = {
  orgSlug: string;
  assignableStaff: AssigneeOption[];
  staffListFailed: boolean;
  currentUserId: string;
  role: StaffRole;
  reviewHref: string;
};

function assigneeControl(
  ticket: StaffTicketDetail,
  assignment: AssignmentProps,
  idPrefix: string,
) {
  return (
    <AssigneeControlLive
      idPrefix={idPrefix}
      orgSlug={assignment.orgSlug}
      ticketId={ticket.id}
      version={ticket.version}
      currentAssignee={ticket.assignee}
      assignableStaff={assignment.assignableStaff}
      staffListFailed={assignment.staffListFailed}
      currentUserId={assignment.currentUserId}
      role={assignment.role}
      reviewHref={assignment.reviewHref}
    />
  );
}

function statusControl(
  ticket: StaffTicketDetail,
  assignment: AssignmentProps,
  idPrefix: string,
) {
  return (
    <StatusControlLive
      idPrefix={idPrefix}
      orgSlug={assignment.orgSlug}
      ticketId={ticket.id}
      version={ticket.version}
      status={ticket.status}
      reviewHref={assignment.reviewHref}
    />
  );
}

function priorityControl(
  ticket: StaffTicketDetail,
  assignment: AssignmentProps,
  idPrefix: string,
) {
  return (
    <PriorityControlLive
      idPrefix={idPrefix}
      orgSlug={assignment.orgSlug}
      ticketId={ticket.id}
      version={ticket.version}
      priority={ticket.priority}
      ticketStatus={ticket.status}
      reviewHref={assignment.reviewHref}
    />
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

// The desktop rail, 280px in the page grid. It is a surface panel, not an
// inset: sections are separated by the same hairline the page uses.
export function TicketRail({
  ticket,
  assignment,
}: {
  ticket: StaffTicketDetail;
  assignment: AssignmentProps;
}) {
  return (
    <aside
      aria-label="Ticket context"
      data-ticket-rail
      className="hidden self-start overflow-hidden rounded-xl border border-border bg-card xl:block"
    >
      <TicketDetailsBody
        ticket={ticket}
        idPrefix="rail"
        assigneeControl={assigneeControl(ticket, assignment, "rail")}
        statusControl={statusControl(ticket, assignment, "rail")}
        priorityControl={priorityControl(ticket, assignment, "rail")}
      />
    </aside>
  );
}

// Below xl the rail becomes the frame's 66px full-bleed summary band: three
// captioned fields on a surface, between the head and the conversation.
export function TicketSummary({ ticket }: { ticket: StaffTicketDetail }) {
  const status = QUEUE_STATUS[ticket.status];
  const priority = QUEUE_PRIORITY[ticket.priority];
  const PriorityIcon = priority.icon;

  return (
    <section
      aria-label="Ticket summary"
      data-ticket-summary
      className="grid shrink-0 grid-cols-[minmax(max-content,1.15fr)_minmax(0,0.8fr)_minmax(0,1.2fr)] gap-4 border-y border-border bg-card px-4 py-2 md:mb-6 md:px-8 xl:hidden"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className={CAPTION}>Assignee</span>
        <span className="flex h-6 min-w-0 items-center gap-2">
          {ticket.assignee ? (
            <span
              aria-hidden="true"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-container text-[13px] leading-5 font-medium text-foreground"
            >
              {initials(ticket.assignee.displayName)}
            </span>
          ) : null}
          <span className="truncate text-base leading-6 text-foreground">
            {assigneeName(ticket)}
          </span>
        </span>
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        <span className={CAPTION}>Priority</span>
        <span
          className={cn(
            "inline-flex h-6 min-w-0 items-center gap-1 font-medium whitespace-nowrap",
            priority.className,
          )}
        >
          <PriorityIcon aria-hidden="true" className="size-3 shrink-0" />
          <span className="truncate">{priority.label}</span>
        </span>
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        <span className={CAPTION}>Status</span>
        <span
          className={cn(
            "inline-flex h-6 min-w-0 items-center gap-2 font-medium whitespace-nowrap",
            status.className,
          )}
        >
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-current"
          />
          <span className="truncate">{status.label}</span>
        </span>
      </div>
    </section>
  );
}

// The phone and tablet entry to the rail. It is the head's quiet action and
// opens the frame's details surface: a 480px right drawer from 720px and a
// full-screen panel below it. The accessible name stays "Ticket details".
export function TicketDetailsAction({
  ticket,
  assignment,
}: {
  ticket: StaffTicketDetail;
  assignment: AssignmentProps;
}) {
  return (
    <Dialog.Root>
      <Dialog.Trigger className="inline-flex h-11 items-center rounded-md text-[13px] leading-5 font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        Ticket details
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/60 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed inset-x-0 top-14 bottom-0 z-50 flex flex-col overflow-hidden rounded-t-xl border-t border-border bg-card text-card-foreground outline-none transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 md:inset-x-auto md:right-0 md:w-[480px] md:rounded-none md:border-t-0 md:border-l">
          <div className="flex h-3.5 shrink-0 items-center justify-center md:hidden">
            <span className="h-1 w-9 rounded-full bg-border" />
          </div>
          <div className="flex h-11 shrink-0 items-center justify-between gap-2 px-6 md:h-16">
            <Dialog.Title className="text-[22px] leading-[30px] font-semibold text-foreground">
              Ticket details
            </Dialog.Title>
            <Dialog.Close
              aria-label="Close ticket details"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <XIcon aria-hidden="true" className="size-4" />
            </Dialog.Close>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-4">
            <TicketDetailsBody
              ticket={ticket}
              idPrefix="sheet"
              assigneeControl={assigneeControl(ticket, assignment, "sheet")}
              statusControl={statusControl(ticket, assignment, "sheet")}
              priorityControl={priorityControl(ticket, assignment, "sheet")}
            />
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
