import type { StaffTicketDetail } from "../../tickets/queries";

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

type FactProps = {
  idPrefix: string;
  name: string;
  label: string;
  children: React.ReactNode;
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

// The four P-10 facts and, below the requester, the three live controls S-06
// and S-07 own. Each caption names its control once through aria-labelledby
// and renders the caller's control in its slot. Attachments and ticket history
// are absent until S-08 and S-10.
export function TicketDetailsBody({
  ticket,
  idPrefix,
  assigneeControl,
  statusControl,
  priorityControl,
}: {
  ticket: StaffTicketDetail;
  idPrefix: string;
  assigneeControl: React.ReactNode;
  statusControl: React.ReactNode;
  priorityControl: React.ReactNode;
}) {
  return (
    <div data-ticket-details-body className="divide-y divide-border">
      <Fact idPrefix={idPrefix} name="assignee" label="Assignee">
        {assigneeControl}
      </Fact>

      <Fact idPrefix={idPrefix} name="priority" label="Priority">
        {priorityControl}
      </Fact>

      <Fact idPrefix={idPrefix} name="status" label="Status">
        {statusControl}
      </Fact>

      <Fact idPrefix={idPrefix} name="requester" label="Requester">
        <p className="text-[13px] leading-5 font-medium break-words text-foreground">
          {requesterName(ticket)}
        </p>
      </Fact>
    </div>
  );
}
