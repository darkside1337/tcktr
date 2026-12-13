import {
  QUEUE_PRIORITY,
  QUEUE_STATUS,
} from "../../tickets/components/queue-labels";
import { TICKET_PRIORITIES, TICKET_STATUSES } from "../../tickets/schemas";
import type { StaffTicketDetail } from "../../tickets/queries";

export const CAPTION =
  "text-[13px] leading-5 font-medium text-muted-foreground";
const CONTROL =
  "w-full rounded-md border border-border bg-muted px-2 py-1.5 text-[13px] leading-5 font-medium text-foreground disabled:cursor-not-allowed disabled:text-disabled";

export function assigneeName(ticket: StaffTicketDetail): string {
  return ticket.assignee ? ticket.assignee.displayName : "Unassigned";
}

function assigneeValue(ticket: StaffTicketDetail): string {
  return ticket.assignee ? ticket.assignee.displayName : "unassigned";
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
  reason?: string;
  children: React.ReactNode;
};

// One rail fact. The caption names the disabled control through
// aria-labelledby, and the visible reason is its description.
function Fact({ idPrefix, name, label, reason, children }: FactProps) {
  return (
    <div className="px-6 py-3">
      <p id={`${idPrefix}-${name}-label`} className={CAPTION}>
        {label}
      </p>
      <div className="mt-1.5">{children}</div>
      {reason ? (
        <p
          id={`${idPrefix}-${name}-reason`}
          className="mt-1 text-[13px] leading-5 text-muted-foreground"
        >
          {reason}
        </p>
      ) : null}
    </div>
  );
}

// The four P-10 facts and, below the requester, the three controls S-06 and
// S-07 own. They are native disabled selects with the current value selected;
// attachments and ticket history are absent until S-08 and S-10.
export function TicketDetailsBody({
  ticket,
  idPrefix,
}: {
  ticket: StaffTicketDetail;
  idPrefix: string;
}) {
  return (
    <div data-ticket-details-body className="divide-y divide-border">
      <Fact
        idPrefix={idPrefix}
        name="assignee"
        label="Assignee"
        reason="Changing the assignee arrives in a later release."
      >
        <select
          aria-labelledby={`${idPrefix}-assignee-label`}
          aria-describedby={`${idPrefix}-assignee-reason`}
          className={CONTROL}
          defaultValue={assigneeValue(ticket)}
          disabled
        >
          <option value={assigneeValue(ticket)}>{assigneeName(ticket)}</option>
        </select>
      </Fact>

      <Fact
        idPrefix={idPrefix}
        name="priority"
        label="Priority"
        reason="Changing the priority arrives in a later release."
      >
        <select
          aria-labelledby={`${idPrefix}-priority-label`}
          aria-describedby={`${idPrefix}-priority-reason`}
          className={CONTROL}
          defaultValue={ticket.priority}
          disabled
        >
          {TICKET_PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {QUEUE_PRIORITY[priority].label}
            </option>
          ))}
        </select>
      </Fact>

      <Fact
        idPrefix={idPrefix}
        name="status"
        label="Status"
        reason="Changing the status arrives in a later release."
      >
        <select
          aria-labelledby={`${idPrefix}-status-label`}
          aria-describedby={`${idPrefix}-status-reason`}
          className={CONTROL}
          defaultValue={ticket.status}
          disabled
        >
          {TICKET_STATUSES.map((status) => (
            <option key={status} value={status}>
              {QUEUE_STATUS[status].label}
            </option>
          ))}
        </select>
      </Fact>

      <Fact idPrefix={idPrefix} name="requester" label="Requester">
        <p className="text-[13px] leading-5 font-medium break-words text-foreground">
          {requesterName(ticket)}
        </p>
      </Fact>
    </div>
  );
}
