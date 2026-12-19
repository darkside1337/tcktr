import type { ReactNode } from "react";
import { cn } from "cn";
import { AttachmentRow } from "@/features/attachments/components/attachment-row";
import type { AttachmentSummary } from "@/features/attachments/schemas";
import {
  QUEUE_PRIORITY,
  QUEUE_STATUS,
} from "@/features/tickets/components/queue-labels";
import type { StaffTicketDetail } from "@/features/tickets/queries";

export const CAPTION =
  "text-[13px] leading-5 font-medium text-muted-foreground";

export function assigneeName(ticket: StaffTicketDetail): string {
  return ticket.assignee ? ticket.assignee.displayName : "Unassigned";
}

export function requesterName(ticket: StaffTicketDetail): string {
  return ticket.requester.isDeleted
    ? "Deleted User"
    : ticket.requester.displayName;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

type FactProps = {
  idPrefix: string;
  name: string;
  label: string;
  children: ReactNode;
};

// One rail fact. The caption names its control through aria-labelledby and
// renders the label only; the caller's control owns any reason or notice.
function Fact({ idPrefix, name, label, children }: FactProps) {
  return (
    <div className="px-6 py-3">
      <p id={`${idPrefix}-${name}-label`} className={CAPTION}>
        {label}
      </p>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

// The requester PersonRow: an initials avatar, the display name and the
// trailing request count in this organisation. Email stays omitted: profiles
// carry no email column (SPEC §8.1) and auth.users is never read for another
// user through this staff transaction.
function RequesterRow({ ticket }: { ticket: StaffTicketDetail }) {
  const name = requesterName(ticket);
  const { requestCount } = ticket.requester;

  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-container text-[13px] leading-5 font-medium text-foreground"
      >
        {initials(name)}
      </span>
      <span className="min-w-0 flex-1 break-words text-[13px] leading-5 font-medium text-foreground">
        {name}
      </span>
      {typeof requestCount === "number" ? (
        <span className="shrink-0 text-[13px] leading-5 text-muted-foreground">
          {requestCount} {requestCount === 1 ? "request" : "requests"}
        </span>
      ) : null}
    </div>
  );
}

// Below xl the rail becomes the frame's 66px full-bleed summary band: three
// captioned fields on a surface, between the head and the conversation. The
// status column takes the widest share and neither its label nor the
// assignee name is truncated, so "Waiting for customer" and long names such
// as "Emma Hartley" always render in full at phone width; they wrap
// instead of ellipsising.
export function TicketSummary({ ticket }: { ticket: StaffTicketDetail }) {
  const status = QUEUE_STATUS[ticket.status];
  const priority = QUEUE_PRIORITY[ticket.priority];
  const PriorityIcon = priority.icon;

  return (
    <section
      aria-label="Ticket summary"
      data-ticket-summary
      className="grid shrink-0 grid-cols-[minmax(0,1.1fr)_minmax(0,0.8fr)_minmax(0,1.5fr)] gap-3 border-y border-border bg-card px-4 py-2 md:mb-6 md:px-8 xl:hidden"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className={CAPTION}>Assignee</span>
        <span className="flex min-h-6 min-w-0 items-center gap-2">
          {ticket.assignee ? (
            <span
              aria-hidden="true"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-container text-[13px] leading-5 font-medium text-foreground"
            >
              {initials(ticket.assignee.displayName)}
            </span>
          ) : null}
          <span className="min-w-0 text-base leading-6 break-words text-foreground">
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
            "inline-flex min-h-6 min-w-0 items-center gap-2 font-medium",
            status.className,
          )}
        >
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-current"
          />
          <span className="min-w-0">{status.label}</span>
        </span>
      </div>
    </section>
  );
}

export type TicketDetailsVariant = "rail" | "sheet";

export type TicketDetailsBodyProps = {
  ticket: StaffTicketDetail;
  idPrefix: string;
  assigneeControl: ReactNode;
  statusControl: ReactNode;
  priorityControl: ReactNode;
  // Rail shows read-only facts followed by this quiet action under Status
  // (the resolved-only Close ticket); the sheet never passes it.
  closeAction?: ReactNode;
  // Flattened ticket attachments (the page passes every message's available
  // attachments in thread order). Omitted or empty renders no section.
  attachments?: readonly AttachmentSummary[];
  // The desktop rail orders Assignee, Priority, Status; the phone/tablet
  // sheet and panel order Status, Priority, Assignee. Defaults to the rail
  // order so existing callers keep their layout.
  variant?: TicketDetailsVariant;
};

// The P-10 facts: Assignee, Priority, Status and Requester (plus Attachments
// below the requester when the ticket has any), with the three live editor
// slots S-06 and S-07 own. Each caption names its control once through
// aria-labelledby and renders the caller's control in its slot. Ticket
// history stays absent until S-10 and is never rendered here.
export function TicketDetailsBody({
  ticket,
  idPrefix,
  assigneeControl,
  statusControl,
  priorityControl,
  closeAction,
  attachments,
  variant = "rail",
}: TicketDetailsBodyProps) {
  const statusFact = (
    <Fact key="status" idPrefix={idPrefix} name="status" label="Status">
      {statusControl}
      {closeAction ? <div className="mt-2">{closeAction}</div> : null}
    </Fact>
  );
  const priorityFact = (
    <Fact key="priority" idPrefix={idPrefix} name="priority" label="Priority">
      {priorityControl}
    </Fact>
  );
  const assigneeFact = (
    <Fact key="assignee" idPrefix={idPrefix} name="assignee" label="Assignee">
      {assigneeControl}
    </Fact>
  );
  const orderedFacts =
    variant === "sheet"
      ? [statusFact, priorityFact, assigneeFact]
      : [assigneeFact, priorityFact, statusFact];

  return (
    <div data-ticket-details-body className="divide-y divide-border">
      {orderedFacts}

      <Fact idPrefix={idPrefix} name="requester" label="Requester">
        <RequesterRow ticket={ticket} />
      </Fact>

      {attachments && attachments.length > 0 ? (
        <Fact idPrefix={idPrefix} name="attachments" label="Attachments">
          <div data-ticket-attachments className="divide-y divide-border">
            {attachments.map((attachment) => (
              <AttachmentRow key={attachment.id} attachment={attachment} />
            ))}
          </div>
        </Fact>
      ) : null}
    </div>
  );
}
